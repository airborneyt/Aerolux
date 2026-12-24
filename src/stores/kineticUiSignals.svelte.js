// src/stores/kineticUiSignals.svelte.js

export const nodeDragGhost = $state({
    active: false,
    nodeId: null,
    label:  '',
    labelKey: null,
    icon:     '',
    color:    '',
    gradient: [],
    x:      0,
    y:      0,
});

let dropHandler = null;
// called by NodeGraph.svelte on mount
export function registerDropHandler(fn) { dropHandler = fn; }
export function unregisterDropHandler(fn) { if (dropHandler === fn) dropHandler = null; }

export function startNodeDrag(nodeId, def, x, y) {
    nodeDragGhost.active = true;
    nodeDragGhost.nodeId = nodeId;
    nodeDragGhost.label  = def?.label ?? nodeId;
    nodeDragGhost.labelKey = def?.labelKey ?? null;
    nodeDragGhost.icon     = def?.icon ?? '';
    nodeDragGhost.color    = def?.accentGradient?.[0] ?? def?.color ?? '';
    nodeDragGhost.gradient = def?.isGradient && def?.accentGradient?.length ? [...def.accentGradient] : [];
    nodeDragGhost.x      = x;
    nodeDragGhost.y      = y;
}

export function updateNodeDrag(x, y) {
    if (!nodeDragGhost.active) return;
    nodeDragGhost.x = x;
    nodeDragGhost.y = y;
}

export function endNodeDrag(clientX, clientY) {
    if (nodeDragGhost.active && dropHandler) {
        dropHandler(nodeDragGhost.nodeId, clientX, clientY);
    }
    nodeDragGhost.active = false;
    nodeDragGhost.nodeId = null;
}

let renameRequestHandler = null;
// called by NodeInspector.svelte on mount
export function registerRenameRequestHandler(fn) { renameRequestHandler = fn; }
export function unregisterRenameRequestHandler(fn) { if (renameRequestHandler === fn) renameRequestHandler = null; }

// asks whichever NodeInspector is currently mounted to enter inline-rename mode for `instanceId`
export function requestRename(instanceId) {
    renameRequestHandler?.(instanceId);
}

// curve reveal
 
let curveRevealHandler = null;
export function registerCurveRevealHandler(fn) { curveRevealHandler = fn; }
export function unregisterCurveRevealHandler(fn) { if (curveRevealHandler === fn) curveRevealHandler = null; }
 
export function requestCurveReveal(instanceId, paramKey) {
    curveRevealHandler?.({ instanceId, paramKey });
}

// touch bar mirror of NodeGraph's local multi-select so group and bake can act on it
export const touchbarSelection = $state({ ids: [] });

// note node helpers
export const noteEditor = $state({ open: false, instanceId: null, recordArmed: false });
export function openNoteEditor(instanceId) { noteEditor.instanceId = instanceId; noteEditor.open = true; }
export function closeNoteEditor() { noteEditor.open = false; noteEditor.instanceId = null; noteEditor.recordArmed = false; }

// spline node helpers
export const splineEditor = $state({ open: false, instanceId: null });
export function openSplineEditor(instanceId) { splineEditor.open = true; splineEditor.instanceId = instanceId; }
export function closeSplineEditor() { splineEditor.open = false; splineEditor.instanceId = null; }

// stage editor visibility and the device selected by its compact touchbar controls
export const stageEditor = $state({ open: false, deviceId: null });

// airbot helpers
export const selectionMirror = $state({ selectedInstanceId: null, selectedWireId: null, multiSelectedIds: [] });

export function publishSelection({ selectedInstanceId = null, selectedWireId = null, multiSelectedIds = [] } = {}) {
    selectionMirror.selectedInstanceId = selectedInstanceId;
    selectionMirror.selectedWireId = selectedWireId;
    selectionMirror.multiSelectedIds = [...multiSelectedIds];
}

export function readSelection() {
    return {
        selectedInstanceId: selectionMirror.selectedInstanceId,
        selectedWireId: selectionMirror.selectedWireId,
        multiSelectedIds: [...selectionMirror.multiSelectedIds],
    };
}
