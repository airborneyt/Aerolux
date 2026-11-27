// src/lib/aerolux/airbot/ideateRunner.js
// ideate: exactly three candidates per batch by default. each candidate is
// one model turn on its own shadow graph; no self-correction against validator output
// load commits one candidate through commitShadowGraph (one undo step)

import { runAirbot } from './runManager.js';
import { AUTONOMOUS_BUDGET } from './runBudgets.js';
import { createRunCancellation } from './cancellation.js';
import { EFFORT_LEVELS } from './graphActionPipeline.js';
import {
    createShadowGraph, validateShadowGraph, commitShadowGraph,
} from './shadowGraph.js';
import { renderCandidatePreview } from './candidateRender.js';
import { contextCheck } from './capabilities.js';
import { diffGraphs, summariseDiff } from './graphDiff.js';

export const IDEATE_CANDIDATE_COUNT = 3;
const MIN_COUNT = 1;
const MAX_COUNT = 8;

export const APPROACHES = Object.freeze(['minimal', 'layered', 'motion-led']);

// one generation per candidate; a transport retry may use the second evaluation
export const IDEATE_BUDGET = Object.freeze({
    ...AUTONOMOUS_BUDGET,
    maxTurns: 1,
    maxTotalEvaluations: 2,
    maxToolCalls: 32,
    noProgressPatience: 99,
});

export const IDEATE_SYSTEM_PROMPT = [
    'You are Airbot in Ideate mode.',
    'Build one design for the goal by calling graph tools on your working graph.',
    'You get a single turn: make your best attempt with the tool calls, then reply with one short sentence.',
].join(' ');

let idCounter = 0;
function makeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${++idCounter}`;
}

async function generateCandidate({ goal, index, count, base, model, capabilities, transport, engineContext, resolveField, activityLog, cancellation, batchRunId, sampleFrame }) {
    const approach = APPROACHES[index % APPROACHES.length];
    const candidateRunId = `${batchRunId}_c${index + 1}`;
    const createdAt = Date.now();

    const result = await runAirbot({
        goal: `${goal}\nCandidate ${index + 1} of ${count}. Approach: ${approach}.`,
        model,
        capabilities,
        graph: createShadowGraph(base),
        effortLevel: EFFORT_LEVELS.IDEATE,
        selection: {},
        transport,
        engineContext,
        resolveField,
        budgetLimits: IDEATE_BUDGET,
        activityLog,
        cancellation,
        runId: candidateRunId,
        systemPrompt: IDEATE_SYSTEM_PROMPT,
        trackProgress: false,
    });

    if (result.status === 'cancelled') return { cancelled: true };

    const variation = {
        variationId: makeId('var'),
        runId: candidateRunId,
        source: 'ideate',
        label: approach,
        graph: result.graph,
        createdAt,
        summary: result.summary ?? null,
        diff: summariseDiff(diffGraphs(base, result.graph)),
    };

    if (result.status === 'error') {
        return { ...variation, status: 'failed', issues: [], preview: null, error: result.error };
    }

    const validation = validateShadowGraph(result.graph, engineContext, resolveField);
    const preview = renderCandidatePreview(result.graph, engineContext, resolveField, { sampleFrame });
    const status = validation.valid && preview.ok ? 'ok' : 'invalid';

    return { ...variation, status, issues: validation.issues, preview, error: null };
}

/**
    generates one Ideate batch from a live snapshot. the snapshot's fingerprint is kept
    with the batch so load can detect a live graph that changed since generation

@param {{goal:string, live:{graph:Object, fingerprint:string}, count?:number, model:Object,
    capabilities:Object, transport?:Object, engineContext?:Object, resolveField?:Function,
    activityLog?:Object, cancellation?:Object, store:Object}} opts
@returns {Promise<{status:string, termination:string, batch:Object|null, candidates:Array}>}
*/
export async function runIdeate({
    goal,
    live,
    count = IDEATE_CANDIDATE_COUNT,
    model,
    capabilities,
    transport = {},
    engineContext = {},
    resolveField = null,
    activityLog = null,
    cancellation = createRunCancellation(),
    store,
    sampleFrame,
}) {
    if (!capabilities?.toolCalling || !contextCheck(capabilities).ok) {
        return { status: 'error', termination: 'capability', batch: null, candidates: [] };
    }

    const n = Math.min(MAX_COUNT, Math.max(MIN_COUNT, Math.round(Number(count) || MIN_COUNT)));
    const batchRunId = makeId('ideate');
    const candidates = [];

    for (let i = 0; i < n; i++) {
        if (cancellation.isCancelled()) return { status: 'cancelled', termination: 'cancelled', batch: null, candidates };
        const candidate = await generateCandidate({
            goal, index: i, count: n, base: live.graph, model, capabilities, transport,
            engineContext, resolveField, activityLog, cancellation, batchRunId, sampleFrame,
        });
        if (candidate.cancelled) return { status: 'cancelled', termination: 'cancelled', batch: null, candidates };
        candidates.push(candidate);
    }

    const batch = {
        batchId: batchRunId,
        goal,
        baseFingerprint: live.fingerprint,
        createdAt: Date.now(),
        candidates,
    };
    store.replaceIdeateBatch(batch);
    return { status: 'completed', termination: 'done', batch, candidates };
}

/**
    loads one candidate into the live graph: exactly one undo step, no agent resume.
    refuses candidates that failed or are invalid, and refuses if the live graph has
    diverged since generation (unless force is set)
*/
export function loadIdeateCandidate({ store, variationId, context = {}, resolveField = null, force = false }) {
    const batch = store.getIdeateBatch();
    const candidate = batch?.candidates.find(c => c.variationId === variationId);
    if (!candidate) return { ok: false, reason: 'not_found' };
    if (candidate.status !== 'ok') return { ok: false, reason: 'not_loadable', issues: candidate.issues };

    const committed = commitShadowGraph(candidate.graph, {
        baseFingerprint: batch.baseFingerprint, context, resolveField, force,
    });
    if (!committed.ok) return committed;
    return { ok: true, variationId };
}

// dismissing is store-only: no graph change, no undo entry
export function dismissIdeateCandidate({ store, variationId }) {
    return store.dismissIdeateCandidate(variationId);
}
