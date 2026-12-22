// src/lib/aerolux/airbot/fixRunner.js
// fix: snapshot -> shadow clone -> deterministic repairs -> validate -> bounded correction loop (only for faults left over) -> diff -> apply
// repairs go through the graph action pipeline with skipValidation; 
// the final validation decides, and commitShadowGraph revalidates on apply

import { NODE_DEFS } from '../kinetic/nodeRegistry.js';
import { ACTION_TYPES, EFFORT_LEVELS, applyGraphAction, normaliseParamValue } from './graphActionPipeline.js';
import {
    validateGraph, paramProblem, targetProblem, rateProblem, rateBand, RATE_PARAMS,
} from './graphValidator.js';
import { diffGraphs, summariseDiffEntries } from './graphDiff.js';
import { t } from '../../../stores/locale.svelte.js';
import { applyInScope, graphLevels } from './nodeRefs.js';
import { createShadowGraph, commitShadowGraph } from './shadowGraph.js';
import { runAirbot } from './runManager.js';
import { createRunCancellation } from './cancellation.js';
import { contextCheck } from './capabilities.js';
import { AUTONOMOUS_BUDGET } from './runBudgets.js';
import { searchKnowledge, formatKnowledgePrompt, loadCorpus } from './knowledge/retrieval.js';

export const FIX_BUDGET = Object.freeze({
    ...AUTONOMOUS_BUDGET,
    maxTurns: 4,
    noProgressPatience: 3,
    maxTotalEvaluations: 5,
    maxToolCalls: 24,
});

export const FIX_CORRECTION_BUDGET = Object.freeze({
    ...AUTONOMOUS_BUDGET,
    maxTurns: 2,
    noProgressPatience: 1,
    maxTotalEvaluations: 2,
    maxToolCalls: 6,
});

export function fixBudgetFor({ described }) {
    return described ? FIX_BUDGET : FIX_CORRECTION_BUDGET;
}

export const FIX_SYSTEM_PROMPT = [
    'You are Airbot in Fix mode.',
    'Repair the listed validation errors and any problem the user describes, using tools. Change only what those need. Do not add unrelated nodes.',
    'When the graph has no remaining errors, reply with one short sentence and no tool calls.',
].join(' ');

const INTERNAL_IDS = new Set(['groupInput', 'groupInputB', 'composite']);

let idCounter = 0;
function makeId() { return `fix_${Date.now().toString(36)}_${++idCounter}`; }

function hasErrors(graph, context, resolveField) {
    return !validateGraph(graph.nodeInstances, graph.wires, context, resolveField).valid;
}

function shapeOf(node) {
    const def = NODE_DEFS[node.nodeId];
    return {
        hasInput: node.hasInput ?? def?.hasInput ?? false,
        isMultiInput: node.isMultiInput ?? def?.isMultiInput ?? false,
    };
}

export function planRepairs(graph, context = {}) {
    return graphLevels(graph).flatMap(level =>
        planLevel({ nodeInstances: level.nodeInstances, wires: level.wires }, context)
            .map(op => ({ ...op, scope: level.scope })));
}

function planLevel(graph, context = {}) {
    const ops = [];
    const nodes = graph.nodeInstances;
    const byId = new Map(nodes.map(n => [n.instanceId, n]));
    const removedNodes = new Set();
    const removedWires = new Set();

    const liveWires = () => graph.wires.filter(w =>
        !removedWires.has(w.id) && !removedNodes.has(w.fromId) && !removedNodes.has(w.toId));
    const label = n => n?.label ?? (NODE_DEFS[n?.nodeId]?.labelKey ? t(NODE_DEFS[n?.nodeId].labelKey) : NODE_DEFS[n?.nodeId]?.label) ?? n?.nodeId;
    const removeNode = (n, kind, descriptionKey, descriptionParams) => {
        removedNodes.add(n.instanceId);
        ops.push({ kind, descriptionKey, descriptionParams, description: t(descriptionKey, descriptionParams), action: { type: ACTION_TYPES.REMOVE_NODE, instanceId: n.instanceId } });
    };

    for (const w of graph.wires) {
        const from = byId.get(w.fromId), to = byId.get(w.toId);
        const toShape = to ? shapeOf(to) : null;
        const portOk = toShape && (w.toPort === 'inputB' ? toShape.isMultiInput : toShape.hasInput);
        if (!from || !to || w.fromPort !== 'output' || !portOk) {
            removedWires.add(w.id);
            ops.push({ kind: 'dangling_wire', descriptionKey: 'airbot.fix.repairRemoveWire', descriptionParams: { id: w.id }, description: t('airbot.fix.repairRemoveWire', { id: w.id }), action: { type: ACTION_TYPES.REMOVE_WIRE, wireId: w.id } });
        }
    }

    for (const n of nodes) {
        if (n.nodeId !== 'composite' && !NODE_DEFS[n.nodeId]) removeNode(n, 'unknown_node', 'airbot.fix.repairRemoveUnknownNode', { label: label(n) });
    }

    const seenTargets = new Set();
    for (const n of nodes) {
        if (n.nodeId !== 'output' || removedNodes.has(n.instanceId)) continue;
        const target = n.params?.target ?? 'canvas';
        if (targetProblem(target, context)) {
            removeNode(n, 'bad_target', 'airbot.fix.repairRemoveBadTarget', { label: label(n) });
        } else if (n.enabled !== false) {
            if (seenTargets.has(target)) removeNode(n, 'duplicate_target', 'airbot.fix.repairRemoveDuplicateTarget', { label: label(n), target });
            else seenTargets.add(target);
        }
    }

    const canvasInEffect = nodes.some(n => n.nodeId === 'output' && !removedNodes.has(n.instanceId)
        && n.enabled !== false && (n.params?.target ?? 'canvas') === 'canvas');
    if (canvasInEffect) {
        for (const n of nodes) {
            if (n.nodeId !== 'output' || removedNodes.has(n.instanceId) || n.enabled === false) continue;
            const target = n.params?.target ?? 'canvas';
            if (target === 'canvas' || target === 'group' || targetProblem(target, context)) continue;
            removeNode(n, 'canvas_device_collision', 'airbot.fix.repairRemoveCanvasCollision', { label: label(n), target });
        }
    }

    for (const n of nodes) {
        if (removedNodes.has(n.instanceId)) continue;
        const def = NODE_DEFS[n.nodeId];
        if (!def) continue;
        for (const [key, value] of Object.entries(n.params ?? {})) {
            const d = def.params?.[key];
            if (!d || (n.nodeId === 'output' && key === 'target')) continue;
            if (paramProblem(n, key, d, value, context)) {
                ops.push({
                    kind: 'invalid_param', descriptionKey: 'airbot.fix.repairResetParam', descriptionParams: { label: label(n), param: key }, description: t('airbot.fix.repairResetParam', { label: label(n), param: key }),
                    action: { type: ACTION_TYPES.SET_PARAM, instanceId: n.instanceId, key, value },
                });
            }
        }
    }

    if (context.transport) {
        const band = rateBand(context.transport);
        for (const n of nodes) {
            if (removedNodes.has(n.instanceId)) continue;
            for (const key of RATE_PARAMS) {
                const value = n.params?.[key];
                if (rateProblem(value, context.transport)) {
                    const clamped = Math.min(band.max, Math.max(band.min, Number.isFinite(value) && value > 0 ? value : band.min));
                    ops.push({
                        kind: 'rate_mismatch', descriptionKey: 'airbot.fix.repairRateParam', descriptionParams: { label: label(n), param: key }, description: t('airbot.fix.repairRateParam', { label: label(n), param: key }),
                        action: { type: ACTION_TYPES.SET_PARAM, instanceId: n.instanceId, key, value: clamped },
                    });
                }
            }
        }
    }

    const plannedWires = [];
    for (const out of nodes) {
        if (out.nodeId !== 'output' || out.enabled === false || removedNodes.has(out.instanceId)) continue;
        const current = [...liveWires(), ...plannedWires];
        const fed = current.some(w => w.toId === out.instanceId && w.toPort !== 'inputB');
        if (fed) continue;
        const sources = nodes.filter(n =>
            n.nodeId !== 'output' && !removedNodes.has(n.instanceId) &&
            NODE_DEFS[n.nodeId] && !NODE_DEFS[n.nodeId].internal && !INTERNAL_IDS.has(n.nodeId) &&
            !current.some(w => w.fromId === n.instanceId));
        if (sources.length === 1) {
            const src = sources[0];
            const wire = { id: makeId(), fromId: src.instanceId, fromPort: 'output', toId: out.instanceId, toPort: 'input' };
            plannedWires.push(wire);
            ops.push({
                kind: 'unwired_output', descriptionKey: 'airbot.fix.repairWireOutput', descriptionParams: { label: label(src) }, description: t('airbot.fix.repairWireOutput', { label: label(src) }),
                action: { type: ACTION_TYPES.ADD_WIRE, fromId: src.instanceId, fromPort: 'output', toId: out.instanceId, toPort: 'input' },
            });
        }
    }

    const finalWires = [...liveWires(), ...plannedWires];
    const connected = new Set(finalWires.flatMap(w => [w.fromId, w.toId]));
    for (const n of nodes) {
        if (removedNodes.has(n.instanceId) || n.nodeId === 'output' || INTERNAL_IDS.has(n.nodeId)) continue;
        const def = NODE_DEFS[n.nodeId];
        if (def?.hasInput === false) continue;
        if (!connected.has(n.instanceId)) removeNode(n, 'orphan', 'airbot.fix.repairRemoveOrphan', { label: label(n) });
    }

    return ops;
}

function applyOps(graph, ops) {
    let current = graph;
    const repairs = [];
    for (const op of ops) {
        const { result, graph: next } = applyInScope(current, op.scope ?? [], flat =>
            applyGraphAction(flat, op.action, { effortLevel: EFFORT_LEVELS.FIX, skipValidation: true }));
        if (result.ok) {
            current = next;
            repairs.push({ kind: op.kind, description: op.description, descriptionKey: op.descriptionKey ?? null, descriptionParams: op.descriptionParams ?? {}, applied: true });
        } else {
            repairs.push({ kind: op.kind, description: op.description, descriptionKey: op.descriptionKey ?? null, descriptionParams: op.descriptionParams ?? {}, applied: false, reason: result.reason });
        }
    }
    return { graph: current, repairs };
}

function summarise(repairs, diff, validation, modelSummary) {
    const applied = repairs.filter(r => r.applied);
    const errors = validation.issues.filter(i => i.severity === 'error');
    const headlineKey = applied.length ? 'airbot.fix.headlineRepaired' : 'airbot.fix.headlineNoRepairs';
    const headlineParams = applied.length ? { count: applied.length } : {};
    const validationKey = validation.valid ? 'airbot.fix.validationValid' : 'airbot.fix.validationRemaining';
    const validationParams = validation.valid ? {} : { count: errors.length };
    const diffEntries = summariseDiffEntries(diff);
    return {
        headline: t(headlineKey, headlineParams),
        headlineKey,
        headlineParams,
        repairs: applied.map(r => r.description),
        repairEntries: applied.map(r => ({ key: r.descriptionKey ?? null, params: r.descriptionParams ?? {}, text: r.description })),
        diff: diffEntries.map(e => t(e.key, e.params)),
        diffEntries,
        validation: t(validationKey, validationParams),
        validationKey,
        validationParams,
        modelSummary,
    };
}

// Never touches the live store
export async function runFix({
    live,
    context = {},
    model = null,
    capabilities = null,
    resolveField = null,
    activityLog = null,
    cancellation = createRunCancellation(),
    transport = {},
    runId = `fix_run_${Date.now().toString(36)}`,
    problem = '',
    history = [],
    liveContext = null,
    knowledge = null,
}) {
    const original = live.graph;
    if (!knowledge && problem.trim()) await loadCorpus();
    const resolvedKnowledge = knowledge ?? (problem.trim() ? searchKnowledge(problem, { limit: 3 }) : null);
    let references = resolvedKnowledge?.confident ? (resolvedKnowledge.references ?? []) : [];
    const shadow = createShadowGraph(original);
    const ops = planRepairs(shadow, context);
    const { graph: repaired, repairs } = applyOps(shadow, ops);

    const initialErrors = hasErrors(repaired, context, resolveField);
    const described = problem.trim();
    const canCorrect = !!capabilities?.toolCalling && contextCheck(capabilities).ok && model;
    if (!ops.length && !initialErrors && !described) return { status: 'no_faults', fix: null };

    let graph = repaired;
    let modelSummary = null;

    if (initialErrors || (described && canCorrect)) {
        if (!canCorrect) {
            return finishFix({ status: 'unresolved', live, original, graph, repairs, context, resolveField, modelSummary, reason: 'no_model' });
        }

        const remaining = validateGraph(repaired.nodeInstances, repaired.wires, context, resolveField).issues
            .filter(i => i.severity === 'error').map(i => `- ${i.message}`);
        const result = await runAirbot({
            goal: correctionGoal(remaining, described),
            model, capabilities, graph: repaired,
            effortLevel: EFFORT_LEVELS.FIX,
            selection: {}, transport, engineContext: context, resolveField,
            budgetLimits: fixBudgetFor({ described: !!described }),
            activityLog, cancellation, runId,
            systemPrompt: FIX_SYSTEM_PROMPT,
            trackProgress: true,
            excludeTools: ['run_validator'],
            stopWhen: described ? undefined : g => !hasErrors(g, context, resolveField),
            history,
            liveContext,
            contextNotes: resolvedKnowledge?.confident ? [formatKnowledgePrompt(resolvedKnowledge, { maxPassages: 3 })] : [],
        });

        if (result.status === 'cancelled') return { status: 'cancelled', fix: null, reason: 'cancelled' };
        graph = result.graph;
        modelSummary = result.summary ?? null;
        references = mergeRefs(references, result.docReferences ?? []);
    }

    const changed = JSON.stringify(graph.nodeInstances) !== JSON.stringify(original.nodeInstances)
        || JSON.stringify(graph.wires) !== JSON.stringify(original.wires);
    if (!changed && described && !hasErrors(graph, context, resolveField)) return { status: 'no_change', fix: null, reason: null, modelSummary };
    const problemNotChecked = described && !canCorrect && !initialErrors ? 'problem_not_checked' : null;
    const status = hasErrors(graph, context, resolveField) ? 'unresolved' : 'ready';
    return finishFix({ status, live, original, graph, repairs, context, resolveField, modelSummary, reason: problemNotChecked, references });
}

function mergeRefs(primary, extra) {
    const out = [];
    const seen = new Set();
    for (const ref of [...(primary ?? []), ...(extra ?? [])]) {
        if (!ref?.docPath) continue;
        const key = `${ref.docPath}::${ref.heading ?? ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ ...ref, n: out.length + 1 });
        if (out.length >= 4) break;
    }
    return out;
}

function finishFix({ status, live, original, graph, repairs, context, resolveField, modelSummary, reason = null, references = [] }) {
    const validation = validateGraph(graph.nodeInstances, graph.wires, context, resolveField);
    const diff = diffGraphs(original, graph);
    const fix = {
        fixId: makeId(),
        baseFingerprint: live.fingerprint,
        graph,
        diff,
        repairs,
        validation,
        references,
        summary: summarise(repairs, diff, validation, modelSummary),
    };
    return { status, fix, reason };
}

export function applyFix({ fix, context = {}, resolveField = null, force = false }) {
    if (!fix) return { ok: false, reason: 'no_fix' };
    if (!fix.validation.valid) return { ok: false, reason: 'invalid', issues: fix.validation.issues };
    return commitShadowGraph(fix.graph, {
        baseFingerprint: fix.baseFingerprint, context, resolveField, force,
    });
}


function correctionGoal(remaining, described) {
    const parts = [];
    if (remaining.length) parts.push(`Resolve these validation errors:\n${remaining.join('\n')}`);
    if (described) parts.push(`Fix this problem in the graph: ${described}\nChange only what this problem needs. Keep unrelated nodes unchanged.`);
    return parts.join('\n\n');
}
