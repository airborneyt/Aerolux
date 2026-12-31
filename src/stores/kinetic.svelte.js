// src/stores/kinetic.svelte.js
// ============================================================================
// KINETIC ENGINE: STORE
// timeRange/automation, nested graph navigation for composite clips, 
// grouping and bake caching, node/composite duplication, ungrouping, 
// and transport looping.
// ============================================================================

import { resolveField } from '../lib/aerolux/kinetic/nodeRegistry.js';
import { suggestNodePosition } from '../lib/aerolux/kinetic/graphNavigation.js';
import { bakeComposite as precomputeBakeCache } from '../lib/aerolux/kinetic/bake.js';
import { createUndoEngine } from '../lib/aerolux/kinetic/kinetic-state.js';
import { ticksPerSecondForTransport } from '../lib/aerolux/kinetic/simClock.js';
import { emitter } from '../lib/aerolux/aerolux-init.svelte.js';
import { editor } from './velocity.svelte.js';
import { settings } from './settings.svelte.js';
import { validatePattern } from '../lib/aerolux/kinetic/nodes/generators/notePattern.js';
import { showToast } from '../lib/aerolux/toast.js';
import { midiToPattern } from '../lib/aerolux/kinetic/noteImport.js';
import { t } from './locale.svelte.js';
import { trackImpressionsEvent, impressionsDeviceConnected, impressionsDeviceDisconnected } from '../lib/aerolux/impressions/index.js';

// id helpers

let __idCounter = 0;
function makeId(prefix) {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return `${prefix}_${crypto.randomUUID()}`;
    }
    return `${prefix}_${++__idCounter}`;
}

let __noCounter = 1;

// replaces an array's contents in place, so callers holding a reference to it (e.g. from currentWires()) see the change
function replaceContents(arr, newContents) {
    arr.length = 0;
    arr.push(...newContents);
}

// device factory

function createDevice(overrides = {}) {
    return {
        id:          makeId('device'),
        instanceNo: overrides.instanceNo ?? 'LP ' + __noCounter,
        midiIn:      null,
        midiOut:     null,
        position:    { x: 0, y: 0 },
        rotation:    0,
        layer:       overrides.layer ?? 0,
        isPrimary:   false,
        enabled:     true,
        muted:       false,
        brightness:  1.0,
        logoOrMode:  'logo',
        hardwareModel:    'auto',         // 'auto' | 'pro_mk1' | 'pro_mk3' | ...
        hardwareFirmware: 'auto',         // 'auto' | 'stock' | 'performance_cfw' | 'corefw'
        inputPort:    null,
        outputPort:   null,               // string | null (a real output port name)
        outputIndex:  null,                // stable u8 index assigned by kinetic_live_connect; null = not connected
        displayMode:  'palette',          // 'palette' (snap to editor.palette, quantized in Rust) | 'sysex' (full 262k-colour RGB)
        ...overrides,
    };
}

// store

export const kinetic = $state({
    rootInstances: [],   // NodeInstance[]
    rootWires:     [],   // Wire[]
    rootGroups:    [],   // visual group boxes: { id, label, nodeIds[] }
    graphPath: [],
    selectedInstanceId: null,
    selectedWireId:     null,
    graphVersion: 0,
    devices: [createDevice({ isPrimary: true })],
    transport: {
        playing:       false,
        playheadTick:  0,
        bpm:           120,
        timeDiv:       96,
        totalDuration: 768,
        loop:          false,
    },
});

// VelocityPage.svelte calls registerGradient('current', gr) everytime its gradResult() changes
export const availableGradients = $state({ map: new Map() });

export function registerGradient(id, gradResult) {
    if (!id || !Array.isArray(gradResult)) return;
    availableGradients.map.set(id, gradResult);
}

// removes a registered gradient (e.g. a preset that's since been deleted)
export function unregisterGradient(id) {
    availableGradients.map.delete(id);
}

// graph resolution

function resolveGraphAtPath(path) {
    let instances = kinetic.rootInstances;
    let wires     = kinetic.rootWires;
    let groups    = kinetic.rootGroups;

    for (const instanceId of path) {
        const composite = instances.find(n => n.instanceId === instanceId);
        if (!composite || composite.nodeId !== 'composite' || !composite.subgraph) {
            return { nodeInstances: kinetic.rootInstances, wires: kinetic.rootWires, groups: kinetic.rootGroups, valid: false };
        }
        instances = composite.subgraph.nodeInstances;
        wires     = composite.subgraph.wires;
        groups    = composite.subgraph.groups ?? [];
    }

    return { nodeInstances: instances, wires, groups, valid: true };
}

const currentGraphRef = $derived.by(() => resolveGraphAtPath(kinetic.graphPath));

export function currentInstances() { return currentGraphRef.nodeInstances; }
export function currentWires()     { return currentGraphRef.wires; }
export function currentGroups()    { return currentGraphRef.groups; }
export function isGraphPathValid() { return currentGraphRef.valid; }

// undo scope: root graph + devices[]; bake caches stripped from snapshots

function cloneGroups(groups) {
    return (groups ?? []).map(g => ({ ...g, nodeIds: [...(g.nodeIds ?? [])] }));
}

function stripBakes(instances) {
    return instances.map(n => ({
        ...n,
        params: { ...n.params },
        position: { ...n.position },
        automation: Object.fromEntries(
            Object.entries(n.automation ?? {}).map(([k, lane]) => [k, lane.map(p => ({ ...p }))])
        ),
        timeRange: n.timeRange ? { ...n.timeRange } : null,
        baked: false,
        bakedCache: null,
        subgraph: n.subgraph
            ? {
                nodeInstances: stripBakes(n.subgraph.nodeInstances),
                wires: n.subgraph.wires.map(w => ({ ...w })),
                groups: cloneGroups(n.subgraph.groups),
            }
            : null,
    }));
}

function snapKineticState() {
    return {
        rootInstances: stripBakes(kinetic.rootInstances),
        rootWires: kinetic.rootWires.map(w => ({ ...w })),
        rootGroups: cloneGroups(kinetic.rootGroups),
        devices: kinetic.devices.map(d => ({ ...d, position: { ...d.position } })),
    };
}

function applyKineticState(snap) {
    kinetic.graphVersion++;
    kinetic.rootInstances = stripBakes(snap.rootInstances);
    kinetic.rootWires = snap.rootWires.map(w => ({ ...w }));
    kinetic.rootGroups = cloneGroups(snap.rootGroups);
    kinetic.devices = snap.devices.map((d, index) => ({ ...d, layer: Number.isFinite(d.layer) ? d.layer : index, position: { ...d.position } }));

    if (!kinetic.devices.some(d => d.isPrimary) && kinetic.devices.length) {
        kinetic.devices[0].isPrimary = true;
    }
    if (!resolveGraphAtPath(kinetic.graphPath).valid) {
        kinetic.graphPath = [];
    }
    kinetic.selectedInstanceId = null;
    kinetic.selectedWireId = null;
    markKineticDirty();
}

const UNDO_TOAST_KEYS = {
    'Nothing to undo': 'toasts.kinetic.nothingToUndo',
    'Undone': 'toasts.kinetic.undone',
    'Nothing to redo': 'toasts.kinetic.nothingToRedo',
    'Redone': 'toasts.kinetic.redone',
};
const kineticUndoEngine = createUndoEngine({
    getSnapshot: snapKineticState,
    applySnapshot: applyKineticState,
    onToast: (msg, kind, ms) => showToast(UNDO_TOAST_KEYS[msg] ? t(UNDO_TOAST_KEYS[msg]) : msg, kind, ms),
    onHistoryChange: () => {},
    onStackChange: () => {}
});

export const kineticUndoState = $state({ canUndo: false, canRedo: false });

function syncKineticUndoState() {
    kineticUndoState.canUndo = kineticUndoEngine.canUndo();
    kineticUndoState.canRedo = kineticUndoEngine.canRedo();
}

let batching = false;

export function pushKineticUndo() {
    markKineticDirty();
    if (batching) return;
    kineticUndoEngine.pushUndo();
    syncKineticUndoState();
}

/* collapse all pushKineticUndo() calls inside fn into one undo step */
export function runKineticBatch(fn) {
    if (batching) { fn(); return; }
    pushKineticUndo();
    batching = true;
    try {
        fn();
    } finally {
        batching = false;
    }
}

export function undoKinetic() {
    const did = kineticUndoEngine.undo();
    if (did) syncKineticUndoState();
    return did;
}

export function redoKinetic() {
    const did = kineticUndoEngine.redo();
    if (did) syncKineticUndoState();
    return did;
}

// dirty tracking + project persistence entry points

function markKineticDirty() {
    emitter.emit('kinetic:change');
}

export function resetKineticState() {
    kinetic.graphVersion++;
    kinetic.rootInstances = settings.editor?.kineticDefaultOutput === false
        ? []
        : [{
            instanceId: makeId('node'), nodeId: 'output', enabled: true,
            params: { target: 'canvas' }, position: { x: 420, y: 160 },
            timeRange: null, automation: {}, label: null,
            subgraph: null, baked: false, bakedCache: null,
        }];
    kinetic.rootWires = [];
    kinetic.rootGroups = [];
    kinetic.devices = [createDevice({ isPrimary: true })];
    kinetic.graphPath = [];
    kinetic.selectedInstanceId = null;
    kinetic.selectedWireId = null;
    kinetic.transport.playing = false;
    kinetic.transport.playheadTick = 0;
    kinetic.transport.bpm = 120;
    kinetic.transport.timeDiv = 96;
    kinetic.transport.totalDuration = 768;
    kinetic.transport.loop = false;
    kineticUndoEngine.clear();
    markKineticDirty();
    syncKineticUndoState();
}

export function applyKineticProjectState(loaded) {
    kinetic.graphVersion++;
    kinetic.rootInstances = loaded.rootInstances;
    kinetic.rootWires = loaded.rootWires;
    kinetic.rootGroups = cloneGroups(loaded.rootGroups);
    kinetic.devices = (loaded.devices && loaded.devices.length)
        ? loaded.devices.map((device, index) => ({ ...device, layer: Number.isFinite(device.layer) ? device.layer : index }))
        : [createDevice({ isPrimary: true })];
    if (!kinetic.devices.some(d => d.isPrimary)) kinetic.devices[0].isPrimary = true;

    for (const d of kinetic.devices) {
        if (typeof d.seq === 'number' && d.seq > __deviceSeqCounter) __deviceSeqCounter = d.seq;
    }

    kinetic.graphPath = [];
    kinetic.selectedInstanceId = null;
    kinetic.selectedWireId = null;
    kinetic.transport.playing = false;
    kinetic.transport.playheadTick = 0;
    kinetic.transport.bpm = loaded.transport.bpm;
    kinetic.transport.timeDiv = loaded.transport.timeDiv;
    kinetic.transport.totalDuration = loaded.transport.totalDuration;
    kinetic.transport.loop = loaded.transport.loop;

    kineticUndoEngine.clear();
    syncKineticUndoState();
}

// bake cache invalidation - the cache invalidates whenever that composite's internal subgraph is edited while open (destructive-in-effect at the composite boundary
function invalidateBakesAlongPath() {
    kinetic.graphVersion++;
    let instances = kinetic.rootInstances;
    for (const instanceId of kinetic.graphPath) {
        const composite = instances.find(n => n.instanceId === instanceId);
        if (!composite) break;
        if (composite.baked) {
            composite.baked = false;
            composite.bakedCache = null;
        }
        instances = composite.subgraph?.nodeInstances ?? [];
    }
}

// navigation

export function openComposite(instanceId) {
    const composite = currentInstances().find(n => n.instanceId === instanceId);
    if (!composite || composite.nodeId !== 'composite') return false;
    kinetic.graphPath = [...kinetic.graphPath, instanceId];
    kinetic.selectedInstanceId = null;
    kinetic.selectedWireId = null;
    return true;
}

export function closeComposite() {
    if (!kinetic.graphPath.length) return;
    kinetic.graphPath = kinetic.graphPath.slice(0, -1);
    kinetic.selectedInstanceId = null;
    kinetic.selectedWireId = null;
}

export function goToBreadcrumb(depth) {
    kinetic.graphPath = kinetic.graphPath.slice(0, Math.max(0, depth));
    kinetic.selectedInstanceId = null;
    kinetic.selectedWireId = null;
}

export function breadcrumbLabels() {
    const labels = [t('kinetic.breadcrumb.root')];
    let instances = kinetic.rootInstances;
    for (const instanceId of kinetic.graphPath) {
        const composite = instances.find(n => n.instanceId === instanceId);
        if (!composite) { labels.push(t('kinetic.breadcrumb.missing')); break; }
        labels.push(composite.label ?? t('kinetic.node.composite.label'));
        instances = composite.subgraph?.nodeInstances ?? [];
    }
    return labels;
}

// node instance mutators

export function addNode(nodeId, params = {}, position) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const instances = currentInstances();
    const selectedIds = kinetic.selectedInstanceId ? [kinetic.selectedInstanceId] : [];
    const pos = position ?? suggestNodePosition(instances, selectedIds);
    const instance = {
        instanceId: makeId('node'),
        nodeId,
        enabled:    true,
        params:     { ...params },
        position:   { ...pos },
        timeRange:  null,
        automation: {},
        label:      null,
        subgraph:   nodeId === 'composite' ? { nodeInstances: [], wires: [], groups: [] } : null,
        baked:      false,
        bakedCache: null,
    };
    instances.push(instance);
    trackImpressionsEvent('node.add', { node: nodeId });
    kinetic.selectedInstanceId = instance.instanceId;
    return instances.find(n => n.instanceId === instance.instanceId);
}

function pruneGroupsToIds(groups, allowedIds) {
    const next = (groups ?? [])
        .map(g => ({ ...g, nodeIds: (g.nodeIds ?? []).filter(id => allowedIds.has(id)) }))
        .filter(g => g.nodeIds.length);
    replaceContents(groups, next);
}

export function removeNode(instanceId) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const instances = currentInstances();
    const idx = instances.findIndex(n => n.instanceId === instanceId);
    if (idx !== -1) {
        const [removed] = instances.splice(idx, 1);
        trackImpressionsEvent('node.remove', { node: removed.nodeId });
    }

    const wires = currentWires();
    replaceContents(wires, wires.filter(w => w.fromId !== instanceId && w.toId !== instanceId));

    const remainingIds = new Set(instances.map(n => n.instanceId));
    pruneGroupsToIds(currentGroups(), remainingIds);

    if (kinetic.selectedInstanceId === instanceId) kinetic.selectedInstanceId = null;

    const pathIdx = kinetic.graphPath.indexOf(instanceId);
    if (pathIdx !== -1) kinetic.graphPath = kinetic.graphPath.slice(0, pathIdx);
}

export function replaceRootGraph(nodeInstances, wires) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    kinetic.rootInstances = nodeInstances.map(n => ({ ...n, params: { ...n.params }, position: { ...n.position } }));
    kinetic.rootWires = wires.map(w => ({ ...w }));
    pruneGroupsToIds(kinetic.rootGroups, new Set(kinetic.rootInstances.map(n => n.instanceId)));
    kinetic.selectedInstanceId = null;
    kinetic.selectedWireId = null;
}

export function replaceCurrentLevel(nodeInstances, wires) {
    if (!isGraphPathValid()) throw new Error(t('errors.compositeNoLongerExists'));
    pushKineticUndo();
    invalidateBakesAlongPath();
    replaceContents(currentInstances(), nodeInstances.map(n => ({ ...n, params: { ...n.params }, position: { ...n.position } })));
    replaceContents(currentWires(), wires.map(w => ({ ...w })));
    pruneGroupsToIds(currentGroups(), new Set(nodeInstances.map(n => n.instanceId)));
    kinetic.selectedInstanceId = null;
    kinetic.selectedWireId = null;
}

export function moveNode(instanceId, x, y) {
    const node = currentInstances().find(n => n.instanceId === instanceId);
    if (node) { node.position = { x, y }; markKineticDirty(); }
}

export function setParam(instanceId, paramKey, value) {
    invalidateBakesAlongPath();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    if (node) { node.params[paramKey] = value; markKineticDirty(); }
}

export function toggleNode(instanceId) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    if (node) node.enabled = !node.enabled;
}

export function renameNode(instanceId, label) {
    pushKineticUndo();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    if (node) node.label = label || null;
}

export function selectNode(instanceId) {
    kinetic.selectedInstanceId = instanceId;
    kinetic.selectedWireId = null;
}

// duplication - deep-clones a node instance; and for a composite, its entire nested subgraph

function cloneSubgraphWithFreshIds(subgraph) {
    if (!subgraph) return null;
    const idMap = new Map();
    const nodeInstances = subgraph.nodeInstances.map(n => {
        const newId = makeId('node');
        idMap.set(n.instanceId, newId);
        return { ...n, instanceId: newId };
    });
    // recurse into any nested composites, now that every id at this level is known (nested subgraphs reference only their own children, never sibling ids at this level, so order doesn't matter here)
    for (let i = 0; i < nodeInstances.length; i++) {
        if (nodeInstances[i].subgraph) {
            nodeInstances[i] = { ...nodeInstances[i], subgraph: cloneSubgraphWithFreshIds(nodeInstances[i].subgraph) };
        }
    }
    const wires = subgraph.wires.map(w => ({
        ...w,
        id: makeId('wire'),
        fromId: idMap.get(w.fromId) ?? w.fromId,
        toId: idMap.get(w.toId) ?? w.toId,
    }));
    const groups = (subgraph.groups ?? []).map(g => ({
        ...g,
        id: makeId('group'),
        nodeIds: (g.nodeIds ?? []).map(id => idMap.get(id)).filter(Boolean),
    })).filter(g => g.nodeIds.length);
    return { nodeInstances, wires, groups };
}

export function duplicateNode(instanceId) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const instances = currentInstances();
    const source = instances.find(n => n.instanceId === instanceId);
    if (!source) return null;

    const clone = {
        ...source,
        instanceId: makeId('node'),
        params: { ...source.params },
        position: { x: (source.position?.x ?? 0) + 32, y: (source.position?.y ?? 0) + 32 },
        automation: Object.fromEntries(
            Object.entries(source.automation ?? {}).map(([k, lane]) => [k, lane.map(p => ({ ...p }))])
        ),
        timeRange: source.timeRange ? { ...source.timeRange } : null,
        subgraph: cloneSubgraphWithFreshIds(source.subgraph),
        baked: false,
        bakedCache: null,
    };
    instances.push(clone);
    trackImpressionsEvent('node.add', { node: clone.nodeId });
    kinetic.selectedInstanceId = clone.instanceId;
    return instances.find(n => n.instanceId === clone.instanceId);
}

// paste: fresh ids via cloneSubgraphWithFreshIds; only wires internal to the selection survive
let clipboard = null; // { nodes: [...], wires: [...] } | null

export function copySelectionToClipboard(instanceIds) {
    const instances = currentInstances();
    const wires = currentWires();
    const selectedSet = new Set(instanceIds);
    const selectedInstances = instances.filter(n => selectedSet.has(n.instanceId));
    if (!selectedInstances.length) return false;

    clipboard = {
        nodes: selectedInstances.map(n => ({
            ...n,
            params: { ...n.params },
            position: { ...n.position },
            automation: Object.fromEntries(
                Object.entries(n.automation ?? {}).map(([k, lane]) => [k, lane.map(p => ({ ...p }))])
            ),
            timeRange: n.timeRange ? { ...n.timeRange } : null,
            subgraph: cloneSubgraphWithFreshIds(n.subgraph),
            baked: false,
            bakedCache: null,
        })),
        wires: wires
            .filter(w => selectedSet.has(w.fromId) && selectedSet.has(w.toId))
            .map(w => ({ ...w })),
    };
    return true;
}

export function hasClipboardContent() { return !!clipboard?.nodes?.length; }

/* paste with fresh ids at every level; offset so it never lands on source */
export function pasteClipboard(offset = { x: 32, y: 32 }) {
    if (!clipboard?.nodes?.length) return [];
    pushKineticUndo();
    invalidateBakesAlongPath();
    const instances = currentInstances();
    const wires = currentWires();

    const idMap = new Map();
    const pasted = clipboard.nodes.map(n => {
        const newId = makeId('node');
        idMap.set(n.instanceId, newId);
        return {
            ...n,
            instanceId: newId,
            params: { ...n.params },
            position: { x: (n.position?.x ?? 0) + offset.x, y: (n.position?.y ?? 0) + offset.y },
            automation: Object.fromEntries(
                Object.entries(n.automation ?? {}).map(([k, lane]) => [k, lane.map(p => ({ ...p }))])
            ),
            timeRange: n.timeRange ? { ...n.timeRange } : null,
            subgraph: cloneSubgraphWithFreshIds(n.subgraph),
            baked: false,
            bakedCache: null,
        };
    });
    instances.push(...pasted);
    for (const node of pasted) trackImpressionsEvent('node.add', { node: node.nodeId });

    const pastedWires = clipboard.wires.map(w => ({
        id: makeId('wire'),
        fromId: idMap.get(w.fromId) ?? w.fromId,
        fromPort: w.fromPort,
        toId: idMap.get(w.toId) ?? w.toId,
        toPort: w.toPort,
    }));
    wires.push(...pastedWires);

    const pastedIds = pasted.map(n => n.instanceId);
    kinetic.selectedInstanceId = pastedIds[pastedIds.length - 1] ?? null;
    return pastedIds;
}


function externalKey(id, port) { return `${id}:${port}`; }

function averagePosition(nodes) {
    if (!nodes.length) return { x: 80, y: 80 };
    const x = nodes.reduce((sum, n) => sum + (n.position?.x ?? 0), 0) / nodes.length;
    const y = nodes.reduce((sum, n) => sum + (n.position?.y ?? 0), 0) / nodes.length;
    return { x, y };
}

/* group open-level instanceIds into one composite. returns {ok,composite} | {ok:false,reason} */
export function groupSelectionIntoComposite(instanceIds, label = null) {
    const instances = currentInstances();
    const wires = currentWires();
    const selectedSet = new Set(instanceIds);

    const selectedInstances = instances.filter(n => selectedSet.has(n.instanceId));
    if (selectedInstances.length !== new Set(instanceIds).size) {
        return { ok: false, reason: t('toasts.kinetic.notInGraph') };
    }
    if (!selectedInstances.length) {
        return { ok: false, reason: t('toasts.kinetic.nothingSelected') };
    }

    const incomingExternal = wires.filter(w => selectedSet.has(w.toId) && !selectedSet.has(w.fromId));
    const outgoingExternal = wires.filter(w => selectedSet.has(w.fromId) && !selectedSet.has(w.toId));
    const internalWires    = wires.filter(w => selectedSet.has(w.fromId) && selectedSet.has(w.toId));

    const entrySources = [...new Map(
        incomingExternal.map(w => [externalKey(w.fromId, w.fromPort), w])
    ).values()];
    if (entrySources.length > 2) {
        return {
            ok: false,
            reason: t('toasts.kinetic.tooManyInputs', { count: entrySources.length }),
        };
    }

    // distinct internal sources feeding out; more than one means two independent internal signals would need to leave via a single output port, which isn't representable
    const exitSources = [...new Map(
        outgoingExternal.map(w => [externalKey(w.fromId, w.fromPort), w])
    ).values()];
    if (exitSources.length > 1) {
        return {
            ok: false,
            reason: t('toasts.kinetic.tooManyExits', { count: exitSources.length }),
        };
    }

    pushKineticUndo();
    invalidateBakesAlongPath();

    // visual group boxes at this level only reference nodes that stay here
    pruneGroupsToIds(currentGroups(), new Set(instances.filter(n => !selectedSet.has(n.instanceId)).map(n => n.instanceId)));

    // build the subgraph
    const subInstances = selectedInstances.map(n => ({ ...n, params: { ...n.params }, position: { ...n.position } }));
    const subWires = internalWires.map(w => ({ ...w }));

    const boundaryNodes = entrySources.map((src, i) => ({
        instanceId: makeId('node'),
        nodeId: i === 0 ? 'groupInput' : 'groupInputB',
        enabled: true, params: {}, position: { x: -180, y: 40 + i * 120 },
        timeRange: null, automation: {}, label: null, subgraph: null,
    }));
    subInstances.push(...boundaryNodes);

    for (const w of incomingExternal) {
        const key = externalKey(w.fromId, w.fromPort);
        const boundary = boundaryNodes[entrySources.findIndex(e => externalKey(e.fromId, e.fromPort) === key)];
        subWires.push({ id: makeId('wire'), fromId: boundary.instanceId, fromPort: 'output', toId: w.toId, toPort: w.toPort });
    }

    // internal output node (target: 'group'); the subgraph's own designated result. reuses compileGraph.js's already-generic target-keyed outputs map; nothing there needs to change
    if (exitSources.length === 1) {
        const groupOutput = {
            instanceId: makeId('node'), nodeId: 'output',
            enabled: true, params: { target: 'group' }, position: { x: 400, y: 80 },
            timeRange: null, automation: {}, label: null, subgraph: null,
        };
        subInstances.push(groupOutput);
        subWires.push({
            id: makeId('wire'),
            fromId: exitSources[0].fromId, fromPort: exitSources[0].fromPort,
            toId: groupOutput.instanceId, toPort: 'input',
        });
    }

    // build the composite instance
    const composite = {
        instanceId: makeId('node'), nodeId: 'composite',
        enabled: true, params: {}, position: averagePosition(selectedInstances),
        timeRange: null, automation: {},
        label: label || null,
        subgraph: { nodeInstances: subInstances, wires: subWires, groups: [] },
        baked: false, bakedCache: null,
        hasInput: entrySources.length >= 1,
        isMultiInput: entrySources.length >= 2,
    };

    // splice the outer graph
    replaceContents(instances, instances.filter(n => !selectedSet.has(n.instanceId)));
    replaceContents(wires, wires.filter(w => !selectedSet.has(w.fromId) && !selectedSet.has(w.toId)));
    instances.push(composite);

    entrySources.forEach((src, i) => {
        wires.push({
            id: makeId('wire'), fromId: src.fromId, fromPort: src.fromPort,
            toId: composite.instanceId, toPort: i === 0 ? 'input' : 'inputB',
        });
    });
    for (const w of outgoingExternal) {
        wires.push({ id: makeId('wire'), fromId: composite.instanceId, fromPort: 'output', toId: w.toId, toPort: w.toPort });
    }

    kinetic.selectedInstanceId = composite.instanceId;
    trackImpressionsEvent('composite.create');
    return { ok: true, composite: instances.find(n => n.instanceId === composite.instanceId) };
}


// visual group boxes (named, movable boxes that group nodes without creating a composite)

function groupsArrayForCurrentLevel() {
    if (!kinetic.graphPath.length) return kinetic.rootGroups;
    let instances = kinetic.rootInstances;
    let composite = null;
    for (const instanceId of kinetic.graphPath) {
        composite = instances.find(n => n.instanceId === instanceId);
        if (!composite || composite.nodeId !== 'composite' || !composite.subgraph) return null;
        instances = composite.subgraph.nodeInstances;
    }
    if (!Array.isArray(composite.subgraph.groups)) composite.subgraph.groups = [];
    return composite.subgraph.groups;
}

export function createNodeGroup(instanceIds, label = null) {
    const instances = currentInstances();
    const selectedIds = [...new Set(instanceIds ?? [])].filter(id => instances.some(n => n.instanceId === id));
    if (!selectedIds.length) return { ok: false, reason: t('toasts.kinetic.nothingSelected') };
    const groups = groupsArrayForCurrentLevel();
    if (!groups) return { ok: false, reason: t('toasts.kinetic.notInGraph') };
    pushKineticUndo();
    const group = {
        id: makeId('group'),
        label: String(label ?? '').trim() || t('studio.graph.defaultGroupBoxName', { count: groups.length + 1 }),
        nodeIds: selectedIds,
    };
    groups.push(group);
    markKineticDirty();
    return { ok: true, group: groups.find(g => g.id === group.id) };
}

export function renameNodeGroup(groupId, label) {
    const groups = groupsArrayForCurrentLevel();
    const group = groups?.find(g => g.id === groupId);
    if (!group) return false;
    const nextLabel = String(label ?? '').trim();
    if (!nextLabel || nextLabel === group.label) return false;
    pushKineticUndo();
    const liveGroup = groupsArrayForCurrentLevel()?.find(g => g.id === groupId);
    if (!liveGroup) return false;
    liveGroup.label = nextLabel;
    markKineticDirty();
    return true;
}

export function removeNodeGroup(groupId) {
    const groups = groupsArrayForCurrentLevel();
    if (!groups?.some(g => g.id === groupId)) return false;
    pushKineticUndo();
    const liveGroups = groupsArrayForCurrentLevel();
    replaceContents(liveGroups, liveGroups.filter(g => g.id !== groupId));
    markKineticDirty();
    return true;
}

export function ungroupComposite(instanceId) {
    const instances = currentInstances();
    const wires = currentWires();

    const composite = instances.find(n => n.instanceId === instanceId);
    if (!composite || composite.nodeId !== 'composite' || !composite.subgraph) {
        return { ok: false, reason: t('toasts.kinetic.notCompositeInstance') };
    }

    pushKineticUndo();
    invalidateBakesAlongPath();

    const sub = composite.subgraph;
    const boundaryIds = new Set(
        sub.nodeInstances.filter(n => n.nodeId === 'groupInput' || n.nodeId === 'groupInputB').map(n => n.instanceId)
    );
    const groupOutputNode = sub.nodeInstances.find(n => n.nodeId === 'output' && n.params?.target === 'group');

    const boundaryTargets = new Map(); // 'input'|'inputB' -> [{toId,toPort}]
    for (const n of sub.nodeInstances) {
        if (n.nodeId !== 'groupInput' && n.nodeId !== 'groupInputB') continue;
        const port = n.nodeId === 'groupInput' ? 'input' : 'inputB';
        const outs = sub.wires.filter(w => w.fromId === n.instanceId);
        boundaryTargets.set(port, outs.map(w => ({ toId: w.toId, toPort: w.toPort })));
    }
    const groupOutputSource = groupOutputNode
        ? sub.wires.find(w => w.toId === groupOutputNode.instanceId)
        : null;

    const offsetX = composite.position?.x ?? 0;
    const offsetY = composite.position?.y ?? 0;

    const realNodes = sub.nodeInstances
        .filter(n => !boundaryIds.has(n.instanceId) && n !== groupOutputNode)
        .map(n => ({ ...n, position: { x: (n.position?.x ?? 0) + offsetX, y: (n.position?.y ?? 0) + offsetY } }));

    const realWires = sub.wires.filter(w =>
        !boundaryIds.has(w.fromId) && !boundaryIds.has(w.toId) &&
        (!groupOutputNode || (w.fromId !== groupOutputNode.instanceId && w.toId !== groupOutputNode.instanceId))
    );

    const externalIncoming = wires.filter(w => w.toId === instanceId);
    const externalOutgoing = wires.filter(w => w.fromId === instanceId);

    replaceContents(instances, instances.filter(n => n.instanceId !== instanceId));
    instances.push(...realNodes);

    replaceContents(wires, wires.filter(w => w.fromId !== instanceId && w.toId !== instanceId));
    wires.push(...realWires);

    // Flatten the composite's visual group boxes onto the parent level.
    const realNodeIds = new Set(realNodes.map(n => n.instanceId));
    const inheritedGroups = (sub.groups ?? [])
        .map(g => ({
            id: makeId('group'),
            label: g.label,
            nodeIds: (g.nodeIds ?? []).filter(id => realNodeIds.has(id)),
        }))
        .filter(g => g.nodeIds.length);
    const parentGroups = currentGroups();
    const parentNodeIds = new Set(instances.map(n => n.instanceId));
    const retainedGroups = parentGroups
        .map(g => ({ ...g, nodeIds: (g.nodeIds ?? []).filter(id => parentNodeIds.has(id)) }))
        .filter(g => g.nodeIds.length);
    replaceContents(parentGroups, [...retainedGroups, ...inheritedGroups]);

    for (const ext of externalIncoming) {
        const targets = boundaryTargets.get(ext.toPort) ?? [];
        for (const t of targets) {
            wires.push({ id: makeId('wire'), fromId: ext.fromId, fromPort: ext.fromPort, toId: t.toId, toPort: t.toPort });
        }
    }
    if (groupOutputSource) {
        for (const ext of externalOutgoing) {
            wires.push({
                id: makeId('wire'),
                fromId: groupOutputSource.fromId, fromPort: groupOutputSource.fromPort,
                toId: ext.toId, toPort: ext.toPort,
            });
        }
    }

    kinetic.selectedInstanceId = null;
    return { ok: true };
}

// time-range

export function setTimeRange(instanceId, start, end) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    if (!node) return;
    node.timeRange = (start == null && end == null) ? null : { start, end };
}

// automation

export function addAutoPoint(instanceId, paramKey, tick, value) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    if (!node) return;
    if (!node.automation[paramKey]) node.automation[paramKey] = [];
    const lane = node.automation[paramKey].filter(p => p.tick !== tick);
    lane.push({ id: makeId('auto'), tick, value });
    lane.sort((a, b) => a.tick - b.tick);
    node.automation[paramKey] = lane;
}

export function updateAutoPoint(instanceId, paramKey, originalTick, patch) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    const lane = node?.automation?.[paramKey];
    if (!lane) return;
    const point = lane.find(p => p.tick === originalTick);
    if (!point) return;

    const newTick   = patch.tick   ?? point.tick;
    const newValue  = patch.value  ?? point.value;
    const newInterp = patch.interp ?? point.interp ?? 'linear';

    const next = lane.filter(p => p.tick !== originalTick && p.tick !== newTick);
    next.push({ tick: newTick, value: newValue, interp: newInterp });
    next.sort((a, b) => a.tick - b.tick);
    node.automation[paramKey] = next;
}

// apply a set of automation point patches as a single undoable edit
export function updateAutoPoints(instanceId, paramKey, patches) {
    if (!Array.isArray(patches) || patches.length === 0) return;
    const node = currentInstances().find(n => n.instanceId === instanceId);
    const lane = node?.automation?.[paramKey];
    if (!lane) return;
    invalidateBakesAlongPath();

    const movingTicks = new Set(patches.map(p => p.originalTick));
    const next = lane.filter(p => !movingTicks.has(p.tick));
    for (const patch of patches) {
        const original = lane.find(p => p.tick === patch.originalTick);
        if (!original) continue;
        const occupied = next.some(p => p.tick === patch.tick);
        next.push({ ...original,
            tick: occupied ? patch.originalTick : patch.tick,
            value: patch.value ?? original.value,
        });
    }
    next.sort((a, b) => a.tick - b.tick);
    node.automation[paramKey] = next;
    markKineticDirty();
}

/* bulk delete: one bake invalidation + reassignment, not a removeAutoPoint loop */
export function removeAutoPoints(instanceId, paramKey, ticks) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    const lane = node?.automation?.[paramKey];
    if (!lane) return;
    const ticksSet = new Set(ticks);
    node.automation[paramKey] = lane.filter(p => !ticksSet.has(p.tick));
}

export function duplicateAutoPoints(instanceId, paramKey, ticks, tickOffset) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    const lane = node?.automation?.[paramKey];
    if (!lane?.length) return [];

    const ticksSet = new Set(ticks);
    const source = lane.filter(p => ticksSet.has(p.tick));
    if (!source.length) return [];

    const clones = source.map(p => ({ id: makeId('auto'), tick: p.tick + tickOffset, value: p.value, interp: p.interp ?? 'linear' }));
    const cloneTickSet = new Set(clones.map(c => c.tick));
    const next = lane.filter(p => !cloneTickSet.has(p.tick)).concat(clones);
    next.sort((a, b) => a.tick - b.tick);
    node.automation[paramKey] = next;

    return clones.map(c => c.tick);
}

export function removeAutoPoint(instanceId, paramKey, tick) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const node = currentInstances().find(n => n.instanceId === instanceId);
    const lane = node?.automation?.[paramKey];
    if (!lane) return;
    node.automation[paramKey] = lane.filter(p => p.tick !== tick);
}

// wire mutators

export function addWire(fromId, fromPort, toId, toPort) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const wires = currentWires();
    const alreadyConnected = wires.some(w => w.fromId === fromId && w.fromPort === fromPort && w.toId === toId && w.toPort === toPort);
    const validEndpoints = [fromId, toId].every(id => currentInstances().some(n => n.instanceId === id));
    replaceContents(wires, wires.filter(w => !(w.toId === toId && w.toPort === toPort)));
    const wire = { id: makeId('wire'), fromId, fromPort, toId, toPort };
    wires.push(wire);
    if (validEndpoints && !alreadyConnected) trackImpressionsEvent('wire.add');
    // Same fix as addNode -- return the live, proxied reference.
    return wires.find(w => w.id === wire.id);
}

export function removeWire(wireId) {
    pushKineticUndo();
    invalidateBakesAlongPath();
    const wires = currentWires();
    replaceContents(wires, wires.filter(w => w.id !== wireId));
    if (kinetic.selectedWireId === wireId) kinetic.selectedWireId = null;
}

export function selectWire(wireId) {
    kinetic.selectedWireId = wireId;
    kinetic.selectedInstanceId = null;
}

// device mutators (unaffected by graph nesting)

export function addDevice(overrides = {}) {
    pushKineticUndo();
    ++__noCounter;
    const nextLayer = Math.max(-1, ...kinetic.devices.map(d => Number.isFinite(d.layer) ? d.layer : 0)) + 1;
    const device = createDevice({ ...overrides, layer: overrides.layer ?? nextLayer });
    kinetic.devices.push(device);
    // Same fix as addNode/addWire -- return the live, proxied reference.
    return kinetic.devices.find(d => d.id === device.id);
}

export function renameDevice(deviceId, label) {
    pushKineticUndo();
    const device = kinetic.devices.find(d => d.id === deviceId);
    if (!device) return;
    device.instanceNo = String(label ?? '').trim() || `LP ${__noCounter}`;
    markKineticDirty();
}

export function deviceLabel(device) { return device?.instanceNo ?? t('kinetic.device.fallback'); }

export function removeDevice(deviceId) {
    pushKineticUndo();
    const wasPrimary = kinetic.devices.find(d => d.id === deviceId)?.isPrimary;
    disconnectDeviceInput(deviceId).catch(() => {});
    disconnectDeviceOutput(deviceId).catch(() => {});
    kinetic.devices = kinetic.devices.filter(d => d.id !== deviceId);
    --__noCounter;
    if (wasPrimary && kinetic.devices.length && !kinetic.devices.some(d => d.isPrimary)) {
        kinetic.devices[0].isPrimary = true;
    }
}


export function setPrimaryDevice(deviceId) {
    pushKineticUndo();
    for (const d of kinetic.devices) d.isPrimary = (d.id === deviceId);
}

export function deviceLayerPosition(deviceId) {
    const indexById = new Map(kinetic.devices.map((device, index) => [device.id, index]));
    const ordered = [...kinetic.devices].sort((a, b) =>
        (Number.isFinite(a.layer) ? a.layer : indexById.get(a.id)) - (Number.isFinite(b.layer) ? b.layer : indexById.get(b.id))
        || indexById.get(a.id) - indexById.get(b.id));
    return ordered.findIndex(device => device.id === deviceId);
}

export function reorderDeviceLayer(deviceId, action) {
    const ordered = kinetic.devices.map((device, index) => ({
        device,
        index,
        layer: Number.isFinite(device.layer) ? device.layer : index,
    })).sort((a, b) => a.layer - b.layer || a.index - b.index);
    const from = ordered.findIndex(entry => entry.device.id === deviceId);
    if (from < 0) return;
    const [entry] = ordered.splice(from, 1);
    const to = action === 'front' ? ordered.length
        : action === 'back' ? 0
        : action === 'forward' ? Math.min(ordered.length, from + 1)
        : action === 'backward' ? Math.max(0, from - 1)
        : from;
    if (to === from) return;
    ordered.splice(to, 0, entry);
    pushKineticUndo();
    ordered.forEach((item, layer) => { item.device.layer = layer; });
    markKineticDirty();
}

export function updateDevice(deviceId, patch) {
    const device = kinetic.devices.find(d => d.id === deviceId);
    if (!device) return;
    Object.assign(device, patch);
    markKineticDirty();
}

// live MIDI push connection lifecycle - connection lifetime is tied to the Stage modal's own port-select UI

function paletteToBytes(palette) {
    const out = new Array(128).fill(null).map(() => [0, 0, 0]);
    for (const entry of palette ?? []) {
        if (entry.i >= 0 && entry.i < 128) out[entry.i] = [entry.r, entry.g, entry.b];
    }
    return out;
}

export async function connectDeviceInput(deviceId, portName) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('kinetic_input_connect', { key: deviceId, portName });
    updateDevice(deviceId, { inputPort: portName });
}

export async function disconnectDeviceInput(deviceId) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('kinetic_input_disconnect', { key: deviceId });
    updateDevice(deviceId, { inputPort: null });
}

export async function connectDeviceOutput(deviceId, portName) {
    const { invoke } = await import('@tauri-apps/api/core');
    const { resolveDeviceAddresses, invalidateDeviceAddresses, pushClearFrame } = await import('../lib/aerolux/kinetic/livePush.js');

    const device = kinetic.devices.find(d => d.id === deviceId);
    if (!device) return;

    invalidateDeviceAddresses(deviceId);
    const addresses = resolveDeviceAddresses(device.logoOrMode ?? 'logo');

    const index = await invoke('kinetic_live_connect', {
        key: deviceId,
        portName,
        addresses: addresses.map(a => a.addr),
        tolerance: 0,
        model: device.hardwareModel ?? 'auto',
        firmware: device.hardwareFirmware ?? 'auto',
    });

    updateDevice(deviceId, { outputPort: portName, outputIndex: index });

    await invoke('kinetic_live_set_quantize', {
        key: deviceId,
        enabled: device.displayMode === 'palette',
        palette: paletteToBytes(editor.palette),
    });

    await pushClearFrame(deviceId, index, device.logoOrMode ?? 'logo');
    impressionsDeviceConnected('kinetic:' + deviceId, device.hardwareModel);
}

export async function disconnectDeviceOutput(deviceId) {
    const { invoke } = await import('@tauri-apps/api/core');
    const { pushClearFrame, invalidateDeviceAddresses } = await import('../lib/aerolux/kinetic/livePush.js');
    const device = kinetic.devices.find(d => d.id === deviceId);
    if (!device?.outputPort || device.outputIndex == null) return;

    // leave the physical unit dark rather than stuck on whatever it last displayed. bypasses the coarse diff, so give the send thread a brief moment to actually drain it before tearing the connection down
    await pushClearFrame(deviceId, device.outputIndex, device.logoOrMode ?? 'logo');
    await new Promise(r => setTimeout(r, 50));

    await invoke('kinetic_live_disconnect', { key: deviceId });
    invalidateDeviceAddresses(deviceId);
    impressionsDeviceDisconnected('kinetic:' + deviceId);
    updateDevice(deviceId, { outputPort: null, outputIndex: null });
}

/* changes a connected device's quantise mode ('palette' snaps to editor.palette in rust; 'sysex' sends full RGB63 untouched) */
export async function setDeviceDisplayMode(deviceId, displayMode) {
    updateDevice(deviceId, { displayMode });
    const device = kinetic.devices.find(d => d.id === deviceId);
    if (!device?.outputPort) return; // not live-connected, nothing to tell Rust

    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('kinetic_live_set_quantize', {
        key: deviceId,
        enabled: displayMode === 'palette',
        palette: paletteToBytes(editor.palette),
    });
}

// Rust: 'kinetic:device-disconnected' on failed send/port vanish; send thread stays alive paused until reconnect

let __liveDisconnectListenerRegistered = false;

export async function initKineticLiveDisconnectListener() {
    if (__liveDisconnectListenerRegistered) return;
    __liveDisconnectListenerRegistered = true;

    const { listen } = await import('@tauri-apps/api/event');
    const { showToast } = await import('../lib/aerolux/toast.js');

    await listen('kinetic:device-disconnected', (event) => {
        const deviceId = event.payload;
        impressionsDeviceDisconnected('kinetic:' + deviceId);
        const device = kinetic.devices.find(d => d.id === deviceId);
        const label = device?.instanceNo ?? t('kinetic.device.aDevice');
        showToast(t('toasts.kinetic.deviceDisconnected', { name: label }), 'warning', 5000);
    });
}

// transport

// real ticks-per-second for the current bpm/timeDiv (standard MIDI PPQ conversion)
export function transportTicksPerSecond() {
    return ticksPerSecondForTransport(kinetic.transport);
}

export function play()  { kinetic.transport.playing = true; }
export function pause() { kinetic.transport.playing = false; }

// stops playback and rewinds to tick 0
export function stopAndRewind() {
    kinetic.transport.playing = false;
    kinetic.transport.playheadTick = 0;
}

// scrubs directly to a tick, clamped to [0, totalDuration]
export function seekTo(tick) {
    kinetic.transport.playheadTick = Math.max(0, Math.min(kinetic.transport.totalDuration, tick));
}

// nudges the playhead by a relative number of ticks (e.g. wind forward/back buttons)
export function nudgePlayhead(deltaTicks) {
    seekTo(kinetic.transport.playheadTick + deltaTicks);
}

export function setTotalDuration(ticks) {
    kinetic.transport.totalDuration = Math.max(16, Math.round(ticks));
    if (kinetic.transport.playheadTick > kinetic.transport.totalDuration) {
        kinetic.transport.playheadTick = kinetic.transport.totalDuration;
    }
    markKineticDirty();
}

export function setBpm(bpm)         { kinetic.transport.bpm = Math.max(1, bpm); markKineticDirty(); }
export function setTimeDiv(timeDiv) { kinetic.transport.timeDiv = Math.max(1, Math.round(timeDiv)); markKineticDirty(); }
export function setLoop(enabled)    { kinetic.transport.loop = !!enabled; markKineticDirty(); }

/* loop wraps carrying overshoot, not snapping to tick 0 */
export function advancePlayhead(deltaSeconds) {
    if (!kinetic.transport.playing) return;
    const next = kinetic.transport.playheadTick + deltaSeconds * transportTicksPerSecond();
    if (next >= kinetic.transport.totalDuration) {
        if (kinetic.transport.loop && kinetic.transport.totalDuration > 0) {
            const overshoot = next - kinetic.transport.totalDuration;
            kinetic.transport.playheadTick = overshoot % kinetic.transport.totalDuration;
        } else {
            kinetic.transport.playheadTick = kinetic.transport.totalDuration;
            kinetic.transport.playing = false;
        }
    } else {
        kinetic.transport.playheadTick = next;
    }
}

const selNode = $derived(
    currentInstances().find(n => n.instanceId === kinetic.selectedInstanceId) ?? null
);
const selWire = $derived(
    currentWires().find(w => w.id === kinetic.selectedWireId) ?? null
);
const primaryDevice = $derived(
    kinetic.devices.find(d => d.isPrimary) ?? kinetic.devices[0] ?? null
);

export function selectedNode()     { return selNode; }
export function selectedWire()     { return selWire; }
export function getPrimaryDevice() { return primaryDevice; }


export function buildEngineContext(t) {
    return {
        instances:    currentInstances(),
        wires:        currentWires(),
        pathKey:      kinetic.graphPath.join('>'),
        graphVersion: kinetic.graphVersion,
        palette:      editor.palette,
        devices:      kinetic.devices,
        gradients:    availableGradients.map,
        currentTick:  t,
        ticksPerSecond: ticksPerSecondForTransport(kinetic.transport),
        bpm:          kinetic.transport.bpm,
        timeDiv:      kinetic.transport.timeDiv,
        totalDuration: kinetic.transport.totalDuration,
        playing:      kinetic.transport.playing,
    };
}

// bake orchestration

/* searches the whole nested tree (root plus every subgraph, arbitrary depth) for an instance by id */
function findInstanceAnywhere(instanceId, instances = kinetic.rootInstances) {
    for (const n of instances) {
        if (n.instanceId === instanceId) return n;
        if (n.subgraph) {
            const found = findInstanceAnywhere(instanceId, n.subgraph.nodeInstances);
            if (found) return found;
        }
    }
    return null;
}

export function rebakeComposite(instanceId, engineContext = {}, bakeOpts = {}) {
    const instance = findInstanceAnywhere(instanceId);
    if (!instance || instance.nodeId !== 'composite') {
        return { ok: false, reason: t('toasts.kinetic.notCompositeInstance') };
    }
    const fullContext = {
        palette: editor.palette,
        devices: kinetic.devices,
        gradients: availableGradients.map,
        ticksPerSecond: ticksPerSecondForTransport(kinetic.transport),
        bpm: kinetic.transport.bpm,
        timeDiv: kinetic.transport.timeDiv,
        totalDuration: kinetic.transport.totalDuration,
        currentTick: kinetic.transport.playheadTick,
        ...engineContext,
    };
    instance.bakedCache = precomputeBakeCache(instance, resolveField, fullContext, bakeOpts);
    instance.baked = true;
    kinetic.graphVersion++;
    markKineticDirty();
    return { ok: true, composite: instance };
}

// clears a composite's bake cache without deleting the composite itself
export function unbakeComposite(instanceId) {
    const instance = findInstanceAnywhere(instanceId);
    if (!instance) return;
    instance.baked = false;
    instance.bakedCache = null;
    kinetic.graphVersion++;
    markKineticDirty();
}

export function bakeSelection(instanceIds, label = null, engineContext = {}, bakeOpts = {}) {
    const grouped = groupSelectionIntoComposite(instanceIds, label);
    if (!grouped.ok) return grouped;
    return rebakeComposite(grouped.composite.instanceId, engineContext, bakeOpts);
}

// note node

export function setNotePattern(instanceId, pattern) {
    const v = validatePattern(pattern);
    if (!v.ok) return { ok: false, reason: v.errors[0]?.reason ?? t('toasts.kinetic.invalidPattern') };
    const node = currentInstances().find(n => n.instanceId === instanceId);
    if (!node || node.nodeId !== 'noteNode') return { ok: false, reason: t('toasts.kinetic.notNoteNode') };
    pushKineticUndo();
    invalidateBakesAlongPath();
    node.params.pattern = v.pattern;
    return { ok: true };
}

import { NODE_DEFS } from '../lib/aerolux/kinetic/nodeRegistry.js';

// finds an instance plus the instances/wires arrays of the level that owns it
function findOwnerLevel(instanceId, instances = kinetic.rootInstances, wires = kinetic.rootWires) {
    for (const n of instances) {
        if (n.instanceId === instanceId) return { instance: n, instances, wires };
        if (n.subgraph) {
            const f = findOwnerLevel(instanceId, n.subgraph.nodeInstances, n.subgraph.wires);
            if (f) return f;
        }
    }
    return null;
}

function becomeNoteNode(level, pattern) {
    const { instance, wires } = level;
    const params = {};
    for (const [k, p] of Object.entries(NODE_DEFS.noteNode?.params ?? {})) params[k] = p.default;
    params.pattern = pattern;

    replaceContents(wires, wires.filter(w => w.toId !== instance.instanceId));
    Object.assign(instance, {
        nodeId: 'noteNode', params, automation: {}, subgraph: null,
        baked: false, bakedCache: null, hasInput: undefined, isMultiInput: undefined,
    });
    const pathIdx = kinetic.graphPath.indexOf(instance.instanceId);
    if (pathIdx !== -1) kinetic.graphPath = kinetic.graphPath.slice(0, pathIdx);
    kinetic.selectedInstanceId = instance.instanceId;
}

/** a baked composite -> Note node holding `pattern` (the user's edited pattern). one undo step. */
export function convertBakeToNote(instanceId, pattern) {
    const level = findOwnerLevel(instanceId);
    if (!level || level.instance.nodeId !== 'composite') return { ok: false, reason: t('toasts.kinetic.notComposite') };
    const v = validatePattern(pattern);
    if (!v.pattern) return { ok: false, reason: v.errors[0]?.reason ?? t('toasts.kinetic.invalidPattern') };
    pushKineticUndo();
    invalidateBakesAlongPath();
    becomeNoteNode(level, v.pattern);
    return { ok: true, instanceId: level.instance.instanceId };
}

/** legacy clipImport node -> Note node. keeps legacy 1:1 tick timing; bakes in Speed/Transpose. */
export function convertClipToNote(instanceId) {
    const level = findOwnerLevel(instanceId);
    const inst = level?.instance;
    if (!inst || inst.nodeId !== 'clipImport') return { ok: false, reason: t('toasts.kinetic.notClipImportNode') };
    const clip = inst.params.clipData;
    if (!clip?.noteOns?.length) return { ok: false, reason: t('toasts.kinetic.noClipLoaded') };

    const { pattern, dropped } = midiToPattern(clip, {
        timeDiv: clip.timeDiv, // ratio 1: identical timing to the old node
        timeStretch: inst.params.timeStretch ?? 1,
        transpose: inst.params.transpose ?? 0,
    });
    const hadAutomation = !!(inst.automation?.timeStretch?.length || inst.automation?.transpose?.length);
    pushKineticUndo();
    invalidateBakesAlongPath();
    becomeNoteNode(level, pattern);
    return { ok: true, dropped, hadAutomation, instanceId: level.instance.instanceId };
}
