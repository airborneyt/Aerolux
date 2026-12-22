// src/lib/aerolux/airbot/toolRegistry.js
// toolPolicy reads effortLevels from here; no second table to drift

import { ACTION_TYPES, EFFORT_LEVELS } from './graphActionPipeline.js';
import * as readOnly from './tools/readOnlyTools.js';
import * as authoring from './tools/graphAuthoringTools.js';
import * as crossEditor from './tools/crossEditorTools.js';
import * as assistant from './tools/assistantTools.js';

const { ADVISE, IDEATE, FIX, AUTONOMOUS } = EFFORT_LEVELS;
const ALL_LEVELS = [ADVISE, IDEATE, FIX, AUTONOMOUS];
const IDEATE_UP = [IDEATE, FIX, AUTONOMOUS];
const FIX_UP = [FIX, AUTONOMOUS];

export const TOOL_DEFS = Object.freeze([
    { name: 'get_current_graph', kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: [], handler: readOnly.getCurrentGraph },
    { name: 'get_selection',     kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: [], handler: readOnly.getSelection },
    { name: 'get_palette',       kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: [], handler: readOnly.getPalette },
    { name: 'get_transport',     kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: [], handler: readOnly.getTransport },
    { name: 'list_nodes',        kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: [], handler: readOnly.listNodes },
    { name: 'get_node_schema',   kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: ['nodeId'], handler: readOnly.getNodeSchema },
    { name: 'run_validator',     kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: [], handler: readOnly.runValidator },
    { name: 'search_documentation', kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: ['query'], handler: assistant.searchDocumentation },
    { name: 'get_app_context',   kind: 'read', effortLevels: ALL_LEVELS, requiredArgs: [], handler: assistant.getAppContext },
    { name: 'propose_action',    kind: 'propose', effortLevels: ALL_LEVELS, requiredArgs: ['type'], handler: assistant.proposeAction },

    { name: 'add_node',        kind: 'mutate', actionType: ACTION_TYPES.ADD_NODE,       effortLevels: IDEATE_UP, requiredArgs: ['nodeId'], handler: authoring.addNode },
    { name: 'set_param',       kind: 'mutate', actionType: ACTION_TYPES.SET_PARAM,      effortLevels: IDEATE_UP, requiredArgs: ['instanceRef', 'key', 'value'], handler: authoring.setParam },
    { name: 'add_wire',        kind: 'mutate', actionType: ACTION_TYPES.ADD_WIRE,       effortLevels: IDEATE_UP, requiredArgs: ['fromRef', 'fromPort', 'toRef', 'toPort'], handler: authoring.addWire },
    { name: 'set_time_range',  kind: 'mutate', actionType: ACTION_TYPES.SET_TIME_RANGE, effortLevels: IDEATE_UP, requiredArgs: ['instanceRef'], handler: authoring.setTimeRange },
    { name: 'add_auto_point',  kind: 'mutate', actionType: ACTION_TYPES.ADD_AUTO_POINT, effortLevels: IDEATE_UP, requiredArgs: ['instanceRef', 'property', 'tick', 'value'], handler: authoring.addAutoPoint },
    { name: 'remove_wire',     kind: 'mutate', actionType: ACTION_TYPES.REMOVE_WIRE,    effortLevels: FIX_UP, requiredArgs: ['wireRef'], handler: authoring.removeWire },
    { name: 'remove_node',     kind: 'mutate', actionType: ACTION_TYPES.REMOVE_NODE,    effortLevels: FIX_UP, requiredArgs: ['instanceRef'], handler: authoring.removeNode },

    { name: 'create_gradient', kind: 'cross', crossEditor: true, effortLevels: [AUTONOMOUS], requiredArgs: ['stops', 'algorithm', 'easing'], handler: crossEditor.createGradient },
    { name: 'register_gradient_for_kinetic', kind: 'cross', crossEditor: true, effortLevels: [AUTONOMOUS], requiredArgs: ['gradientId'], handler: crossEditor.registerGradientForKinetic },
    { name: 'switch_to_velocity', kind: 'cross', crossEditor: true, effortLevels: [AUTONOMOUS], requiredArgs: [], handler: crossEditor.switchToVelocity },
    { name: 'switch_to_kinetic', kind: 'cross', crossEditor: true, effortLevels: [AUTONOMOUS], requiredArgs: [], handler: crossEditor.switchToKinetic },
]);

export function getToolDef(name) {
    return TOOL_DEFS.find(t => t.name === name) ?? null;
}

export function isToolAvailable(name, effortLevel) {
    const def = getToolDef(name);
    return !!def && def.effortLevels.includes(effortLevel);
}
