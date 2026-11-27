// src/lib/aerolux/airbot/runManager.js
// run harness. operates on a shadow graph and never commits:
// the caller decides whether to commit the returned graph (via commitShadowGraph).
// "done" means the model replied with finishReason 'stop' and no tool calls
// extraTools/toolHandlers let a caller offer non-graph tools (e.g. branching) that are
// intercepted here instead of going through the graph tool policy

import { callTool } from './toolPolicy.js';
import { TOOL_DEFS } from './toolRegistry.js';
import { AirbotError, ERROR_CODES, classifyError } from './errors.js';
import { createRunBudget, AUTONOMOUS_BUDGET } from './runBudgets.js';
import { createRunCancellation } from './cancellation.js';
import { toolSchemasFor } from './modelAdapter.js';
import { contextCheck } from './capabilities.js';
import { fitHistory, promptBudget, estimateTokens } from './contextBudget.js';
import { nodeHintsForGoal } from './goalHints.js';
import { NODE_DEFS } from '../kinetic/nodeRegistry.js';
import { EFFORT_LEVELS } from './graphActionPipeline.js';
import { buildRefTable } from './nodeRefs.js';

export const SYSTEM_PROMPT = [
    'You are Airbot, editing a Kinetic light-effect graph through tools.',
    'Inspect with read tools, change the graph with mutation tools.',
    'When the goal is met, reply with a short plain-text summary and no tool calls.',
    'Only use nodeId values returned by list_nodes; call list_nodes before adding any node, and get_node_schema for its parameters.',
    'Nodes with isSource true have no input port. Only ever connect their output to another node\'s input.',
].join(' ');

const MUTATING = new Set(TOOL_DEFS.filter(d => d.kind === 'mutate').map(d => d.name));
// cross-editor tools that count as run progress (navigation does not)
const GRADIENT_PROGRESS = new Set(['create_gradient', 'register_gradient_for_kinetic']);
const READ_ONLY = new Set(TOOL_DEFS.filter(d => d.kind === 'read').map(d => d.name));
const MAX_EXPLORATION_TURNS = 3;

function cloneGraph(graph) {
    return JSON.parse(JSON.stringify({ nodeInstances: graph.nodeInstances, wires: graph.wires }));
}

// the model sees the tool outcome, never the whole graph
function summariseForModel(result) {
    if (!result.ok) return { ok: false, reason: result.reason, issues: result.issues };
    const payload = result.result;
    if (payload && typeof payload === 'object' && 'graph' in payload) {
        const { graph: _omitted, ...rest } = payload;
        return { ok: true, result: rest };
    }
    return { ok: true, result: payload };
}

export async function runAirbot({
    goal,
    model,
    capabilities,
    graph,
    effortLevel = EFFORT_LEVELS.AUTONOMOUS,
    selection = {},
    transport = {},
    engineContext = {},
    resolveField = null,
    budgetLimits = AUTONOMOUS_BUDGET,
    activityLog = null,
    toolLog = null,
    cancellation = createRunCancellation(),
    runId = `run_${Date.now()}`,
    maxRetries = 2,
    systemPrompt = SYSTEM_PROMPT,
    trackProgress = true,
    stopWhen = null,
    extraTools = [],
    toolHandlers = {},
    onTurnEnd = null,
    services = {},
    excludeTools = [],
}) {
    const ctx = {
        effortLevel,
        graph: cloneGraph(graph),
        selection,
        transport,
        engineContext,
        resolveField,
        budget: createRunBudget(budgetLimits),
        aliases: {},
        refs: buildRefTable(graph),
        services,
    };
    const patience = budgetLimits.noProgressPatience;
    const log = (type, data) => activityLog?.record(type, runId, data);

    const finish = (status, termination, extra = {}) => {
        log('run_finished', { status, termination, budget: ctx.budget.counts() });
        return { runId, status, termination, graph: ctx.graph, budget: ctx.budget.counts(), ...extra };
    };

    log('run_started', { goal, effortLevel });

    if (!capabilities?.toolCalling) {
        log('capability_refused', { toolCalling: false });
        return finish('error', 'capability', {
            error: { code: ERROR_CODES.PROVIDER_ERROR, message: 'Selected model does not support tool calling.' },
        });
    }
    const context = contextCheck(capabilities);
    if (!context.ok) {
        log('capability_refused', { contextWindow: capabilities.contextWindow });
        return finish('error', 'context', {
            error: { code: ERROR_CODES.PROVIDER_ERROR, message: `Context window ${capabilities.contextWindow} is below the Airbot minimum.` },
        });
    }

    const messages = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: [goal, nodeHintsForGoal(goal, NODE_DEFS)].filter(Boolean).join('\n') },
    ];
    const tools = [...toolSchemasFor(effortLevel), ...extraTools].filter(t => !excludeTools.includes(t.function.name));
    let noProgress = 0;
    let explorationTurns = 0;

    // a model generation with bounded retry for recoverable errors; each attempt is one evaluation
    async function generate(turn) {
        let attempt = 0;
        while (true) {
            const evalCheck = ctx.budget.consumeEvaluation();
            if (!evalCheck.ok) {
                throw new AirbotError(ERROR_CODES.BUDGET_ERROR, evalCheck.reason, { termination: evalCheck.reason });
            }
            try {
                const fit = fitHistory(messages, {
                    maxTokens: promptBudget(capabilities.contextWindow),
                    schemaTokens: estimateTokens(tools),
                });
                if (fit.trimmed) log('context_trimmed', { turn });
                return await model.generateTurn({ messages: fit.messages, tools, signal: cancellation.signal, mode: 'agent' });
            } catch (err) {
                const e = classifyError(err);
                if (e.code === ERROR_CODES.CANCELLED) throw e;
                if (!e.recoverable || attempt >= maxRetries) throw e;
                attempt++;
                log('model_retry', { turn, attempt, code: e.code, message: e.message });
            }
        }
    }

    try {
        while (true) {
            cancellation.throwIfCancelled();

            const turnCheck = ctx.budget.beginTurn();
            if (!turnCheck.ok) return finish('stopped', turnCheck.reason);
            const turn = ctx.budget.counts().turns;
            log('turn_started', { turn });

            const response = await generate(turn);
            log('model_response', {
                turn,
                text: response.text,
                toolCalls: response.toolCalls.map(c => ({ name: c.name, arguments: c.arguments })),
                finishReason: response.finishReason,
                usage: response.usage,
                thinking: response.thinking ?? null,
            });

            if (!response.toolCalls.length) {
                if (response.finishReason === 'stop') {
                    return finish('completed', 'done', { summary: response.text });
                }
                if (trackProgress) {
                    noProgress++;
                    if (noProgress >= patience) return finish('stopped', 'noProgress');
                }
                continue;
            }

            messages.push({
                role: 'assistant',
                content: response.text ?? '',
                tool_calls: response.toolCalls.map(c => ({
                    id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.arguments) },
                })),
            });

            let netProgress = 0;
            for (const call of response.toolCalls) {
                cancellation.throwIfCancelled();
                const handler = toolHandlers[call.name];
                let result;
                if (handler) {
                    try {
                        const out = await handler(call.arguments, ctx);
                        result = out.ok ? { ok: true, result: out.result } : { ok: false, reason: out.reason };
                        if (out.progress) netProgress++;
                    } catch (err) {
                        const e = classifyError(err);
                        if (e.code === ERROR_CODES.CANCELLED) throw e;
                        result = { ok: false, reason: e.message };
                    }
                } else {
                    result = callTool(call.name, call.arguments, ctx, toolLog);
                    if (result.ok && MUTATING.has(call.name)) {
                        ctx.budget.recordMutation(call.name);
                        netProgress++;
                    }
                    // creating or registering a gradient is meaningful cross-editor progress
                    if (result.ok && GRADIENT_PROGRESS.has(call.name)) netProgress++;
                }
                log('tool_result', { turn, tool: call.name, ok: result.ok, reason: result.ok ? undefined : result.reason });
                messages.push({
                    role: 'tool',
                    tool_call_id: call.id,
                    content: JSON.stringify(summariseForModel(result)),
                });
            }

            onTurnEnd?.(ctx.graph, turn);

            if (stopWhen && stopWhen(ctx.graph)) return finish('completed', 'resolved', { summary: response.text });

            if (trackProgress) {
                const exploring = response.toolCalls.every(c => READ_ONLY.has(c.name)) && explorationTurns < MAX_EXPLORATION_TURNS;
                if (exploring) explorationTurns++;
                else noProgress = netProgress === 0 ? noProgress + 1 : 0;
                if (noProgress >= patience) return finish('stopped', 'noProgress');
            }

            const terminal = ctx.budget.terminalReason();
            if (terminal) return finish('stopped', terminal);
        }
    } catch (err) {
        const e = classifyError(err);
        if (e.code === ERROR_CODES.CANCELLED) return finish('cancelled', 'cancelled');
        if (e.code === ERROR_CODES.BUDGET_ERROR) return finish('stopped', e.termination ?? 'budget');
        return finish('error', e.code, { error: { code: e.code, message: e.message } });
    }
}
