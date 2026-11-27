// src/lib/aerolux/airbot/graphActionPipeline.js
// single pipeline every graph mutation action passes through

import { NODE_DEFS } from '../kinetic/nodeRegistry.js';
import { validateGraph } from './graphValidator.js';

let __idCounter = 0;
function makeId(prefix) {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
    return `${prefix}_${++__idCounter}_${Date.now()}`;
}

export const ACTION_TYPES = Object.freeze({
    ADD_NODE: 'addNode',
    REMOVE_NODE: 'removeNode',
    SET_PARAM: 'setParam',
    ADD_WIRE: 'addWire',
    REMOVE_WIRE: 'removeWire',
    SET_TIME_RANGE: 'setTimeRange',
    ADD_AUTO_POINT: 'addAutoPoint',
});

export const EFFORT_LEVELS = Object.freeze({
    ADVISE: 'advise',
    IDEATE: 'ideate',
    FIX: 'fix',
    AUTONOMOUS: 'autonomous',
});

const POLICY = {
    [EFFORT_LEVELS.ADVISE]: new Set([]),
    [EFFORT_LEVELS.IDEATE]: new Set([
        ACTION_TYPES.ADD_NODE, ACTION_TYPES.SET_PARAM, ACTION_TYPES.ADD_WIRE,
        ACTION_TYPES.SET_TIME_RANGE, ACTION_TYPES.ADD_AUTO_POINT,
    ]),
    [EFFORT_LEVELS.FIX]: new Set(Object.values(ACTION_TYPES)),
    [EFFORT_LEVELS.AUTONOMOUS]: new Set(Object.values(ACTION_TYPES)),
};

export function isActionAllowed(effortLevel, actionType) {
    return POLICY[effortLevel]?.has(actionType) ?? false;
}

// schema validation
const REQUIRED_FIELDS = {
    [ACTION_TYPES.ADD_NODE]: ['nodeId'],
    [ACTION_TYPES.REMOVE_NODE]: ['instanceId'],
    [ACTION_TYPES.SET_PARAM]: ['instanceId', 'key'],
    [ACTION_TYPES.ADD_WIRE]: ['fromId', 'fromPort', 'toId', 'toPort'],
    [ACTION_TYPES.REMOVE_WIRE]: ['wireId'],
    [ACTION_TYPES.SET_TIME_RANGE]: ['instanceId'],
    [ACTION_TYPES.ADD_AUTO_POINT]: ['instanceId', 'key', 'tick', 'value'],
};

function validateSchema(action) {
    if (!action || typeof action !== 'object') return 'Action must be an object.';
    if (!Object.values(ACTION_TYPES).includes(action.type)) return `Unknown action type "${action?.type}".`;
    for (const field of REQUIRED_FIELDS[action.type] ?? []) {
        if (action[field] === undefined) return `Action "${action.type}" is missing required field "${field}".`;
    }
    return null;
}

// parameter normalisation
export function normaliseParamValue(descriptor, rawValue) {
    if (descriptor == null) return rawValue;
    switch (descriptor.type) {
        case 'knob':
        case 'float':
        case 'int': {
            let v = typeof rawValue === 'number' ? rawValue : parseFloat(rawValue);
            if (!Number.isFinite(v)) v = descriptor.default;
            if (descriptor.type === 'int') v = Math.round(v);
            // wrap knobs (e.g. rotation) store values past min/max by design
            if (!descriptor.wrap && descriptor.min != null) v = Math.max(descriptor.min, v);
            if (!descriptor.wrap && descriptor.max != null) v = Math.min(descriptor.max, v);
            return v;
        }
        case 'toggle':
            return typeof rawValue === 'boolean' ? rawValue : !!rawValue;
        case 'select':
            return (descriptor.options ?? []).some(o => o.value === rawValue) ? rawValue : descriptor.default;
        default:
            return rawValue;
    }
}

function normaliseParamsForNode(def, params) {
    const out = {};
    for (const [key, value] of Object.entries(params ?? {})) out[key] = normaliseParamValue(def?.params?.[key], value);
    return out;
}

function defaultParamsFor(def) {
    const params = {};
    for (const [key, p] of Object.entries(def?.params ?? {})) params[key] = p.default;
    return params;
}

// reference + wire validation
function findInstance(graph, instanceId) {
    return graph.nodeInstances.find(n => n.instanceId === instanceId) ?? null;
}

function portShapeFor(graph, instanceId) {
    const inst = findInstance(graph, instanceId);
    if (!inst) return null;
    const def = NODE_DEFS[inst.nodeId];
    return {
        hasInput: inst.hasInput ?? def?.hasInput ?? false,
        isMultiInput: inst.isMultiInput ?? def?.isMultiInput ?? false,
    };
}

// hard errors present in `after` that were absent from `before`. an action may leave
// pre-existing problems alone (e.g. an unwired Output while a multi-step build is in progress)
// but must not add new ones. final commits still validate the whole graph
function newHardErrors(before, after, context, resolveField) {
    const baseline = new Set(
        validateGraph(before.nodeInstances, before.wires, context, resolveField).issues
            .filter(i => i.severity === 'error').map(i => i.message)
    );
    return validateGraph(after.nodeInstances, after.wires, context, resolveField).issues
        .filter(i => i.severity === 'error' && !baseline.has(i.message));
}

/**
    runs a single action through the full pipeline against a shadow graph.
    never mutates the input graph; returns a new one on success.

@param {{nodeInstances:Array, wires:Array}} graph
@param {Object} action  one of ACTION_TYPES with its payload
@param {{effortLevel?:string, context?:Object, resolveField?:Function, skipValidation?:boolean}} [opts]
@returns {{ok:true, graph:Object, createdId?:string} | {ok:false, reason:string, issues?:Array}}
*/
export function applyGraphAction(graph, action, opts = {}) {
    const { effortLevel = EFFORT_LEVELS.FIX, context = {}, resolveField = null, skipValidation = false } = opts;

    const schemaError = validateSchema(action);
    if (schemaError) return { ok: false, reason: schemaError };

    if (!isActionAllowed(effortLevel, action.type)) {
        return { ok: false, reason: `"${action.type}" is not permitted at effort level "${effortLevel}".` };
    }

    const nodeInstances = graph.nodeInstances.map(n => ({ ...n, params: { ...n.params }, position: { ...n.position } }));
    const wires = graph.wires.map(w => ({ ...w }));
    let createdId;

    switch (action.type) {
        case ACTION_TYPES.ADD_NODE: {
            const def = NODE_DEFS[action.nodeId];
            if (!def) return { ok: false, reason: `Unknown node type "${action.nodeId}".` };
            if (def.internal) return { ok: false, reason: `"${action.nodeId}" is internal and cannot be added directly.` };

            const params = { ...defaultParamsFor(def), ...normaliseParamsForNode(def, action.params ?? {}) };
            createdId = makeId('node');
            nodeInstances.push({
                instanceId: createdId, nodeId: action.nodeId, enabled: true, params,
                position: action.position ?? { x: 80 + nodeInstances.length * 220, y: 80 },
                timeRange: null, automation: {}, label: null, subgraph: null, baked: false, bakedCache: null,
            });
            break;
        }

        case ACTION_TYPES.REMOVE_NODE: {
            if (!findInstance({ nodeInstances }, action.instanceId)) return { ok: false, reason: `No node with id "${action.instanceId}".` };
            const idx = nodeInstances.findIndex(n => n.instanceId === action.instanceId);
            nodeInstances.splice(idx, 1);
            for (let i = wires.length - 1; i >= 0; i--) {
                if (wires[i].fromId === action.instanceId || wires[i].toId === action.instanceId) wires.splice(i, 1);
            }
            break;
        }

        case ACTION_TYPES.SET_PARAM: {
            const inst = findInstance({ nodeInstances }, action.instanceId);
            if (!inst) return { ok: false, reason: `No node with id "${action.instanceId}".` };
            const descriptor = NODE_DEFS[inst.nodeId]?.params?.[action.key];
            if (!descriptor) {
                const valid = Object.keys(NODE_DEFS[inst.nodeId]?.params ?? {});
                return { ok: false, reason: `"${inst.nodeId}" has no param "${action.key}". Valid params: ${valid.join(', ') || 'none'}.` };
            }
            inst.params[action.key] = normaliseParamValue(descriptor, action.value);
            break;
        }

        case ACTION_TYPES.ADD_WIRE: {
            const fromInst = findInstance({ nodeInstances }, action.fromId);
            const toInst = findInstance({ nodeInstances }, action.toId);
            if (!fromInst) return { ok: false, reason: `No node with id "${action.fromId}".` };
            if (!toInst) return { ok: false, reason: `No node with id "${action.toId}".` };
            if (action.fromPort !== 'output') return { ok: false, reason: `Invalid source port "${action.fromPort}".` };

            const toShape = portShapeFor({ nodeInstances }, action.toId);
            if (action.toPort === 'inputB' && !toShape.isMultiInput) return { ok: false, reason: `"${toInst.label ?? toInst.nodeId}" has no second input port.` };
            if (action.toPort !== 'inputB' && !toShape.hasInput) return { ok: false, reason: `"${toInst.label ?? toInst.nodeId}" is a source node and has no input port. Wire its output into a node that takes input, not the other way round.` };

            // a destination port accepts only one incoming wire
            for (let i = wires.length - 1; i >= 0; i--) {
                if (wires[i].toId === action.toId && wires[i].toPort === action.toPort) wires.splice(i, 1);
            }
            createdId = makeId('wire');
            wires.push({ id: createdId, fromId: action.fromId, fromPort: action.fromPort, toId: action.toId, toPort: action.toPort });
            break;
        }

        case ACTION_TYPES.REMOVE_WIRE: {
            const idx = wires.findIndex(w => w.id === action.wireId);
            if (idx === -1) return { ok: false, reason: `No wire with id "${action.wireId}".` };
            wires.splice(idx, 1);
            break;
        }

        case ACTION_TYPES.SET_TIME_RANGE: {
            const inst = findInstance({ nodeInstances }, action.instanceId);
            if (!inst) return { ok: false, reason: `No node with id "${action.instanceId}".` };
            inst.timeRange = (action.start == null && action.end == null) ? null : { start: action.start ?? null, end: action.end ?? null };
            break;
        }

        case ACTION_TYPES.ADD_AUTO_POINT: {
            const inst = findInstance({ nodeInstances }, action.instanceId);
            if (!inst) return { ok: false, reason: `No node with id "${action.instanceId}".` };
            const descriptor = NODE_DEFS[inst.nodeId]?.params?.[action.key];
            if (!descriptor?.animatable) return { ok: false, reason: `"${action.key}" is not animatable on "${inst.nodeId}".` };
            const value = normaliseParamValue(descriptor, action.value);
            const lane = (inst.automation[action.key] ?? []).filter(p => p.tick !== action.tick);
            lane.push({ tick: action.tick, value, interp: action.interp ?? 'linear' });
            lane.sort((a, b) => a.tick - b.tick);
            inst.automation = { ...inst.automation, [action.key]: lane };
            break;
        }

        default:
            return { ok: false, reason: `Unhandled action type "${action.type}".` };
    }

    const candidate = { nodeInstances, wires };

    // dry compile + deterministic validation: reject only errors this action introduces
    if (!skipValidation && resolveField) {
        const introduced = newHardErrors(graph, candidate, context, resolveField);
        if (introduced.length) return { ok: false, reason: 'Action would produce an invalid graph.', issues: introduced };
    }

    // shadow graph apply
    return { ok: true, graph: candidate, createdId };
}

/**
    applies a batch of actions in order, stopping at the first rejection.
    validation only runs once after the whole batch by default; pass
    `validateEach: true` for stricter per-step checking

@param {{nodeInstances:Array, wires:Array}} graph
@param {Array<Object>} actions
@param {Object} [opts]  same as applyGraphAction, plus `validateEach`
@returns {{ok:true, graph:Object, createdIds:string[]} | {ok:false, reason:string, issues?:Array, failedAtIndex:number}}
*/
export function applyGraphActionBatch(graph, actions, opts = {}) {
    const { validateEach = false, ...rest } = opts;
    let current = graph;
    const createdIds = [];

    for (let i = 0; i < actions.length; i++) {
        const result = applyGraphAction(current, actions[i], { ...rest, skipValidation: !validateEach });
        if (!result.ok) return { ...result, failedAtIndex: i };
        current = result.graph;
        if (result.createdId) createdIds.push(result.createdId);
    }

    if (!validateEach && rest.resolveField) {
        const introduced = newHardErrors(graph, current, rest.context ?? {}, rest.resolveField);
        if (introduced.length) return { ok: false, reason: 'Resulting graph is invalid.', issues: introduced, failedAtIndex: actions.length };
    }

    return { ok: true, graph: current, createdIds };
}
