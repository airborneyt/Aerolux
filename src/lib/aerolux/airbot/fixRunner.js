// src/lib/aerolux/airbot/fixRunner.js
// fix: snapshot -> shadow clone -> deterministic repairs -> validate -> bounded correction loop (only for faults left over) -> diff -> apply
// repairs go through the graph action pipeline with skipValidation; 
// the final validation decides, and commitShadowGraph revalidates on apply

import { NODE_DEFS } from '../kinetic/nodeRegistry.js';
import { ACTION_TYPES, EFFORT_LEVELS, applyGraphAction, normaliseParamValue } from './graphActionPipeline.js';
import {
    validateGraph, paramProblem, targetProblem, rateProblem, rateBand, RATE_PARAMS,
} from './graphValidator.js';
import { diffGraphs, summariseDiff } from './graphDiff.js';
import { applyInScope, graphLevels } from './nodeRefs.js';
import { createShadowGraph, commitShadowGraph } from './shadowGraph.js';
import { runAirbot } from './runManager.js';
import { createRunCancellation } from './cancellation.js';
import { contextCheck } from './capabilities.js';
import { AUTONOMOUS_BUDGET } from './runBudgets.js';

// narrow correction loop: few turns, few evaluations
export const FIX_BUDGET = Object.freeze({
    ...AUTONOMOUS_BUDGET,
    maxTurns: 4,
    noProgressPatience: 3,
    maxTotalEvaluations: 5,
    maxToolCalls: 24,
});

// plain validation errors get a short pass: the deterministic repairs did most of the work,
// so a model call only has to clear what is left (balance between speed and repair)
export const FIX_CORRECTION_BUDGET = Object.freeze({
    ...AUTONOMOUS_BUDGET,
    maxTurns: 2,
    noProgressPatience: 1,
    maxTotalEvaluations: 2,
    maxToolCalls: 6,
});

// a described problem keeps the full narrow loop; validation-only faults get the short one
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

/**
    plans deterministic repairs against the current shadow graph. operations are planned
    in order and simulated, so later operations see the effects of earlier ones

@returns {Array<{kind:string, description:string, action:Object}>}
*/
// plans repairs for every graph level (root and each composite's contents). each operation
// records the level it applies to, so applyOps can run it in the right place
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
    const label = n => n?.label ?? NODE_DEFS[n?.nodeId]?.label ?? n?.nodeId;
    const removeNode = (n, kind, reason) => {
        removedNodes.add(n.instanceId);
        ops.push({ kind, description: `Remove "${label(n)}" (${reason})`, action: { type: ACTION_TYPES.REMOVE_NODE, instanceId: n.instanceId } });
    };

    // 1. broken wires
    for (const w of graph.wires) {
        const from = byId.get(w.fromId), to = byId.get(w.toId);
        const toShape = to ? shapeOf(to) : null;
        const portOk = toShape && (w.toPort === 'inputB' ? toShape.isMultiInput : toShape.hasInput);
        if (!from || !to || w.fromPort !== 'output' || !portOk) {
            removedWires.add(w.id);
            ops.push({ kind: 'dangling_wire', description: `Remove broken wire ${w.id}`, action: { type: ACTION_TYPES.REMOVE_WIRE, wireId: w.id } });
        }
    }

    // 2. unknown node types
    for (const n of nodes) {
        if (n.nodeId !== 'composite' && !NODE_DEFS[n.nodeId]) removeNode(n, 'unknown_node', 'unknown node type');
    }

    // 3. output targets: unknown devices, then duplicates
    const seenTargets = new Set();
    for (const n of nodes) {
        if (n.nodeId !== 'output' || removedNodes.has(n.instanceId)) continue;
        const target = n.params?.target ?? 'canvas';
        if (targetProblem(target, context)) {
            removeNode(n, 'bad_target', 'targets an unknown device');
        } else if (n.enabled !== false) {
            if (seenTargets.has(target)) removeNode(n, 'duplicate_target', `duplicate Output for "${target}"`);
            else seenTargets.add(target);
        }
    }

    // 4. canvas/device collisions: a device output for a stage device duplicates the canvas
    // output on that device. the canvas output stays in effect; the redundant device Output is
    // removed, and the diff shows it so the user can reject the change
    const canvasInEffect = nodes.some(n => n.nodeId === 'output' && !removedNodes.has(n.instanceId)
        && n.enabled !== false && (n.params?.target ?? 'canvas') === 'canvas');
    if (canvasInEffect) {
        for (const n of nodes) {
            if (n.nodeId !== 'output' || removedNodes.has(n.instanceId) || n.enabled === false) continue;
            const target = n.params?.target ?? 'canvas';
            if (target === 'canvas' || target === 'group' || targetProblem(target, context)) continue;
            removeNode(n, 'canvas_device_collision', `duplicates the canvas Output on "${target}"`);
        }
    }

    // 5. invalid parameter values (normalisation resets them)
    for (const n of nodes) {
        if (removedNodes.has(n.instanceId)) continue;
        const def = NODE_DEFS[n.nodeId];
        if (!def) continue;
        for (const [key, value] of Object.entries(n.params ?? {})) {
            const d = def.params?.[key];
            if (!d || (n.nodeId === 'output' && key === 'target')) continue;
            if (paramProblem(n, key, d, value, context)) {
                ops.push({
                    kind: 'invalid_param', description: `Reset "${label(n)}" ${key} to a valid value`,
                    action: { type: ACTION_TYPES.SET_PARAM, instanceId: n.instanceId, key, value },
                });
            }
        }
    }

    // 6. rate-like parameters mismatched with the inherited transport
    if (context.transport) {
        const band = rateBand(context.transport);
        for (const n of nodes) {
            if (removedNodes.has(n.instanceId)) continue;
            for (const key of RATE_PARAMS) {
                const value = n.params?.[key];
                if (rateProblem(value, context.transport)) {
                    const clamped = Math.min(band.max, Math.max(band.min, Number.isFinite(value) && value > 0 ? value : band.min));
                    ops.push({
                        kind: 'rate_mismatch', description: `Bring "${label(n)}" ${key} into the transport band`,
                        action: { type: ACTION_TYPES.SET_PARAM, instanceId: n.instanceId, key, value: clamped },
                    });
                }
            }
        }
    }

    // 7. Outputs with no valid input: wire the only free source, if there is exactly one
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
                kind: 'unwired_output', description: `Wire "${label(src)}" into the Output`,
                action: { type: ACTION_TYPES.ADD_WIRE, fromId: src.instanceId, fromPort: 'output', toId: out.instanceId, toPort: 'input' },
            });
        }
    }

    // 8. orphaned nodes (generators may legitimately stand alone)
    const finalWires = [...liveWires(), ...plannedWires];
    const connected = new Set(finalWires.flatMap(w => [w.fromId, w.toId]));
    for (const n of nodes) {
        if (removedNodes.has(n.instanceId) || n.nodeId === 'output' || INTERNAL_IDS.has(n.nodeId)) continue;
        const def = NODE_DEFS[n.nodeId];
        if (def?.hasInput === false) continue;
        if (!connected.has(n.instanceId)) removeNode(n, 'orphan', 'not connected to anything');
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
            repairs.push({ kind: op.kind, description: op.description, applied: true });
        } else {
            repairs.push({ kind: op.kind, description: op.description, applied: false, reason: result.reason });
        }
    }
    return { graph: current, repairs };
}

function summarise(repairs, diff, validation, modelSummary) {
    const applied = repairs.filter(r => r.applied);
    const errors = validation.issues.filter(i => i.severity === 'error');
    return {
        headline: applied.length ? `Repaired ${applied.length} fault(s).` : 'No deterministic repairs were needed.',
        repairs: applied.map(r => r.description),
        diff: summariseDiff(diff),
        validation: validation.valid ? 'Graph is valid.' : `${errors.length} validation error(s) remain.`,
        modelSummary,
    };
}

/**
    runs a fix repair against a live snapshot. never touches the live store.

@param {{live:{graph:Object, fingerprint:string}, context?:Object, model?:Object,
    capabilities?:Object, resolveField?:Function, activityLog?:Object,
    cancellation?:Object, transport?:Object, runId?:string}} opts
@returns {Promise<{status:'no_faults'|'ready'|'unresolved'|'cancelled', fix:Object|null, reason?:string}>}
*/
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
}) {
    const original = live.graph;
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
        });

        if (result.status === 'cancelled') return { status: 'cancelled', fix: null, reason: 'cancelled' };
        graph = result.graph;
        modelSummary = result.summary ?? null;
    }

    const changed = JSON.stringify(graph.nodeInstances) !== JSON.stringify(original.nodeInstances)
        || JSON.stringify(graph.wires) !== JSON.stringify(original.wires);
    if (!changed && described && !hasErrors(graph, context, resolveField)) return { status: 'no_change', fix: null, reason: null, modelSummary };
    const problemNotChecked = described && !canCorrect && !initialErrors ? 'problem_not_checked' : null;
    const status = hasErrors(graph, context, resolveField) ? 'unresolved' : 'ready';
    return finishFix({ status, live, original, graph, repairs, context, resolveField, modelSummary, reason: problemNotChecked });
}

function finishFix({ status, live, original, graph, repairs, context, resolveField, modelSummary, reason = null }) {
    const validation = validateGraph(graph.nodeInstances, graph.wires, context, resolveField);
    const diff = diffGraphs(original, graph);
    const fix = {
        fixId: makeId(),
        baseFingerprint: live.fingerprint,
        graph,
        diff,
        repairs,
        validation,
        summary: summarise(repairs, diff, validation, modelSummary),
    };
    return { status, fix, reason };
}

/**
    applies a fix as one explicit commit. refuses invalid fixes; commitShadowGraph
    revalidates and detects divergence from the live graph since the snapshot
*/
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
