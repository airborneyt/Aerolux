// src/lib/aerolux/airbot/adviseRunner.js
// advise is a read-only critique tha is not hardware gated. it is always available
// with tool calling and a usable context window it runs the harness, if not it answers in one shot
// a standalone validator runs beside the model without being dependent on it

import { runAirbot } from './runManager.js';
import { validateGraph } from './graphValidator.js';
import { buildRefTable, renderGraphSummary, humaniseIds } from './nodeRefs.js';
import { EFFORT_LEVELS } from './graphActionPipeline.js';
import { AUTONOMOUS_BUDGET } from './runBudgets.js';
import { createRunCancellation } from './cancellation.js';
import { classifyError, ERROR_CODES } from './errors.js';
import { contextCheck } from './capabilities.js';
import {
    searchKnowledge, formatKnowledgePrompt, selectReferencesForAnswer,
    insufficientAnswerNote, knowledgeVersion, loadCorpus,
} from './knowledge/retrieval.js';
import { buildLiveContext, formatLiveContext, contextHighlights } from './liveContext.js';
import { historyForPrompt } from './conversation.js';

export const ADVISE_SYSTEM_PROMPT = [
    'You are Airbot in Advise mode: read-only.',
    'You explain and critique a Kinetic light-effect graph and help with Aerolux documentation, settings and troubleshooting. You cannot change the graph.',
    'Use the supplied live app context and local documentation excerpts. Call search_documentation for further documentation, get_app_context for live state, and propose_action only to suggest a safe next step.',
    'Cite documentation excerpts inline with [n]. Ground claims about the graph, settings or device state in the supplied context or tool results.',
    'If the documentation does not cover a node or feature, say so plainly. Never invent node names, parameters or features.',
    'A propose_action call only shows a button for the user to confirm. Never claim an action was executed.',
    'When the answer is complete, reply with a concise plain-text answer and no tool calls.',
].join(' ');

const ADVISE_ONESHOT_SYSTEM_PROMPT = [
    'You are Airbot in Advise mode: read-only.',
    'You explain and critique a Kinetic light-effect graph and help with Aerolux documentation, settings and troubleshooting. You cannot change the graph.',
    'Use the supplied live app context and the local documentation excerpts. They were retrieved from the bundled documentation for this app version.',
    'Cite documentation excerpts inline with [n]. Ground claims about the graph, settings or device state in the supplied context or excerpts.',
    'If the documentation does not cover a node or feature, say so plainly. Never invent node names, parameters or features.',
    'Answer with a concise plain-text response. Do not call tools or output a tool-call envelope.',
].join(' ');

export const ADVISE_BUDGET = Object.freeze({
    ...AUTONOMOUS_BUDGET,
    maxTurns: 6,
    maxTotalEvaluations: 8,
    maxToolCalls: 16,
});

const SUMMARY_NODE_LIMIT = 60;

export function summariseGraphForPrompt(graph) {
    return renderGraphSummary(graph, buildRefTable(graph));
}

export function buildAdviseGoal({ question, selectedRef = null }) {
    const selection = selectedRef ? `Selected node: ${selectedRef}.` : 'No node is selected.';
    return `${question}\n${selection}`;
}

export function retrieveForQuestion(question, history = []) {
    const direct = searchKnowledge(question, { limit: 4 });
    const contextual = /\b(it|its|this node|that node|that one)\b/i.test(question);
    if ((direct.confident && !contextual) || direct.unsupportedNode || !history?.length) return direct;
    const lastUser = [...history].reverse().find(item => item.role === 'user' && item.text?.trim());
    if (!lastUser) return direct;
    const combined = searchKnowledge(`${lastUser.text}\n${question}`, { limit: 4 });
    return combined.confident ? combined : direct;
}

function mergeReferences(primary = [], extra = []) {
    const out = [];
    const seen = new Set();
    for (const ref of [...primary, ...extra]) {
        if (!ref?.docPath) continue;
        const key = `${ref.docPath}::${ref.heading ?? ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...ref, n: out.length + 1 });
        if (out.length >= 4) break;
    }
    return out;
}

function resolveLiveContext({ liveContext, graph, selectedInstanceId, transport, engineContext, resolveField, capabilities, findings }) {
    if (liveContext) return liveContext;
    return buildLiveContext({
        graph,
        selection: selectedInstanceId ? { selectedInstanceId, selectedWireId: null, multiSelectedIds: [] } : null,
        transport,
        engineContext,
        provider: capabilities?.provider ?? 'local',
        capabilities,
        validation: findings,
        version: knowledgeVersion(),
    });
}

async function runOneShot({ goal, question, graph, model, cancellation, activityLog, runId, knowledge, liveContext, history = [] }) {
    const log = (type, data) => activityLog?.record(type, runId, data);
    log('run_started', { goal, effortLevel: EFFORT_LEVELS.ADVISE, mode: 'one_shot' });

    const contextParts = [
        historyForPrompt(history),
        formatLiveContext(liveContext),
        formatKnowledgePrompt(knowledge, { maxPassages: 3 }),
    ].filter(Boolean).join('\n\n');
    const messages = [
        { role: 'system', content: ADVISE_ONESHOT_SYSTEM_PROMPT },
        {
            role: 'user',
            content: `${question}\n\n${contextParts}\n\nGraph:\n${summariseGraphForPrompt(graph)}`,
        },
    ];

    try {
        cancellation.throwIfCancelled();
        log('turn_started', { turn: 1 });
        const response = await model.generateTurn({ messages, tools: undefined, signal: cancellation.signal, mode: 'agent' });
        log('model_response', { turn: 1, text: response.text, finishReason: response.finishReason });
        log('run_finished', { status: 'completed', termination: 'done' });
        return { runId, status: 'completed', termination: 'done', summary: response.text, graph, budget: { evaluations: 1 }, proposedActions: [], docReferences: [], docPassages: [] };
    } catch (err) {
        const e = classifyError(err);
        if (e.code === ERROR_CODES.CANCELLED) {
            log('run_finished', { status: 'cancelled', termination: 'cancelled' });
            return { runId, status: 'cancelled', termination: 'cancelled', graph, budget: { evaluations: 0 }, proposedActions: [], docReferences: [], docPassages: [] };
        }
        log('run_finished', { status: 'error', termination: e.code });
        return { runId, status: 'error', termination: e.code, error: { code: e.code, message: e.message }, graph, budget: { evaluations: 1 }, proposedActions: [], docReferences: [], docPassages: [] };
    }
}

function finaliseResult({ result, knowledge, liveContext, findings, useTools, question }) {
    const toolReferences = result.docReferences ?? [];
    const confident = !!knowledge?.confident || toolReferences.length > 0;
    const references = confident ? mergeReferences(selectReferencesForAnswer(knowledge, result.summary), toolReferences) : [];
    const insufficient = confident ? null : {
        reason: knowledge?.insufficientReason ?? 'no_match',
        unsupportedNode: knowledge?.unsupportedNode ?? null,
        message: insufficientAnswerNote(knowledge) ?? 'No matching Aerolux documentation was found for this question.',
    };

    let summary = result.summary ?? null;
    if (insufficient?.unsupportedNode) {
        summary = insufficient.message;
    } else if (!summary && insufficient) {
        summary = insufficient.message;
    }

    return {
        ...result,
        summary,
        mode: useTools ? 'tools' : 'one_shot',
        findings,
        graphUnchanged: true,
        references,
        insufficient,
        proposedActions: result.proposedActions ?? [],
        knowledge: {
            version: knowledge?.version ?? knowledgeVersion(),
            confident,
            insufficientReason: knowledge?.insufficientReason ?? null,
            unsupportedNode: knowledge?.unsupportedNode ?? null,
            query: question,
        },
        liveContextHighlights: contextHighlights(liveContext),
    };
}

export async function runAdvise({
    question,
    graph,
    model,
    capabilities,
    selectedInstanceId = null,
    transport = {},
    engineContext = {},
    resolveField = null,
    activityLog = null,
    cancellation = createRunCancellation(),
    runId = `advise_${Date.now()}`,
    history = [],
    liveContext = null,
    knowledge = null,
}) {
    const selectedRef = buildRefTable(graph).nodeById.get(selectedInstanceId)?.ref ?? null;
    const goal = buildAdviseGoal({ question, selectedRef });
    const before = JSON.stringify(graph);
    const findings = validateGraph(graph.nodeInstances, graph.wires, engineContext, resolveField).issues;
    if (!knowledge) await loadCorpus();
    const resolvedKnowledge = knowledge ?? retrieveForQuestion(question, history);
    const resolvedLiveContext = resolveLiveContext({
        liveContext, graph, selectedInstanceId, transport, engineContext, resolveField, capabilities, findings,
    });

    const useTools = !!capabilities?.toolCalling && contextCheck(capabilities).ok;
    const result = useTools
        ? await runAirbot({
            goal, model, capabilities, graph,
            effortLevel: EFFORT_LEVELS.ADVISE,
            selection: { selectedInstanceId, selectedWireId: null },
            transport, engineContext, resolveField,
            budgetLimits: ADVISE_BUDGET,
            activityLog, cancellation, runId,
            systemPrompt: ADVISE_SYSTEM_PROMPT,
            trackProgress: false,
            history,
            liveContext: resolvedLiveContext,
            contextNotes: [formatKnowledgePrompt(resolvedKnowledge, { maxPassages: 3 })],
        })
        : await runOneShot({
            goal, question, graph, model, cancellation, activityLog, runId,
            knowledge: resolvedKnowledge, liveContext: resolvedLiveContext, history,
        });

    const finalised = finaliseResult({
        result, knowledge: resolvedKnowledge, liveContext: resolvedLiveContext,
        findings, useTools, question,
    });
    finalised.graphUnchanged = JSON.stringify(graph) === before;
    return finalised;
}
