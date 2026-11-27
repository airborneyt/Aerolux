// src/lib/aerolux/airbot/graphValidator.js
// non-LLM graph validator. same compileGraph.js path a real graph
// compiles through, plus structural, behavioural, and complexity checks

import { compileGraph } from '../kinetic/compileGraph.js';
import { NODE_DEFS } from '../kinetic/nodeRegistry.js';
import { buildRefTable } from './nodeRefs.js';

const OUTPUT_NODE_ID = 'output';
const SPECIAL_TARGETS = Object.freeze(['canvas', 'group']);

export const MIN_RATE_PERIOD_TICKS = 2;
export const RATE_PARAMS = Object.freeze(['rateHz']);

const COMPLEXITY_WARN = {
    nodeCount: 60,
    wireCount: 90,
    automationPoints: 400,
};

function issue(severity, category, message, affectedRefs = []) {
    return { severity, category, message, affectedRefs };
}

function instanceIndex(nodeInstances) {
    return new Map(nodeInstances.map(n => [n.instanceId, n]));
}

// transport-aware rate helpers

export function ticksPerSecond(transport) {
    return ((transport?.timeDiv ?? 96) * (transport?.bpm ?? 120)) / 60;
}

export function rateBand(transport) {
    const tps = ticksPerSecond(transport);
    const window = transport?.totalDuration ?? 768;
    return { min: tps / window, max: tps / MIN_RATE_PERIOD_TICKS };
}

export function rateProblem(rate, transport) {
    if (!transport || typeof rate !== 'number' || !Number.isFinite(rate)) return null;
    const window = transport.totalDuration ?? 768;
    const period = rate > 0 ? ticksPerSecond(transport) / rate : Infinity;
    if (period < MIN_RATE_PERIOD_TICKS) return `cycles faster than once every ${MIN_RATE_PERIOD_TICKS} ticks`;
    if (period > window) return `does not complete one cycle in the ${window}-tick window`;
    return null;
}

// parameter problems

export function targetProblem(value, context) {
    if (typeof value !== 'string' || !value) return 'must name a target';
    if (SPECIAL_TARGETS.includes(value)) return null;
    if (!context?.devices) return null;
    return context.devices.some(d => d.id === value) ? null : 'targets a device that is not on the Stage';
}

export function paramProblem(node, key, d, value, context) {
    if (node.nodeId === OUTPUT_NODE_ID && key === 'target') return targetProblem(value, context);
    if (d.type === 'knob' || d.type === 'float' || d.type === 'int') {
        if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a finite number';
        if (d.type === 'int' && !Number.isInteger(value)) return 'must be an integer';
        if (!d.wrap && d.min != null && value < d.min) return `is below its minimum ${d.min}`;
        if (!d.wrap && d.max != null && value > d.max) return `is above its maximum ${d.max}`;
        return null;
    }
    if (d.type === 'toggle') return typeof value === 'boolean' ? null : 'must be true or false';
    if (d.type === 'select' && Array.isArray(d.options)) {
        return d.options.some(o => o.value === value) ? null : 'is not a valid option';
    }
    return null;
}

function nodeLabel(n) {
    return n.label ?? NODE_DEFS[n.nodeId]?.label ?? n.nodeId;
}

// structural checks

function checkNodeReferences(nodeInstances, issues) {
    for (const n of nodeInstances) {
        if (n.nodeId !== 'composite' && !NODE_DEFS[n.nodeId]) {
            issues.push(issue('error', 'structural', `Unknown node type "${n.nodeId}".`, [n.instanceId]));
        }
    }
}

function checkWireReferences(nodeInstances, wires, issues) {
    const ids = instanceIndex(nodeInstances);
    for (const w of wires) {
        if (!ids.has(w.fromId) || !ids.has(w.toId)) {
            issues.push(issue('error', 'structural', 'Wire references a node that does not exist.', [w.id ?? `${w.fromId}->${w.toId}`]));
            continue;
        }
        const target = ids.get(w.toId);
        const def = NODE_DEFS[target.nodeId];
        const hasInput = target.hasInput ?? def?.hasInput ?? false;
        const isMulti  = target.isMultiInput ?? def?.isMultiInput ?? false;

        if (w.toPort === 'inputB' && !isMulti) {
            issues.push(issue('error', 'structural', `"${nodeLabel(target)}" has no second input port.`, [target.instanceId]));
        }
        if (w.toPort !== 'inputB' && !hasInput) {
            issues.push(issue('error', 'structural', `"${nodeLabel(target)}" has no input port.`, [target.instanceId]));
        }
    }
}

function checkParams(nodeInstances, context, issues) {
    for (const n of nodeInstances) {
        const def = NODE_DEFS[n.nodeId];
        if (!def) continue;
        for (const [key, value] of Object.entries(n.params ?? {})) {
            const d = def.params?.[key];
            if (!d) {
                issues.push(issue('warning', 'structural', `"${nodeLabel(n)}" has an unknown parameter "${key}".`, [n.instanceId]));
                continue;
            }
            const problem = paramProblem(n, key, d, value, context);
            if (problem) issues.push(issue('error', 'structural', `"${nodeLabel(n)}" parameter "${key}" ${problem}.`, [n.instanceId]));
        }
    }
}

function checkOutputs(nodeInstances, wires, issues, nested = false) {
    const outputs = nodeInstances.filter(n => n.nodeId === OUTPUT_NODE_ID && n.enabled !== false);
    const incoming = new Map();
    for (const w of wires) {
        if (!incoming.has(w.toId)) incoming.set(w.toId, []);
        incoming.get(w.toId).push(w);
    }

    const targetOwners = new Map();
    for (const out of outputs) {
        const hasSource = (incoming.get(out.instanceId) ?? []).some(w => w.toPort !== 'inputB');
        if (!hasSource) {
            issues.push(issue('error', 'structural', 'Output node has nothing wired into it (unreachable output).', [out.instanceId]));
        }
        // only enabled outputs take part in the effective-target check
        if (out.enabled === false) continue;
        const target = out.params?.target ?? 'canvas';
        if (!targetOwners.has(target)) targetOwners.set(target, []);
        targetOwners.get(target).push(out.instanceId);
    }

    for (const [target, owners] of targetOwners) {
        if (owners.length > 1) {
            issues.push(issue('error', 'structural', `Multiple Output nodes target "${target}".`, owners));
        }
    }

    if (!outputs.length && !nested) {
        issues.push(issue('warning', 'structural', 'Graph has no Output node; nothing will render.', []));
    }
}

// a device output overrides the canvas output for that device; allowed, but worth flagging
function checkCollisions(nodeInstances, context, issues) {
    const targets = nodeInstances
        .filter(n => n.nodeId === OUTPUT_NODE_ID && n.enabled !== false)
        .map(n => n.params?.target ?? 'canvas');
    if (!targets.includes('canvas')) return;
    for (const t of targets) {
        if (SPECIAL_TARGETS.includes(t)) continue;
        if (!context?.devices || context.devices.some(d => d.id === t)) {
            issues.push(issue('warning', 'behavioural', `The Output for device "${t}" overrides the canvas Output on that device.`, [t]));
        }
    }
}

function checkOrphans(nodeInstances, wires, issues) {
    const connected = new Set();
    for (const w of wires) { connected.add(w.fromId); connected.add(w.toId); }

    for (const n of nodeInstances) {
        if (n.nodeId === OUTPUT_NODE_ID || n.nodeId === 'groupInput' || n.nodeId === 'groupInputB') continue;
        const def = NODE_DEFS[n.nodeId];
        const isGenerator = def?.hasInput === false;
        if (!connected.has(n.instanceId) && !isGenerator) {
            issues.push(issue('warning', 'structural', `"${nodeLabel(n)}" is not connected to anything.`, [n.instanceId]));
        }
    }
}

// behavioural / heuristic checks

function checkRates(nodeInstances, context, issues) {
    const transport = context?.transport;
    if (!transport) return;
    for (const n of nodeInstances) {
        for (const key of RATE_PARAMS) {
            const value = n.params?.[key];
            const problem = rateProblem(value, transport);
            if (problem) {
                issues.push(issue('warning', 'behavioural', `"${nodeLabel(n)}" ${key} ${value} ${problem} at the current transport.`, [n.instanceId]));
            }
        }
    }
}

function checkComplexity(nodeInstances, wires, issues) {
    const automationPoints = nodeInstances.reduce(
        (sum, n) => sum + Object.values(n.automation ?? {}).reduce((s, lane) => s + (lane?.length ?? 0), 0), 0
    );
    if (nodeInstances.length > COMPLEXITY_WARN.nodeCount) {
        issues.push(issue('warning', 'complexity', `Graph has ${nodeInstances.length} nodes, which is unusually large.`, []));
    }
    if (wires.length > COMPLEXITY_WARN.wireCount) {
        issues.push(issue('warning', 'complexity', `Graph has ${wires.length} wires, which is unusually large.`, []));
    }
    if (automationPoints > COMPLEXITY_WARN.automationPoints) {
        issues.push(issue('warning', 'complexity', `Graph has ${automationPoints} automation breakpoints, which is unusually large.`, []));
    }
}

function checkConstantOutput(nodeInstances, wires, context, resolveField, issues) {
    let compiled;
    try {
        compiled = compileGraph(nodeInstances, wires, context, resolveField);
    } catch {
        return;
    }

    for (const [target, field] of Object.entries(compiled.outputs)) {
        if (!field) continue;
        const samples = [];
        for (const t of [0, 24, 48, 96, 192]) {
            try {
                const rgb = field.kind === 'stateful' ? field.sample(4, 4) : field.sample(4, 4, t);
                samples.push(rgb ? rgb.join(',') : 'null');
            } catch {
                return;
            }
        }
        if (samples.every(s => s === samples[0])) {
            issues.push(issue('warning', 'behavioural', `Output "${target}" looks constant/unlit across sampled ticks. Likely a dead or unlit effect.`, []));
        }
    }
}

function tryCompile(nodeInstances, wires, context, resolveField, issues) {
    try {
        compileGraph(nodeInstances, wires, context, resolveField);
        return true;
    } catch (err) {
        issues.push(issue('error', 'structural', `Graph failed to compile: ${err?.message ?? err}.`, []));
        return false;
    }
}

/**
    runs the full deterministic validation suite. context may carry palette, devices,
    and transport; devices and transport enable their checks when present.
    resolveField is optional; without it, the compile and behavioural checks are skipped

@returns {{valid:boolean, issues:Array}}
*/
export function validateGraph(nodeInstances, wires, context = {}, resolveField = null, options = {}) {
    const issues = [];
    const refs = options.refs ?? buildRefTable({ nodeInstances, wires });

    checkNodeReferences(nodeInstances, issues);
    checkWireReferences(nodeInstances, wires, issues);
    checkParams(nodeInstances, context, issues);
    checkOutputs(nodeInstances, wires, issues, options.nested);
    checkCollisions(nodeInstances, context, issues);
    checkOrphans(nodeInstances, wires, issues);
    checkRates(nodeInstances, context, issues);
    checkComplexity(nodeInstances, wires, issues);

    if (resolveField) {
        const compiled = tryCompile(nodeInstances, wires, context, resolveField, issues);
        if (compiled) checkConstantOutput(nodeInstances, wires, context, resolveField, issues);
    }

    // composite contents are validated as their own level; problems are labelled with the composite's ref
    for (const n of nodeInstances ?? []) {
        if (!n.subgraph) continue;
        const label = refs.nodeById.get(n.instanceId)?.ref ?? 'composite';
        const inner = validateGraph(n.subgraph.nodeInstances, n.subgraph.wires, context, resolveField, { nested: true, refs });
        for (const issue of inner.issues) {
            issues.push({ ...issue, message: `[inside ${label}] ${issue.message}` });
        }
    }

    const valid = !issues.some(i => i.severity === 'error');
    return { valid, issues };
}
