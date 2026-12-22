// src/lib/aerolux/airbot/autonomousRunner.js
// autonomous mode (never shipped)
// linear multi-turn run first; bounded branching on top
// nothing reaches the live store until the commitAutonomousRun call

import { runAirbot, SYSTEM_PROMPT } from './runManager.js';
import { validateGraph } from './graphValidator.js';
import { diffGraphs } from './graphDiff.js';
import { commitShadowGraph } from './shadowGraph.js';
import { createRunCancellation } from './cancellation.js';
import { AUTONOMOUS_BUDGET } from './runBudgets.js';
import { EFFORT_LEVELS } from './graphActionPipeline.js';
import { classifyError, ERROR_CODES } from './errors.js';
import { summariseGraphForPrompt } from './adviseRunner.js';
import { terminationLabel } from './airbotViewModel.js';
import { t } from '../../../stores/locale.svelte.js';

export const BRANCH_LIMITS = Object.freeze({
    maxTurns: 2,
    maxEvaluations: 2,
    maxForksPerRun: 2,
    maxBranchesPerFork: 3,
});

export const EXPLORE_TOOL = Object.freeze({
    type: 'function',
    function: {
        name: 'explore_alternatives',
        description: 'explore alternatives: build 2-3 branches from the current graph and keep the best',
        parameters: {
            type: 'object',
            properties: { count: { type: 'integer' }, reason: { type: 'string' } },
            required: ['reason'],
        },
    },
});

export const AUTONOMOUS_SYSTEM_PROMPT = [
    SYSTEM_PROMPT,
    'Create a Velocity gradient only when it materially serves the goal, then register it for Kinetic.',
    'Before creating a gradient, call get_palette and choose ci values from its list. ci 0 is invalid.',
].join(' ');

export const JUDGE_SYSTEM_PROMPT = 'You judge how well a light-effect graph fits a goal. Reply with ONLY one JSON object.';

let idCounter = 0;
function makeId(prefix) { return `${prefix}_${Date.now().toString(36)}_${++idCounter}`; }

function clampInt(value, min, max, fallback) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function branchLimits(budget) {
    const c = budget.counts();
    const L = budget.limits;
    const left = (limit, used) => Math.max(0, limit - used);
    return {
        ...L,
        maxTurns: Math.min(BRANCH_LIMITS.maxTurns, left(L.maxTurns, c.turns)),
        maxTotalEvaluations: Math.min(BRANCH_LIMITS.maxEvaluations, left(L.maxTotalEvaluations, c.evaluations)),
        maxToolCalls: left(L.maxToolCalls, c.toolCalls),
        maxNodesAdded: left(L.maxNodesAdded, c.nodesAdded),
        maxNodesRemoved: left(L.maxNodesRemoved, c.nodesRemoved),
        maxWiresAdded: left(L.maxWiresAdded, c.wiresAdded),
        maxWiresRemoved: left(L.maxWiresRemoved, c.wiresRemoved),
        maxParamMutations: left(L.maxParamMutations, c.paramMutations),
        noProgressPatience: 99,
    };
}

export function parseJudgment(text) {
    const start = text?.indexOf('{') ?? -1;
    const end = text?.lastIndexOf('}') ?? -1;
    if (start === -1 || end <= start) return { score: 0, justification: 'Judgment could not be parsed.' };
    try {
        const obj = JSON.parse(text.slice(start, end + 1));
        const score = Number(obj.score);
        return {
            score: Number.isFinite(score) ? Math.min(1, Math.max(0, score)) : 0,
            justification: typeof obj.justification === 'string' ? obj.justification.slice(0, 240) : '',
        };
    } catch {
        return { score: 0, justification: 'Judgment could not be parsed.' };
    }
}

async function judge({ model, goal, graph, cancellation }) {
    const messages = [
        { role: 'system', content: JUDGE_SYSTEM_PROMPT },
        { role: 'user', content: `Goal: ${goal}\nGraph:\n${summariseGraphForPrompt(graph)}\nReply with ONLY {"score": 0-1, "justification": "one sentence"}.` },
    ];
    try {
        const response = await model.generateTurn({ messages, tools: undefined, signal: cancellation.signal, mode: 'agent' });
        return parseJudgment(response.text);
    } catch (err) {
        const e = classifyError(err);
        if (e.code === ERROR_CODES.CANCELLED) throw e;
        return { score: 0, justification: `Judgment failed: ${e.message}` };
    }
}

async function exploreAlternatives(args, ctx, deps) {
    if (deps.forks.count >= BRANCH_LIMITS.maxForksPerRun) {
        return { ok: false, reason: 'Fork limit reached for this run.' };
    }
    if (deps.maxBranches < 2) return { ok: false, reason: 'The branch limit is 1, so no alternatives can be explored.' };
    const requested = clampInt(args?.count, 2, deps.maxBranches, 2);
    const reason = typeof args?.reason === 'string' && args.reason.trim() ? args.reason.trim().slice(0, 200) : 'explore alternatives';
    const forkIndex = ++deps.forks.count;
    const before = JSON.stringify(ctx.graph);
    const branches = [];

    for (let i = 0; i < requested; i++) {
        if (deps.cancellation.isCancelled()) return { ok: false, reason: 'Run was cancelled.' };
        const limits = branchLimits(ctx.budget);
        if (limits.maxTotalEvaluations < 1) break;

        const branchRunId = `${deps.runId}_f${forkIndex}_b${i + 1}`;
        const gradientsBefore = new Set(deps.services.gradients.keys());
        const branch = await runAirbot({
            goal: `${deps.goal}\nBranch ${i + 1} of ${requested}: ${reason}`,
            model: deps.model,
            capabilities: deps.capabilities,
            graph: ctx.graph,
            effortLevel: EFFORT_LEVELS.AUTONOMOUS,
            budgetLimits: limits,
            activityLog: deps.activityLog,
            cancellation: deps.cancellation,
            runId: branchRunId,
            transport: deps.transport,
            engineContext: deps.engineContext,
            resolveField: deps.resolveField,
            trackProgress: false,
            services: { ...deps.services, canRegister: false }, // Branches may create gradients but never register them
            history: deps.history ?? [],
            liveContext: deps.liveContext ?? null,
        });
        // Branch evaluations, tool calls and mutations count toward the run; branch turns do not use the turn ceiling
        ctx.budget.absorb({ ...branch.budget, turns: 0 });
        if (branch.status === 'cancelled') return { ok: false, reason: 'Run was cancelled.' };
        const gradientIds = [...deps.services.gradients.keys()].filter(k => !gradientsBefore.has(k));

        const valid = validateGraph(branch.graph.nodeInstances, branch.graph.wires, deps.engineContext, deps.resolveField).valid;
        let judgment = { score: null, justification: 'Not judged: the branch graph is invalid.' };
        if (valid && ctx.budget.consumeEvaluation().ok) {
            judgment = await judge({ model: deps.model, goal: deps.goal, graph: branch.graph, cancellation: deps.cancellation });
        }

        branches.push({
            index: i + 1,
            runId: branchRunId,
            status: branch.status,
            graph: branch.graph,
            valid,
            score: judgment.score,
            justification: judgment.justification,
            changed: JSON.stringify(branch.graph) !== before,
            gradientIds,
        });
    }

    if (!branches.length) return { ok: false, reason: 'No branch could be generated.' };

    const eligible = branches
        .filter(b => b.valid && b.changed && b.status !== 'error')
        .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.index - b.index);
    const winner = eligible[0] ?? null;

    for (const b of branches) {
        if (b === winner) continue;
        deps.store?.addAutonomousDiscard({
            variationId: makeId('var'),
            runId: b.runId,
            source: 'autonomous-branch',
            label: `branch ${b.index}`,
            graph: b.graph,
            createdAt: Date.now(),
        });
    }

    if (winner) ctx.graph = winner.graph;
    const summary = branches.map(({ graph, ...rest }) => rest);
    deps.record.push({ forkIndex, requested, winnerIndex: winner?.index ?? null, branches: summary, graphs: branches.map(b => b.graph) });

    return { ok: true, result: { winner: winner?.index ?? null, branches: summary }, progress: !!winner };
}

function errorCount(graph, engineContext, resolveField) {
    return validateGraph(graph.nodeInstances, graph.wires, engineContext, resolveField).issues.filter(i => i.severity === 'error').length;
}

function completionSummary(run) {
    const explored = run.alternatives.reduce((n, f) => n + f.branches.length - (f.winnerIndex != null ? 1 : 0), 0);
    const blocking = run.validation.issues.filter(i => i.severity === 'error').map(i => i.message);
    const failed = run.status === 'error';
    const headlineKey = failed ? 'airbot.autonomous.headlineFailed'
        : run.status === 'completed' ? 'airbot.notice.autonomousFinishedTitle'
        : 'airbot.autonomous.headlineStopped';
    const headlineParams = headlineKey === 'airbot.autonomous.headlineStopped' ? { reason: terminationLabel(run.termination) } : {};
    const lineEntries = [
        { key: 'airbot.autonomous.lineNodeCount', params: { count: run.graph.nodeInstances.length } },
        { key: 'airbot.autonomous.lineNodesAdded', params: { count: run.diff.nodesAdded.length } },
        { key: 'airbot.autonomous.lineNodesRemoved', params: { count: run.diff.nodesRemoved.length } },
        { key: 'airbot.autonomous.lineWiresAdded', params: { count: run.diff.wiresAdded.length } },
        { key: 'airbot.autonomous.lineAlternativesExplored', params: { count: explored } },
        { key: 'airbot.autonomous.lineCorrections', params: { count: run.corrections } },
        blocking.length
            ? { key: 'airbot.autonomous.lineBlocking', params: { count: blocking.length } }
            : { key: 'airbot.autonomous.lineNoBlocking', params: {} },
    ];
    return {
        headline: t(headlineKey, headlineParams),
        headlineKey,
        headlineParams,
        lines: lineEntries.map(e => t(e.key, e.params)),
        lineEntries,
        blockingIssues: blocking,
        alternativesExplored: explored,
        corrections: run.corrections,
        canCommit: canCommit(run),
        terminationReason: run.termination,
    };
}

function canCommit(run) {
    return run.status !== 'cancelled' && run.status !== 'error' && run.validation.valid;
}

// Never commits; needs user input
export async function runAutonomous({
    goal,
    live,
    model,
    capabilities,
    transport = {},
    engineContext = {},
    resolveField = null,
    activityLog = null,
    cancellation = createRunCancellation(),
    runId = makeId('auto'),
    store = null,
    branching = true,
    budgetLimits = AUTONOMOUS_BUDGET,
    buildGradient = null,
    registerGradient = null,
    now = () => Date.now(),
    history = [],
    liveContext = null,
}) {
    const startedAt = now();
    const services = { buildGradient, registerGradient, gradients: new Map(), canRegister: true };
    const deps = {
        goal, model, capabilities, transport, engineContext, resolveField,
        activityLog, cancellation, store, runId, forks: { count: 0 }, record: [], services,
        history, liveContext,
        maxBranches: Math.max(1, Math.min(BRANCH_LIMITS.maxBranchesPerFork, budgetLimits.maxBranchesPerFork ?? BRANCH_LIMITS.maxBranchesPerFork)),
    };
    const tracker = { prev: errorCount(live.graph, engineContext, resolveField), corrections: 0 };
    const onTurnEnd = graph => {
        const current = errorCount(graph, engineContext, resolveField);
        if (tracker.prev > 0 && current === 0) tracker.corrections++;
        tracker.prev = current;
    };

    const result = await runAirbot({
        goal, model, capabilities, graph: live.graph,
        effortLevel: EFFORT_LEVELS.AUTONOMOUS,
        budgetLimits, transport, engineContext, resolveField,
        activityLog, cancellation, runId,
        services,
        systemPrompt: AUTONOMOUS_SYSTEM_PROMPT,
        extraTools: branching ? [EXPLORE_TOOL] : [],
        toolHandlers: branching ? { explore_alternatives: (args, ctx) => exploreAlternatives(args, ctx, deps) } : {},
        onTurnEnd,
        history,
        liveContext,
    });

    const diff = diffGraphs(live.graph, result.graph);
    const validation = validateGraph(result.graph.nodeInstances, result.graph.wires, engineContext, resolveField);
    const b = result.budget;

    const run = {
        runId,
        effortLevel: EFFORT_LEVELS.AUTONOMOUS,
        status: result.status,
        termination: result.termination,
        startedAt,
        completedAt: now(),
        budget: b,
        turnCount: b.turns,
        evaluationCount: b.evaluations,
        toolCallCount: b.toolCalls,
        mutationCounts: {
            nodesAdded: b.nodesAdded, nodesRemoved: b.nodesRemoved,
            wiresAdded: b.wiresAdded, wiresRemoved: b.wiresRemoved, paramMutations: b.paramMutations,
        },
        currentBranchId: null,
        goal,
        baseGraphFingerprint: live.fingerprint,
        graph: result.graph,
        diff,
        validation,
        alternatives: deps.record,
        gradients: services.gradients,
        corrections: tracker.corrections,
        summary: result.summary ?? null,
        error: result.error ?? null,
    };
    run.completion = completionSummary(run);
    return run;
}

export function commitAlternative({ run, forkIndex, branchIndex, context = {}, resolveField = null }) {
    if (!run) return { ok: false, reason: 'no_run' };
    if (run.status !== 'completed') return { ok: false, reason: 'not_committable' };
    const fork = run.alternatives?.find(f => f.forkIndex === forkIndex);
    const graph = fork?.graphs?.[branchIndex - 1];
    if (!graph) return { ok: false, reason: 'not_available', message: t('airbot.divergence.not_found') };
    const validation = validateGraph(graph.nodeInstances, graph.wires, context, resolveField);
    if (validation.issues.some(i => i.severity === 'error')) return { ok: false, reason: 'invalid', issues: validation.issues };
    return commitShadowGraph(graph, { baseFingerprint: run.baseGraphFingerprint, context, resolveField });
}

export function commitAutonomousRun({ run, context = {}, resolveField = null, force = false }) {
    if (!run) return { ok: false, reason: 'no_run' };
    if (run.status === 'cancelled' || run.status === 'error') return { ok: false, reason: 'not_committable' };
    if (!run.validation.valid) return { ok: false, reason: 'invalid', issues: run.validation.issues };
    return commitShadowGraph(run.graph, {
        baseFingerprint: run.baseGraphFingerprint, context, resolveField, force,
    });
}
