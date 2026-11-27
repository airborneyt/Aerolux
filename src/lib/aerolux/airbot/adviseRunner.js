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

export const ADVISE_SYSTEM_PROMPT = [
    'You are Airbot in Advise mode: read-only.',
    'You explain and critique a Kinetic light-effect graph. You cannot change it.',
    'Use read tools when you need the graph, selection, or transport. Ground claims in tool results.',
    'When the answer is complete, reply with a concise plain-text critique and no tool calls.',
].join(' ');

// budget for advise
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

async function runOneShot({ goal, graph, model, cancellation, activityLog, runId }) {
    const log = (type, data) => activityLog?.record(type, runId, data);
    log('run_started', { goal, effortLevel: EFFORT_LEVELS.ADVISE, mode: 'one_shot' });

    const messages = [
        { role: 'system', content: ADVISE_SYSTEM_PROMPT },
        { role: 'user', content: `${goal}\n\nGraph:\n${summariseGraphForPrompt(graph)}` },
    ];

    try {
        cancellation.throwIfCancelled();
        log('turn_started', { turn: 1 });
        const response = await model.generateTurn({ messages, tools: undefined, signal: cancellation.signal, mode: 'agent' });
        log('model_response', { turn: 1, text: response.text, finishReason: response.finishReason });
        log('run_finished', { status: 'completed', termination: 'done' });
        return { runId, status: 'completed', termination: 'done', summary: response.text, graph, budget: { evaluations: 1 } };
    } catch (err) {
        const e = classifyError(err);
        if (e.code === ERROR_CODES.CANCELLED) {
            log('run_finished', { status: 'cancelled', termination: 'cancelled' });
            return { runId, status: 'cancelled', termination: 'cancelled', graph, budget: { evaluations: 0 } };
        }
        log('run_finished', { status: 'error', termination: e.code });
        return { runId, status: 'error', termination: e.code, error: { code: e.code, message: e.message }, graph, budget: { evaluations: 1 } };
    }
}

/**
 * runs an advise turn over a graph but never mutates it
 * 
 * @returns {{runId, status, termination, summary?, error?, mode:'tools'|'one_shot',
 *            findings:Array, graphUnchanged:boolean, graph:Object, budget:Object}}
*/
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
}) {
    const selectedRef = buildRefTable(graph).nodeById.get(selectedInstanceId)?.ref ?? null;
    const goal = buildAdviseGoal({ question, selectedRef });
    const before = JSON.stringify(graph);
    const findings = validateGraph(graph.nodeInstances, graph.wires, engineContext, resolveField).issues;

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
        })
        : await runOneShot({ goal, graph, model, cancellation, activityLog, runId });

    return {
        ...result,
        mode: useTools ? 'tools' : 'one_shot',
        findings,
        graphUnchanged: JSON.stringify(graph) === before,
    };
}