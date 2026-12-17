<!-- src/components/studio/NodeGraph.svelte -->
<script>
import { onMount, onDestroy } from 'svelte';
import {
    kinetic, currentInstances, currentWires, addNode, removeNode, moveNode, addWire, removeWire,
    selectNode, selectWire, toggleNode, openComposite, closeComposite,
    groupSelectionIntoComposite, bakeSelection, duplicateNode, ungroupComposite,
    copySelectionToClipboard, pasteClipboard, pushKineticUndo, undoKinetic, redoKinetic, runKineticBatch,
} from '../../stores/kinetic.svelte.js';
import { editor } from '../../stores/velocity.svelte.js';
import { NODE_DEFS } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { reachableInstanceIds } from '../../lib/aerolux/kinetic/compileGraph.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { hapticSnap, hapticTick } from '../../lib/aerolux/haptics.js';
import { registerDropHandler, unregisterDropHandler, requestRename, touchbarSelection,
    openNoteEditor, openSplineEditor, publishSelection } from '../../stores/kineticUiSignals.svelte.js';
import GraphBreadcrumb from './GraphBreadcrumb.svelte';
import NodeGraphCanvas from './NodeGraphCanvas.svelte';
import { NODE_W, NODE_H, kineticPortPos } from './KineticNode.svelte';
import { focusKineticSurface, registerKineticKeyboardActions } from '../../stores/kineticKeyboard.svelte.js';
import { airbot } from '../../stores/airbot/airbot.svelte.js';
import { t, formatNumber } from '../../stores/locale.svelte.js';

const DEFAULT_PAN = { x: 60, y: 40 };
const DEFAULT_ZOOM = 1;
const MIN_BOX_SELECT_SIZE = 2; // to ignore an accidental zero-size Shift+click
const GRID_SIZE = 20;
const WIRE_SNAP_DISTANCE = 24;

let { boundMultiSelectCount = $bindable(0) } = $props();

let svgEl = $state(null);
let graphBox = $state({ width: 0, height: 0 });
let graphMapDrag = false;

// device filter
let deviceFilterId = $state(null);

const reachableSet = $derived(
    deviceFilterId
        ? reachableInstanceIds(currentInstances(), currentWires(), deviceFilterId)
        : null
);
function isDimmed(instanceId) {
    return reachableSet !== null && !reachableSet.has(instanceId);
}

// pan / zoom
let pan  = $state({ ...DEFAULT_PAN });
let zoom = $state(DEFAULT_ZOOM);
let isPanning  = false;
let panStart   = { x: 0, y: 0 };
let panOrigin  = { x: 0, y: 0 };

function graphToScreen(gx, gy) { return { x: gx * zoom + pan.x, y: gy * zoom + pan.y }; }
function screenToGraph(sx, sy) { return { x: (sx - pan.x) / zoom, y: (sy - pan.y) / zoom }; }
function resetView() { pan = { ...DEFAULT_PAN }; zoom = DEFAULT_ZOOM; }
function openNodeSearch() {
    if (!svgEl) return;
    searchPos = screenToGraph(svgEl.clientWidth / 2, svgEl.clientHeight / 2);
    searchQuery = '';
    searchActive = 0;
    searchOpen = true;
    focusKineticSurface('graph');
}

const graphBounds = $derived.by(() => {
    const instances = currentInstances();
    if (!instances.length) return null;
    const xs = instances.map(n => n.position?.x ?? 0), ys = instances.map(n => n.position?.y ?? 0);
    const x0 = Math.min(...xs) - 36, y0 = Math.min(...ys) - 36;
    const x1 = Math.max(...xs) + NODE_W + 36, y1 = Math.max(...ys) + NODE_H + 36;
    return { x: x0, y: y0, width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0) };
});
const graphNeedsMinimap = $derived.by(() => {
    if (!graphBounds || !graphBox.width || !graphBox.height) return false;
    const x0 = -pan.x / zoom, y0 = -pan.y / zoom;
    const x1 = (graphBox.width - pan.x) / zoom, y1 = (graphBox.height - pan.y) / zoom;
    return x0 > graphBounds.x || y0 > graphBounds.y || x1 < graphBounds.x + graphBounds.width || y1 < graphBounds.y + graphBounds.height;
});
function graphMapNavigate(e) {
    if (!graphBounds || !svgEl) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const gx = graphBounds.x + u * graphBounds.width;
    const gy = graphBounds.y + v * graphBounds.height;
    pan = { x: graphBox.width / 2 - gx * zoom, y: graphBox.height / 2 - gy * zoom };
}

// wire dragging
let pendingWire = $state(null);

// box select (shift+drag on empty canvas)
let boxSelect = $state(null); // {startX, startY, endX, endY} in graph space, or null

function applyBoxSelect(box) {
    const x0 = Math.min(box.startX, box.endX), x1 = Math.max(box.startX, box.endX);
    const y0 = Math.min(box.startY, box.endY), y1 = Math.max(box.startY, box.endY);
    if (x1 - x0 < MIN_BOX_SELECT_SIZE && y1 - y0 < MIN_BOX_SELECT_SIZE) return;

    const next = new Set(multiSelected);
    for (const inst of currentInstances()) {
        const gx = inst.position?.x ?? 0, gy = inst.position?.y ?? 0;
        // AABB intersection between the node card and the marquee.
        const intersects = gx < x1 && gx + NODE_W > x0 && gy < y1 && gy + NODE_H > y0;
        if (intersects) next.add(inst.instanceId);
    }
    multiSelected = next;
}

// node dragging
let nodeDrag = null;

function snapToGrid(value) {
    return Math.round(value / GRID_SIZE) * GRID_SIZE;
}

// multi-select
let multiSelected = $state(new Set());

function clearMultiSelect() { multiSelected = new Set(); }

function toggleMultiSelect(instanceId) {
    const next = new Set(multiSelected);
    next.has(instanceId) ? next.delete(instanceId) : next.add(instanceId);
    multiSelected = next;
}

const multiSelectCount = $derived(multiSelected.size);

$effect(() => { boundMultiSelectCount = multiSelectCount; });
$effect(() => { touchbarSelection.ids = [...multiSelected]; });
$effect(() => {
    publishSelection({
        selectedInstanceId: kinetic.selectedInstanceId,
        selectedWireId: kinetic.selectedWireId,
        multiSelectedIds: [...multiSelected],
    });
});

$effect(() => {
    void kinetic.graphPath.length;
    clearMultiSelect();
});

function handleGroup() {
    if (multiSelectCount < 1) return;
    const result = groupSelectionIntoComposite([...multiSelected], null);
    if (!result.ok) {
        showToast(result.reason ?? t('toasts.kinetic.couldNotGroup'), 'error', 5000);
        return;
    }
    clearMultiSelect();
    selectNode(result.composite.instanceId);
    showToast(t('toasts.kinetic.grouped'), 'success');
}

function handleBake() {
    if (multiSelectCount < 1) return;
    const engineContext = { palette: editor.palette, devices: kinetic.devices };
    const result = bakeSelection([...multiSelected], null, engineContext, {});
    if (!result.ok) {
        showToast(result.reason ?? t('toasts.kinetic.couldNotBake'), 'error', 5000);
        return;
    }
    clearMultiSelect();
    selectNode(result.composite.instanceId);
    showToast(t('toasts.kinetic.groupedBaked'), 'success');
}

function handleDuplicateSelection() {
    if (multiSelectCount > 0) {
        const ids = [...multiSelected];
        clearMultiSelect();
        runKineticBatch(() => { for (const id of ids) duplicateNode(id); });
        showToast(t('toasts.kinetic.duplicatedNodes', { count: ids.length }), 'success', 2000);
    } else if (kinetic.selectedInstanceId) {
        duplicateNode(kinetic.selectedInstanceId);
    }
}

// node search overlay
let searchOpen  = $state(false);
let searchQuery = $state('');
let searchPos   = $state({ x: 0, y: 0 });
let searchActive = $state(0);
let searchListEl = $state(null);

// internal:true entries (groupInput/groupInputB/composite) are produced only by grouping; never offered here
const nodeDefList = Object.values(NODE_DEFS).filter(d => !d.internal);
const defLabel = d => d?.labelKey ? t(d.labelKey) : d?.label ?? d?.id ?? '';
const searchResults = $derived(
    searchQuery.trim() === ''
        ? nodeDefList
        : nodeDefList.filter(d =>
            [defLabel(d), d.id, t('kinetic.category.' + d.category), d.category, d.subcategory ? t('kinetic.subcategory.' + d.subcategory) : '', d.subcategory ?? ''].join(' ').toLowerCase().includes(searchQuery.trim().toLowerCase())
          )
);
// the highlight can fall past the end when the query narrows
const searchActiveIndex = $derived(Math.min(searchActive, Math.max(0, searchResults.length - 1)));

function onSearchKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); searchOpen = false; return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!searchResults.length) return;
        const next = searchActiveIndex + (e.key === 'ArrowDown' ? 1 : -1);
        searchActive = Math.max(0, Math.min(searchResults.length - 1, next));
        searchListEl?.children[searchActive]?.scrollIntoView({ block: 'nearest' });
        return;
    }
    if (e.key === 'Enter' && searchResults.length) {
        e.preventDefault();
        addFromSearch(searchResults[searchActiveIndex].id);
    }
}

function defaultParamsFor(nodeId) {
    const def = NODE_DEFS[nodeId];
    const params = {};
    if (!def) return params;
    for (const [key, p] of Object.entries(def.params ?? {})) params[key] = p.default;
    return params;
}

// context menu
let ctxMenu = $state(null);
const ctxMenuInstance = $derived(
    ctxMenu ? currentInstances().find(n => n.instanceId === ctxMenu.instanceId) ?? null : null
);

function onCtxDuplicate() {
    if (!ctxMenu) return;
    duplicateNode(ctxMenu.instanceId);
    ctxMenu = null;
}
function onCtxCopy() {
    if (!ctxMenu) return;
    const ids = multiSelected.has(ctxMenu.instanceId) && multiSelectCount > 0 ? [...multiSelected] : [ctxMenu.instanceId];
    copySelectionToClipboard(ids);
    ctxMenu = null;
}
function onCtxRename() {
    if (!ctxMenu) return;
    selectNode(ctxMenu.instanceId);
    requestRename(ctxMenu.instanceId);
    ctxMenu = null;
}
function onCtxDisconnect() {
    if (!ctxMenu) return;
    const id = ctxMenu.instanceId;
    runKineticBatch(() => {
        for (const w of currentWires().filter(w => w.fromId === id || w.toId === id)) removeWire(w.id);
    });
    ctxMenu = null;
}
function onCtxUngroup() {
    if (!ctxMenu) return;
    const result = ungroupComposite(ctxMenu.instanceId);
    if (!result.ok) showToast(result.reason ?? t('toasts.kinetic.couldNotUngroup'), 'error', 4000);
    else showToast(t('toasts.kinetic.ungrouped'), 'success');
    ctxMenu = null;
}

// port positions
function findNearestInputPort(graphX, graphY, fromInstanceId) {
    let nearest = null;
    let nearestDistance = Infinity;
    for (const instance of currentInstances()) {
        // cannot connect a node to itself
        if (instance.instanceId === fromInstanceId) continue;
        const def = NODE_DEFS[instance.nodeId];
        const possiblePorts = [];
        if (hasInputFor(instance, def)) { possiblePorts.push('input'); }
        if (isMultiInputFor(instance, def)) { possiblePorts.push('inputB'); }
        for (const port of possiblePorts) {
            const pos = kineticPortPos(instance.position?.x ?? 0, instance.position?.y ?? 0, port);
            const dx = graphX - pos.x;
            const dy = graphY - pos.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            if ( distance <= WIRE_SNAP_DISTANCE && distance < nearestDistance ) {
                nearest = { instanceId: instance.instanceId, port, x: pos.x, y: pos.y, };
                nearestDistance = distance;
            }
        }
    }
    return nearest;
}

// composites: port counts are per-instance (set by grouping); others use the registry def
function hasInputFor(instance, def) { return instance.hasInput ?? def?.hasInput; }
function isMultiInputFor(instance, def) { return instance.isMultiInput ?? def?.isMultiInput; }

// background pan / box-select
function onBgPointerDown(e) {
    const isBg = e.target === svgEl || e.target.classList.contains('ng-bg');
    if (isBg && e.button === 0) {
        if (e.shiftKey) {
            const rect = svgEl.getBoundingClientRect();
            const start = screenToGraph(e.clientX - rect.left, e.clientY - rect.top);
            boxSelect = { startX: start.x, startY: start.y, endX: start.x, endY: start.y };
        } else {
            isPanning = true;
            panStart  = { x: e.clientX, y: e.clientY };
            panOrigin = { ...pan };
            svgEl.style.cursor = 'grabbing';
        }
    }
    if (isBg) {
        searchOpen = false;
        ctxMenu = null;
        if (!e.shiftKey && !e.metaKey && !e.ctrlKey) clearMultiSelect();
    }
}
function onBgPointerMove(e) {
    if (isPanning) {
        pan = {
            x: panOrigin.x + (e.clientX - panStart.x),
            y: panOrigin.y + (e.clientY - panStart.y),
        };
    }
    if (boxSelect) {
        const rect = svgEl.getBoundingClientRect();
        const cur = screenToGraph(e.clientX - rect.left, e.clientY - rect.top);
        boxSelect = { ...boxSelect, endX: cur.x, endY: cur.y };
    }
    if (pendingWire) {
    const rect = svgEl.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const graphPos = screenToGraph(cx, cy);
    const snapTarget = findNearestInputPort(graphPos.x, graphPos.y, pendingWire.fromId);
    const previousTarget = pendingWire.snapTarget;
    const targetChanged =
        previousTarget?.instanceId !== snapTarget?.instanceId ||
        previousTarget?.port !== snapTarget?.port;
    if (targetChanged) {
        if (snapTarget) {
            hapticTick();
        } else if (previousTarget) {
            hapticSnap();
        }
    }
    pendingWire = {...pendingWire, cx, cy, snapTarget,};
}
}
function onBgPointerUp() {
    isPanning = false;
    if (svgEl) svgEl.style.cursor = '';
    if (pendingWire) {
        const target = pendingWire.snapTarget;
        if (target) {
            addWire(
                pendingWire.fromId,
                pendingWire.fromPort,
                target.instanceId,
                target.port
            );
        }
        pendingWire = null;
    }
    if (boxSelect) {
        applyBoxSelect(boxSelect);
        boxSelect = null;
    }
}
function onBgWheel(e) {
    e.preventDefault();
    const rect    = svgEl.getBoundingClientRect();
    const mx      = e.clientX - rect.left;
    const my      = e.clientY - rect.top;
    const factor  = e.deltaY < 0 ? 1.1 : 0.9;
    const newZoom = Math.max(0.25, Math.min(3, zoom * factor));
    pan = {
        x: mx - (mx - pan.x) * (newZoom / zoom),
        y: my - (my - pan.y) * (newZoom / zoom),
    };
    zoom = newZoom;
}
function onBgDblClick(e) {
    const isBg = e.target === svgEl || e.target.classList.contains('ng-bg');
    if (!isBg) return;
    const rect  = svgEl.getBoundingClientRect();
    searchPos   = screenToGraph(e.clientX - rect.left, e.clientY - rect.top);
    searchOpen  = true;
    searchQuery = '';
    searchActive = 0;
}

function tryDropNode(nodeId, clientX, clientY) {
    if (!svgEl || !nodeId) return;
    const def = NODE_DEFS[nodeId];
    if (!def || def.internal) return;
    const rect = svgEl.getBoundingClientRect();
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
        return; // dropped outside this canvas entirely. rip
    }
    const pos = screenToGraph(clientX - rect.left, clientY - rect.top);
    // centre the new card under the cursor rather than anchoring its top-left corner there
    addNode(nodeId, defaultParamsFor(nodeId), { x: pos.x - NODE_W / 2, y: pos.y - NODE_H / 2 });
}

onMount(() => registerDropHandler(tryDropNode));
onDestroy(() => unregisterDropHandler(tryDropNode));
onDestroy(() => publishSelection());

// node drag / select
function onNodePointerDown(e, instanceId) {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
        toggleMultiSelect(instanceId);
        return; // modifier-click is multi-select only, doesn't start a drag or change single-selection
    }
    if (!multiSelected.has(instanceId)) clearMultiSelect();
    selectNode(instanceId);
    const inst = currentInstances().find(n => n.instanceId === instanceId);
    if (!inst) return;
    const draggedIds = multiSelected.has(instanceId) ? [...multiSelected] : [instanceId];
    const draggedNodes = draggedIds
        .map(id => {
            const node = currentInstances().find(n => n.instanceId === id);
            if (!node) return null;
            return {
                instanceId: id,
                origX: node.position?.x ?? 0,
                origY: node.position?.y ?? 0,
            };
        })
        .filter(Boolean);
    nodeDrag = {
        startX: e.clientX,
        startY: e.clientY,
        nodes: draggedNodes,
        undoPushed: false,
    };
    window.addEventListener('pointermove', onNodeDragMove);
    window.addEventListener('pointerup', onNodeDragUp);
}
function onNodeDragMove(e) {
    if (!nodeDrag) return;
    if (!nodeDrag.undoPushed) { pushKineticUndo(); nodeDrag.undoPushed = true; }
    const rawDx = (e.clientX - nodeDrag.startX) / zoom;
    const rawDy = (e.clientY - nodeDrag.startY) / zoom;
    // shift free movement
    const dx = e.shiftKey ? rawDx : snapToGrid(rawDx);
    const dy = e.shiftKey ? rawDy : snapToGrid(rawDy);
    for (const node of nodeDrag.nodes) {
        moveNode(
            node.instanceId,
            node.origX + dx,
            node.origY + dy
        );
    }
}
function endNodeDrag() {
    nodeDrag = null;
    window.removeEventListener('pointermove', onNodeDragMove);
    window.removeEventListener('pointerup', onNodeDragUp);
}
function onNodeDragUp() {
    endNodeDrag();
}
onDestroy(() => endNodeDrag());
function nudgeSelection(dx, dy) {
    const ids = multiSelectCount > 0 ? [...multiSelected] : (kinetic.selectedInstanceId ? [kinetic.selectedInstanceId] : []);
    if (!ids.length) return false;
    pushKineticUndo();
    for (const id of ids) {
        const inst = currentInstances().find(n => n.instanceId === id);
        if (inst) moveNode(id, (inst.position?.x ?? 0) + dx, (inst.position?.y ?? 0) + dy);
    }
    return true;
}
function onNodeRightClick(e, instanceId) {
    e.preventDefault();
    e.stopPropagation();
    ctxMenu = { x: e.clientX, y: e.clientY, instanceId };
}
function onNodeDblClick(e, instance) {
    e.stopPropagation();
    if (instance.nodeId === 'composite') openComposite(instance.instanceId);
    else if (instance.nodeId === 'noteNode') openNoteEditor(instance.instanceId);
    else if (instance.nodeId === 'spline') openSplineEditor(instance.instanceId);
    else if (instance.nodeId === 'airbot') { airbot()?.openFromNode(instance.instanceId); }
}

function removeNodeAndDetach(id) {
    airbot()?.detachNode(id);
    removeNode(id);
}

// ports / wires
function onOutputPortDown(e, instanceId) {
    e.stopPropagation();
    const rect = svgEl.getBoundingClientRect();
    pendingWire = {
        fromId: instanceId, fromPort: 'output',
        cx: e.clientX - rect.left, cy: e.clientY - rect.top,
    };
}
function onInputPortUp(e, instanceId, port) {
    e.stopPropagation();
    if (!pendingWire || pendingWire.fromId === instanceId) { pendingWire = null; return; }
    addWire(pendingWire.fromId, pendingWire.fromPort, instanceId, port);
    pendingWire = null;
}

// search add
function addFromSearch(nodeId) {
    addNode(nodeId, defaultParamsFor(nodeId), { x: searchPos.x, y: searchPos.y });
    searchOpen = false;
    searchQuery = '';
}

// keyboard
const graphKeyboardActions = {
    duplicate: handleDuplicateSelection,
    copy: () => {
        const ids = multiSelectCount > 0 ? [...multiSelected] : (kinetic.selectedInstanceId ? [kinetic.selectedInstanceId] : []);
        if (ids.length) copySelectionToClipboard(ids);
    },
    paste: () => {
        const pastedIds = pasteClipboard();
        if (pastedIds.length) {
            clearMultiSelect();
            multiSelected = new Set(pastedIds);
        }
    },
    selectAll: () => {
        multiSelected = new Set(currentInstances().map(n => n.instanceId));
    },
    group: handleGroup,
    undo: undoKinetic,
    redo: redoKinetic,
    resetView,
    toggleNode: () => { if (kinetic.selectedInstanceId) toggleNode(kinetic.selectedInstanceId); },
    delete: () => {
        if (multiSelectCount > 0) {
            runKineticBatch(() => { for (const id of multiSelected) removeNodeAndDetach(id); });
            clearMultiSelect();
        } else if (kinetic.selectedInstanceId) removeNode(kinetic.selectedInstanceId);
        else if (kinetic.selectedInstanceId) removeNodeAndDetach(kinetic.selectedInstanceId);
    },
    escape: () => {
        if (boxSelect) boxSelect = null;
        else if (searchOpen || ctxMenu || multiSelectCount > 0) {
            searchOpen = false;
            ctxMenu = null;
            clearMultiSelect();
        } else if (kinetic.graphPath.length) closeComposite();
    },
    arrow: (key, shift) => {
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key)) return;
        const step = shift ? 20 : 4;
        const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
        const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
        return nudgeSelection(dx, dy);
    },
};
let unregisterGraphKeys;
onMount(() => { unregisterGraphKeys = registerKineticKeyboardActions('graph', graphKeyboardActions); });
onDestroy(() => unregisterGraphKeys?.());

export function groupCurrentSelection() { handleGroup(); }
export function bakeCurrentSelection() { handleBake(); }
export function getMultiSelectCount() { return multiSelectCount; }
</script>

<div class="ng-shell">
<div class="ng-panel-head">
    <div class="ng-panel-title">
        <h2>{t('studio.graph.title')}</h2>
        <GraphBreadcrumb />
    </div>
    <span class="ng-node-count">{t('studio.graph.nodeCount', { count: currentInstances().length })}</span>
    <button class="ng-add-node" onclick={openNodeSearch} title={t('studio.graph.addNodeTitle')}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
        {t('studio.graph.addNode')}
    </button>
</div>
<div class="ng-stage">
<NodeGraphCanvas
    instances={currentInstances()}
    wires={currentWires()}
    selectedId={kinetic.selectedInstanceId}
    selectedWireId={kinetic.selectedWireId}
    {multiSelected}
    {pan}
    {zoom}
    {pendingWire}
    {boxSelect}
    reachableIds={reachableSet}
    bind:svgEl
    bind:graphBox
    onPointerDown={e => { focusKineticSurface('graph'); onBgPointerDown(e); }}
    onPointerMove={onBgPointerMove}
    onPointerUp={onBgPointerUp}
    onWheel={onBgWheel}
    onDblClick={onBgDblClick}
    onWireClick={wire => { focusKineticSurface('graph'); selectWire(wire.id); }}
    onWireDblClick={wire => removeWire(wire.id)}
    onNodePointerDown={(e, instanceId) => { focusKineticSurface('graph'); onNodePointerDown(e, instanceId); }}
    onNodeContextMenu={onNodeRightClick}
    onNodeDblClick={onNodeDblClick}
    onInputUp={(e, instanceId) => onInputPortUp(e, instanceId, 'input')}
    onInputBUp={(e, instanceId) => onInputPortUp(e, instanceId, 'inputB')}
    onOutputDown={onOutputPortDown}
/>

{#if graphNeedsMinimap && graphBounds}
    {@const scale = Math.min(124 / graphBounds.width, 78 / graphBounds.height)}
    {@const viewX = (-pan.x / zoom - graphBounds.x) * scale}
    {@const viewY = (-pan.y / zoom - graphBounds.y) * scale}
    {@const viewW = graphBox.width / zoom * scale}
    {@const viewH = graphBox.height / zoom * scale}
    <div class="ng-minimap" role="presentation" onpointerdown={e => { graphMapDrag = true; e.currentTarget.setPointerCapture(e.pointerId); graphMapNavigate(e); }} onpointermove={e => { if (graphMapDrag) graphMapNavigate(e); }} onpointerup={() => graphMapDrag = false}>
        <svg width="124" height="78" viewBox="0 0 124 78" preserveAspectRatio="none">
            {#each currentInstances() as instance (instance.instanceId)}
                <rect x={((instance.position?.x ?? 0) - graphBounds.x) * scale} y={((instance.position?.y ?? 0) - graphBounds.y) * scale} width={NODE_W * scale} height={NODE_H * scale} rx="1" fill={NODE_DEFS[instance.nodeId]?.color ?? 'var(--color-text-dim)'} opacity=".8" />
            {/each}
            <rect x={viewX} y={viewY} width={viewW} height={viewH} class="ng-minimap-view" />
        </svg>
    </div>
{/if}

{#if kinetic.devices.length > 1}
    <div class="ng-device-filter">
        <button class="ng-filter-pill {deviceFilterId === null ? 'active' : ''}" onclick={() => deviceFilterId = null}>
            {t('studio.graph.all')}
        </button>
        {#each kinetic.devices as device (device.id)}
            <button
                class="ng-filter-pill {deviceFilterId === device.id ? 'active' : ''}"
                onclick={() => deviceFilterId = device.id}
                title={t('studio.graph.dimTitle', { name: device.instanceNo })}
            >{device.isPrimary ? t('kinetic.device.primaryBadge', { name: device.instanceNo }) : device.instanceNo}</button>
        {/each}
    </div>
{/if}

{#if multiSelectCount > 0}
    <div class="ng-multiselect-bar">
        <span class="al-dim" style="font-size:11px">{t('studio.graph.selectedCount', { count: formatNumber(multiSelectCount) })}</span>
        <button class="al-btn al-btn-sm" onclick={handleDuplicateSelection}>{t('common.duplicate')}</button>
        <button class="al-btn al-btn-sm al-btn-blue" onclick={handleGroup}>{t('studio.graph.group')}</button>
        <button class="al-btn al-btn-sm al-btn-green" onclick={handleBake}>{t('studio.graph.groupBake')}</button>
        <button class="al-btn al-btn-sm al-btn-ghost" onclick={clearMultiSelect}>{t('common.cancel')}</button>
    </div>
{/if}

{#if searchOpen}
    {@const sp = graphToScreen(searchPos.x, searchPos.y)}
    <div class="ng-search-overlay" style="--x:{sp.x}px;--y:{sp.y}px">
        <div class="ng-search-field">
            <svg class="ng-search-icon" viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="7" cy="7" r="4.4" />
                <path d="M10.4 10.4 14 14" />
            </svg>
            <input class="ng-search-input" type="text"
                bind:value={searchQuery}
                placeholder={t('studio.graph.addNodePlaceholder')}
                autofocus
                spellcheck="false"
                autocomplete="off"
                aria-label={t('studio.nodeMenu.searchNodes')}
                oninput={() => (searchActive = 0)}
                onkeydown={onSearchKeydown}
            />
        </div>
        <div class="ng-search-list" bind:this={searchListEl}>
            {#each searchResults as def, i}
                <button
                    class="ng-search-item"
                    class:active={i === searchActiveIndex}
                    onclick={() => addFromSearch(def.id)}
                    onmouseenter={() => (searchActive = i)}
                >
                    <span class="ng-search-signal" style="--nc:{def.color}" aria-hidden="true"></span>
                    <span class="ng-search-label">{defLabel(def)}</span>
                    <span class="ng-search-cat">{t('kinetic.category.' + def.category)}</span>
                </button>
            {/each}
            {#if !searchResults.length}
                <p class="ng-search-empty">{t('studio.graph.noMatches', { query: searchQuery.trim() })}</p>
            {/if}
        </div>
        <div class="ng-search-foot">
            <span>{t('studio.graph.nodeCount', { count: searchResults.length })}</span>
            <span class="ng-search-keys"><kbd>↵</kbd> {t('studio.graph.searchFootAdd')} · <kbd>esc</kbd> {t('studio.graph.searchFootClose')}</span>
        </div>
    </div>
{/if}

{#if ctxMenu}
    <div class="ng-ctx-menu" style="left:{ctxMenu.x}px;top:{ctxMenu.y}px" onmouseleave={() => ctxMenu = null}>
        <button class="ng-ctx-item" onclick={() => { toggleNode(ctxMenu.instanceId); ctxMenu = null; }}>
            {t('studio.graph.toggleBypass')}
        </button>
        <button class="ng-ctx-item" onclick={onCtxDuplicate}>
            {t('common.duplicate')}
        </button>
        <button class="ng-ctx-item" onclick={onCtxCopy}>
            {t('studio.graph.copy')}
        </button>
        <button class="ng-ctx-item" onclick={onCtxRename}>
            {t('studio.graph.rename')}
        </button>
        <button class="ng-ctx-item" onclick={onCtxDisconnect}>
            {t('studio.graph.disconnectAll')}
        </button>
        {#if ctxMenuInstance?.nodeId === 'composite'}
            <button class="ng-ctx-item" onclick={onCtxUngroup}>
                {t('studio.graph.ungroup')}
            </button>
        {/if}
        <button class="ng-ctx-item danger" onclick={() => { removeNodeAndDetach(ctxMenu.instanceId); ctxMenu = null; }}>
            {t('studio.graph.deleteNode')}
        </button>
    </div>
{/if}

</div>
</div>

<style>
.ng-shell { display: flex; flex-direction: column; width: 100%; height: 100%; min-width: 0; min-height: 0; overflow: hidden; }
.ng-panel-head { display: flex; align-items: center; gap: 10px; min-height: 36px; flex: 0 0 auto; padding: 0 12px; border-bottom: 1px solid var(--color-border); background: var(--color-surface-0); }
.ng-panel-title { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; }
.ng-panel-title h2 { margin: 0; color: var(--color-text); font-size: 12px; font-weight: 650; white-space: nowrap; }
.ng-panel-title :global(.gb-wrap) { padding: 0; min-width: 0; overflow: hidden; }
.ng-panel-title :global(.gb-crumb) { font-size: 10px; }
.ng-node-count { color: var(--color-text-dim); font: inherit; font-size: 10px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ng-add-node { display: inline-flex; align-items: center; gap: 6px; min-height: 26px; padding: 0 7px; border: 0; border-radius: 4px; background: transparent; color: var(--color-accent-text); font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; white-space: nowrap; }
.ng-add-node:hover { background: var(--color-surface-1); }
.ng-add-node svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
.ng-stage { position: relative; flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
.ng-panel-title h2 { letter-spacing: -0.01em; }
.ng-node-count { font-variant-numeric: tabular-nums; }
.ng-device-filter { top: 9px; left: 11px; gap: 5px; }
.ng-filter-pill { border-radius: 9px; padding: 5px 9px; background: rgba(11, 32, 50, 0.82); }
.ng-multiselect-bar { border-radius: 11px; background: rgba(21, 34, 48, 0.94); }
.ng-minimap { position: absolute; z-index: 18; right: 12px; bottom: 12px; width: 140px; height: 94px; box-sizing: border-box; display: grid; place-items: center; overflow: hidden; padding: 5px; border: 1px solid var(--color-border-bright); background: var(--color-glass-header); box-shadow: var(--shadow-card); cursor: grab; touch-action: none; }
.ng-minimap:active { cursor: grabbing; }
.ng-minimap-view { fill: var(--color-accent-subtle); stroke: var(--color-accent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }

.ng-device-filter {
    position: absolute;
    top: 10px; left: 10px;
    display: flex; gap: 4px;
    z-index: 20;
}
.ng-filter-pill {
    padding: 4px 10px;
    border: 1px solid var(--color-border-bright);
    border-radius: 4px;
    background: var(--color-glass-header);
    backdrop-filter: none;
    color: var(--color-text-secondary);
    font-size: 11px;
    font-family: inherit;
    cursor: pointer;
}
.ng-filter-pill:hover  { background: var(--color-surface-2); color: var(--color-text); }
.ng-filter-pill.active { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); }

.ng-multiselect-bar {
    position: absolute;
    top: 10px; right: 10px;
    display: flex; align-items: center; gap: 8px;
    padding: 6px 10px;
    border: 1px solid var(--color-warning-border);
    border-radius: var(--radius-lg);
    background: var(--color-warning-subtle);
    backdrop-filter: blur(10px);
    z-index: 20;
}


.ng-search-overlay {
    position:   fixed;
    z-index:    500;
    left:       min(var(--x), calc(100vw - 280px));
    top:        min(var(--y), calc(100vh - 336px));
    width:      264px;
    display:    flex;
    flex-direction: column;
    border:     1px solid var(--color-border-bright);
    border-radius: var(--radius-lg);
    background: var(--color-glass-modal);
    box-shadow: var(--shadow-modal);
    backdrop-filter: blur(18px) saturate(1.15);
    -webkit-backdrop-filter: blur(18px) saturate(1.15);
    overflow:   hidden;
}
.ng-search-field {
    display:     flex;
    align-items: center;
    gap:         8px;
    min-height:  38px;
    padding:     0 10px;
    border-bottom: 1px solid var(--color-border);
    background:  var(--color-surface-0);
}
.ng-search-icon {
    width: 13px;
    height: 13px;
    flex: 0 0 auto;
    fill: none;
    stroke: var(--color-text-dim);
    stroke-width: 1.6;
    stroke-linecap: round;
}
.ng-search-input {
    flex: 1 1 auto;
    min-width: 0;
    height: 36px;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--color-text);
    font-family: inherit;
    font-size: var(--font-size-xs);
    outline: none;
}
.ng-search-input::placeholder { color: var(--color-text-dim); }
.ng-search-input:focus,
.ng-search-input:focus-visible { outline: none; }
.ng-search-field:focus-within {
    border-bottom-color: var(--color-accent);
    background: color-mix(in srgb, var(--color-accent) 7%, var(--color-surface-0));
}
.ng-search-field:focus-within .ng-search-icon { stroke: var(--color-accent-text); }
.ng-search-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    max-height: 244px;
    padding: 4px;
    overflow-y: auto;
}
.ng-search-item {
    display:     flex;
    align-items: center;
    gap:         8px;
    width:       100%;
    min-height:  30px;
    padding:     4px 8px;
    border:      none;
    border-radius: var(--radius-sm);
    background:  transparent;
    color:       var(--color-text-secondary);
    font-family: inherit;
    font-size:   var(--font-size-xs);
    text-align:  left;
    cursor:      pointer;
    user-select: none;
    -webkit-user-select: none;
}
.ng-search-item:hover,
.ng-search-item.active { background: var(--color-surface-1); color: var(--color-text); }
.ng-search-signal {
    width: 3px;
    height: 13px;
    flex: 0 0 auto;
    border-radius: 2px;
    background: var(--nc);
}
.ng-search-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: var(--font-weight-medium);
}
.ng-search-cat {
    flex: 0 0 auto;
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
    text-transform: capitalize;
}
.ng-search-item:hover .ng-search-cat,
.ng-search-item.active .ng-search-cat { color: var(--color-text-secondary); }
.ng-search-empty {
    margin: 0;
    padding: 14px 8px;
    font-size: var(--font-size-2xs);
    line-height: var(--line-height-base);
    color: var(--color-text-dim);
    text-align: center;
    overflow: hidden;
    text-overflow: ellipsis;
}
.ng-search-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 10px;
    border-top: 1px solid var(--color-border);
    background: var(--color-surface-0);
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
    font-variant-numeric: tabular-nums;
}
.ng-search-keys { display: inline-flex; align-items: center; gap: 4px; }
.ng-search-foot kbd {
    padding: 0 4px;
    border: 1px solid var(--color-border);
    border-radius: 3px;
    background: var(--color-surface-1);
    font-family: inherit;
    font-size: 9px;
    line-height: 1.6;
    color: var(--color-text-secondary);
}

.ng-ctx-menu {
    position:      fixed;
    z-index:       500;
    min-width:     150px;
    background:    var(--color-glass-modal);
    border:        1px solid var(--color-border-bright);
    border-radius: var(--radius-md);
    box-shadow:    var(--shadow-modal);
    backdrop-filter: blur(12px);
    overflow:      hidden;
}
.ng-ctx-item {
    display:    block;
    width:      100%;
    padding:    8px 14px;
    background: transparent;
    border:     none;
    color:      var(--color-text-secondary);
    font-size:  12px;
    font-family:inherit;
    text-align: left;
    cursor:     pointer;
    user-select: none;
    -webkit-user-select: none;
}
.ng-ctx-item:hover        { background: var(--color-surface-2); }
.ng-ctx-item.danger:hover { background: var(--color-danger-subtle); color: var(--color-danger); }
</style>
