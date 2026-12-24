<!-- src/components/studio/NodeGraph.svelte -->
<script>
import { onMount, onDestroy, tick } from 'svelte';
import {
    kinetic, currentInstances, currentWires, currentGroups, addNode, removeNode, moveNode, addWire, removeWire,
    selectNode, selectWire, toggleNode, openComposite, closeComposite,
    groupSelectionIntoComposite, bakeSelection, duplicateNode, ungroupComposite,
    createNodeGroup, renameNodeGroup, removeNodeGroup,
    copySelectionToClipboard, pasteClipboard, pushKineticUndo, undoKinetic, redoKinetic, runKineticBatch,
} from '../../stores/kinetic.svelte.js';
import { editor } from '../../stores/velocity.svelte.js';
import { NODE_DEFS } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { reachableInstanceIds, wouldCreateCycle } from '../../lib/aerolux/kinetic/compileGraph.js';
import {
    boundsForNodes, groupBounds, fitViewToBounds, centerViewOnBounds,
    computeAlignment, computeDistribution, connectedPath, suggestNodePosition,
} from '../../lib/aerolux/kinetic/graphNavigation.js';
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

function applyView(view) {
    if (!view) return;
    zoom = view.zoom;
    pan = view.pan;
}
function frameAll() {
    const bounds = boundsForNodes(currentInstances());
    if (!bounds || !graphBox.width || !graphBox.height) return;
    applyView(fitViewToBounds(bounds, graphBox.width, graphBox.height, { padding: 48, maxZoom: 1 }));
}
function currentSelectionIds() {
    if (multiSelectCount > 0) return [...multiSelected];
    return kinetic.selectedInstanceId ? [kinetic.selectedInstanceId] : [];
}
function frameSelected() {
    const ids = currentSelectionIds();
    const group = selectedGroupId ? currentGroups().find(g => g.id === selectedGroupId) : null;
    const bounds = ids.length
        ? boundsForNodes(currentInstances(), ids)
        : group ? groupBounds(group, currentInstances()) : null;
    if (!bounds || !graphBox.width || !graphBox.height) return;
    applyView(centerViewOnBounds(bounds, graphBox.width, graphBox.height, zoom, { padding: 48, minZoom: 0.25 }));
}

function openNodeSearch() {
    if (!svgEl) return;
    const ids = currentSelectionIds();
    searchPos = ids.length
        ? suggestNodePosition(currentInstances(), ids)
        : screenToGraph(svgEl.clientWidth / 2, svgEl.clientHeight / 2);
    searchQuery = '';
    searchActive = 0;
    searchOpen = true;
    focusKineticSurface('graph');
}

const graphBounds = $derived.by(() => {
    const instances = currentInstances();
    if (!instances.length) return null;
    const boxes = currentGroups()
        .map(group => groupBounds(group, instances))
        .filter(Boolean);
    const lefts = [
        ...instances.map(n => n.position?.x ?? 0),
        ...boxes.map(b => b.x),
    ];
    const tops = [
        ...instances.map(n => n.position?.y ?? 0),
        ...boxes.map(b => b.y),
    ];
    const rights = [
        ...instances.map(n => (n.position?.x ?? 0) + NODE_W),
        ...boxes.map(b => b.x + b.width),
    ];
    const bottoms = [
        ...instances.map(n => (n.position?.y ?? 0) + NODE_H),
        ...boxes.map(b => b.y + b.height),
    ];
    const x0 = Math.min(...lefts) - 36, y0 = Math.min(...tops) - 36;
    const x1 = Math.max(...rights) + 36, y1 = Math.max(...bottoms) + 36;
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

const minimapGradientDefs = Object.values(NODE_DEFS).filter(d => d?.isGradient && d?.accentGradient?.length);
function minimapNodeFill(nodeId) {
    const def = NODE_DEFS[nodeId];
    if (!def) return 'var(--color-text-dim)';
    if (def.isGradient && def.accentGradient?.length) return `url(#ng-map-grad-${def.id})`;
    return def.color ?? 'var(--color-text-dim)';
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
let selectedGroupId = $state(null);
let hoverAnchor = $state(null);
let groupDrag = null;
let renamingGroupId = $state(null);
let groupRenameDraft = $state('');
let groupRenameInput = $state(null);
const connectionHighlight = $derived(
    hoverAnchor ? connectedPath(currentWires(), hoverAnchor) : null
);

function clearMultiSelect() { multiSelected = new Set(); }

function toggleMultiSelect(instanceId) {
    const next = new Set(multiSelected);
    next.has(instanceId) ? next.delete(instanceId) : next.add(instanceId);
    multiSelected = next;
}

const multiSelectCount = $derived(multiSelected.size);
const canFrameSelected = $derived(multiSelectCount > 0 || Boolean(kinetic.selectedInstanceId) || Boolean(selectedGroupId));
const canFrameAll = $derived(currentInstances().length > 0);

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
    selectedGroupId = null;
    hoverAnchor = null;
    renamingGroupId = null;
});

$effect(() => {
    if (selectedGroupId && !currentGroups().some(g => g.id === selectedGroupId)) selectedGroupId = null;
    if (renamingGroupId && !currentGroups().some(g => g.id === renamingGroupId)) renamingGroupId = null;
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

const alignTools = [
    { mode: 'left', labelKey: 'studio.graph.alignLeft', path: 'M2.5 2.5v11M5 4.5h8v2.5H5zM5 9h5v2.5H5z' },
    { mode: 'centerHorizontal', labelKey: 'studio.graph.alignCenterHorizontal', path: 'M8 2.5v11M4 4.5h8v2.5H4zM5.5 9h5v2.5h-5z' },
    { mode: 'right', labelKey: 'studio.graph.alignRight', path: 'M13.5 2.5v11M3 4.5h8v2.5H3zM6 9h5v2.5H6z' },
    { mode: 'top', labelKey: 'studio.graph.alignTop', path: 'M2.5 2.5h11M4.5 5v8h2.5V5zM9 5v5h2.5V5z' },
    { mode: 'centerVertical', labelKey: 'studio.graph.alignCenterVertical', path: 'M2.5 8h11M4.5 4v8h2.5V4zM9 5.5v5h2.5v-5z' },
    { mode: 'bottom', labelKey: 'studio.graph.alignBottom', path: 'M2.5 13.5h11M4.5 3v8h2.5V3zM9 6v5h2.5V6z' },
];
const distributeTools = [
    { axis: 'horizontal', labelKey: 'studio.graph.distributeHorizontal', path: 'M2.5 2.5v11M13.5 2.5v11M6.5 4.5h3v7h-3z' },
    { axis: 'vertical', labelKey: 'studio.graph.distributeVertical', path: 'M2.5 2.5h11M2.5 13.5h11M4.5 6.5h7v3h-7z' },
];

function applyPositionUpdates(updates) {
    if (!updates.length) return;
    pushKineticUndo();
    for (const update of updates) moveNode(update.instanceId, update.x, update.y);
}
function handleAlign(mode) {
    applyPositionUpdates(computeAlignment(currentInstances(), currentSelectionIds(), mode));
}
function handleDistribute(axis) {
    applyPositionUpdates(computeDistribution(currentInstances(), currentSelectionIds(), axis));
}

function startGroupRename(groupId) {
    const group = currentGroups().find(g => g.id === groupId);
    if (!group) return;
    selectedGroupId = groupId;
    groupRenameDraft = group.label;
    renamingGroupId = groupId;
    tick().then(() => {
        groupRenameInput?.focus();
        groupRenameInput?.select();
    });
}
function cancelGroupRename() {
    renamingGroupId = null;
    groupRenameDraft = '';
}
function commitGroupRename() {
    if (!renamingGroupId) return;
    const groupId = renamingGroupId;
    const label = groupRenameDraft;
    renamingGroupId = null;
    groupRenameDraft = '';
    if (label.trim()) renameNodeGroup(groupId, label);
}
function handleCreateGroupBox() {
    const ids = currentSelectionIds();
    if (!ids.length) return;
    const result = createNodeGroup(ids);
    if (!result.ok) {
        showToast(result.reason ?? t('toasts.kinetic.nothingSelected'), 'error', 4000);
        return;
    }
    clearMultiSelect();
    startGroupRename(result.group.id);
}
function onGroupPointerDown(e, group) {
    if (e.button !== 0) return;
    e.stopPropagation();
    selectedGroupId = group.id;
    clearMultiSelect();
    selectNode(null);
    const groupNow = currentGroups().find(g => g.id === group.id) ?? group;
    const memberIds = new Set(groupNow.nodeIds ?? []);
    const nodes = currentInstances()
        .filter(n => memberIds.has(n.instanceId))
        .map(n => ({ instanceId: n.instanceId, origX: n.position?.x ?? 0, origY: n.position?.y ?? 0 }));
    if (!nodes.length) return;
    groupDrag = { startX: e.clientX, startY: e.clientY, nodes, undoPushed: false };
    window.addEventListener('pointermove', onGroupDragMove);
    window.addEventListener('pointerup', onGroupDragUp);
}
function onGroupDragMove(e) {
    if (!groupDrag) return;
    if (!groupDrag.undoPushed) { pushKineticUndo(); groupDrag.undoPushed = true; }
    const rawDx = (e.clientX - groupDrag.startX) / zoom;
    const rawDy = (e.clientY - groupDrag.startY) / zoom;
    const dx = e.shiftKey ? rawDx : snapToGrid(rawDx);
    const dy = e.shiftKey ? rawDy : snapToGrid(rawDy);
    for (const node of groupDrag.nodes) moveNode(node.instanceId, node.origX + dx, node.origY + dy);
}
function endGroupDrag() {
    groupDrag = null;
    window.removeEventListener('pointermove', onGroupDragMove);
    window.removeEventListener('pointerup', onGroupDragUp);
}
function onGroupDragUp() { endGroupDrag(); }
onDestroy(() => endGroupDrag());
function onGroupDblClick(e, group) {
    e.preventDefault();
    e.stopPropagation();
    selectNode(null);
    clearMultiSelect();
    startGroupRename(group.id);
}
function onGroupContextMenu(e, group) {
    e.preventDefault();
    e.stopPropagation();
    selectedGroupId = group.id;
    ctxMenuPos = { x: e.clientX, y: e.clientY };
    ctxMenu = { x: e.clientX, y: e.clientY, groupId: group.id };
}
function onNodeHover(instanceId) {
    hoverAnchor = instanceId ? { nodeId: instanceId } : null;
}
function onWireHover(wireId) {
    hoverAnchor = wireId ? { wireId } : null;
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
let ctxMenuEl = $state(null);
let ctxMenuPos = $state({ x: 0, y: 0 });
const CTX_MENU_MARGIN = 8;
const ctxMenuInstance = $derived(
    ctxMenu ? currentInstances().find(n => n.instanceId === ctxMenu.instanceId) ?? null : null
);

function clampCtxMenuToViewport() {
    if (!ctxMenu || !ctxMenuEl) return;
    const vw = document.documentElement?.clientWidth || window.innerWidth || 0;
    const vh = document.documentElement?.clientHeight || window.innerHeight || 0;
    const maxX = Math.max(CTX_MENU_MARGIN, vw - ctxMenuEl.offsetWidth - CTX_MENU_MARGIN);
    const maxY = Math.max(CTX_MENU_MARGIN, vh - ctxMenuEl.offsetHeight - CTX_MENU_MARGIN);
    ctxMenuPos = {
        x: Math.min(Math.max(CTX_MENU_MARGIN, ctxMenu.x), maxX),
        y: Math.min(Math.max(CTX_MENU_MARGIN, ctxMenu.y), maxY),
    };
}

$effect(() => {
    if (!ctxMenu) return;
    // keep the menu inside the viewport when it opens, changes content or the window resizes
    void ctxMenu.x;
    void ctxMenu.y;
    void ctxMenu.groupId;
    void ctxMenuEl;
    void ctxMenuInstance?.nodeId;
    clampCtxMenuToViewport();
    window.addEventListener('resize', clampCtxMenuToViewport);
    return () => window.removeEventListener('resize', clampCtxMenuToViewport);
});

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
function onCtxRenameGroup() {
    if (!ctxMenu?.groupId) return;
    const groupId = ctxMenu.groupId;
    ctxMenu = null;
    startGroupRename(groupId);
}
function onCtxDeleteGroup() {
    if (!ctxMenu?.groupId) return;
    removeNodeGroup(ctxMenu.groupId);
    if (selectedGroupId === ctxMenu.groupId) selectedGroupId = null;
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
        if (!e.shiftKey && !e.metaKey && !e.ctrlKey) {
            clearMultiSelect();
            selectedGroupId = null;
        }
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
            if (wouldCreateCycle(currentWires(), pendingWire.fromId, target.instanceId)) {
                showToast(t('toasts.kinetic.cycleBlocked'), 'warning', 3500);
            } else {
                addWire(
                    pendingWire.fromId,
                    pendingWire.fromPort,
                    target.instanceId,
                    target.port
                );
            }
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
    selectedGroupId = null;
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
    ctxMenuPos = { x: e.clientX, y: e.clientY };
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
    if (!pendingWire) return;
    if (pendingWire.fromId === instanceId) {
        pendingWire = null;
        showToast(t('toasts.kinetic.selfConnect'), 'warning', 3000);
        return;
    }
    if (wouldCreateCycle(currentWires(), pendingWire.fromId, instanceId)) {
        pendingWire = null;
        showToast(t('toasts.kinetic.cycleBlocked'), 'warning', 3500);
        return;
    }
    addWire(pendingWire.fromId, pendingWire.fromPort, instanceId, port);
    pendingWire = null;
}

// search add
function addFromSearch(nodeId) {
    selectedGroupId = null;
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
    frameAll,
    frameSelected,
    toggleNode: () => { if (kinetic.selectedInstanceId) toggleNode(kinetic.selectedInstanceId); },
    delete: () => {
        if (selectedGroupId && multiSelectCount === 0 && !kinetic.selectedInstanceId) {
            removeNodeGroup(selectedGroupId);
            selectedGroupId = null;
        } else if (multiSelectCount > 0) {
            runKineticBatch(() => { for (const id of multiSelected) removeNodeAndDetach(id); });
            clearMultiSelect();
        } else if (kinetic.selectedInstanceId) removeNodeAndDetach(kinetic.selectedInstanceId);
    },
    escape: () => {
        if (boxSelect) boxSelect = null;
        else if (searchOpen || ctxMenu || renamingGroupId || selectedGroupId || multiSelectCount > 0) {
            if (renamingGroupId) cancelGroupRename();
            searchOpen = false;
            ctxMenu = null;
            selectedGroupId = null;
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
    <div class="ng-view-tools" role="group" aria-label={t('studio.graph.viewTools')}>
        <button
            type="button"
            class="ng-tool-btn"
            onclick={frameSelected}
            disabled={!canFrameSelected}
            title={t('studio.graph.frameSelectedTitle')}
            aria-label={t('studio.graph.frameSelected')}
        >
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5V2.5H5M11 2.5h2.5V5M13.5 11v2.5H11M5 13.5H2.5V11"/><circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none"/></svg>
        </button>
        <button
            type="button"
            class="ng-tool-btn"
            onclick={frameAll}
            disabled={!canFrameAll}
            title={t('studio.graph.frameAllTitle')}
            aria-label={t('studio.graph.frameAll')}
        >
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5V2.5H5M11 2.5h2.5V5M13.5 11v2.5H11M5 13.5H2.5V11"/><path d="M5.5 5.5h5v5h-5z"/></svg>
        </button>
    </div>
    <button class="ng-add-node" onclick={openNodeSearch} title={t('studio.graph.addNodeTitle')}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>
        {t('studio.graph.addNode')}
    </button>
</div>
<div class="ng-stage">
<NodeGraphCanvas
    instances={currentInstances()}
    wires={currentWires()}
    groups={currentGroups()}
    selectedId={kinetic.selectedInstanceId}
    selectedWireId={kinetic.selectedWireId}
    {selectedGroupId}
    {multiSelected}
    {pan}
    {zoom}
    {pendingWire}
    {boxSelect}
    reachableIds={reachableSet}
    highlightNodeIds={connectionHighlight?.nodeIds ?? null}
    highlightWireIds={connectionHighlight?.wireIds ?? null}
    bind:svgEl
    bind:graphBox
    onPointerDown={e => { focusKineticSurface('graph'); onBgPointerDown(e); }}
    onPointerMove={onBgPointerMove}
    onPointerUp={onBgPointerUp}
    onWheel={onBgWheel}
    onDblClick={onBgDblClick}
    onWireClick={wire => { focusKineticSurface('graph'); selectedGroupId = null; selectWire(wire.id); }}
    onWireDblClick={wire => removeWire(wire.id)}
    onWireHover={onWireHover}
    onNodePointerDown={(e, instanceId) => { focusKineticSurface('graph'); onNodePointerDown(e, instanceId); }}
    onNodeContextMenu={onNodeRightClick}
    onNodeDblClick={onNodeDblClick}
    onNodeHover={onNodeHover}
    onGroupPointerDown={onGroupPointerDown}
    onGroupDblClick={onGroupDblClick}
    onGroupContextMenu={onGroupContextMenu}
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
            <defs>
                {#each minimapGradientDefs as g (g.id)}
                    <linearGradient id="ng-map-grad-{g.id}" x1="0%" y1="0%" x2="100%" y2="0%">
                        {#each g.accentGradient as stop, i}
                            <stop offset={`${(i / Math.max(g.accentGradient.length - 1, 1)) * 100}%`} stop-color={stop} />
                        {/each}
                    </linearGradient>
                {/each}
            </defs>
            {#each currentGroups() as group (group.id)}
                {@const box = groupBounds(group, currentInstances())}
                {#if box}
                    <rect class="ng-minimap-group" x={(box.x - graphBounds.x) * scale} y={(box.y - graphBounds.y) * scale} width={box.width * scale} height={box.height * scale} rx="1.5" />
                {/if}
            {/each}
            {#each currentInstances() as instance (instance.instanceId)}
                <rect x={((instance.position?.x ?? 0) - graphBounds.x) * scale} y={((instance.position?.y ?? 0) - graphBounds.y) * scale} width={NODE_W * scale} height={NODE_H * scale} rx="1" fill={minimapNodeFill(instance.nodeId)} opacity=".8" />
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
        <div class="ng-tool-group" role="group" aria-label={t('studio.graph.alignTools')}>
            {#each alignTools as tool (tool.mode)}
                <button
                    type="button"
                    class="ng-tool-btn"
                    onclick={() => handleAlign(tool.mode)}
                    disabled={multiSelectCount < 2}
                    title={t(tool.labelKey)}
                    aria-label={t(tool.labelKey)}
                >
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d={tool.path}/></svg>
                </button>
            {/each}
        </div>
        <div class="ng-tool-group" role="group" aria-label={t('studio.graph.distributeTools')}>
            {#each distributeTools as tool (tool.axis)}
                <button
                    type="button"
                    class="ng-tool-btn"
                    onclick={() => handleDistribute(tool.axis)}
                    disabled={multiSelectCount < 3}
                    title={t(tool.labelKey)}
                    aria-label={t(tool.labelKey)}
                >
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d={tool.path}/></svg>
                </button>
            {/each}
        </div>
        <button
            type="button"
            class="ng-tool-btn ng-tool-btn-wide"
            onclick={handleCreateGroupBox}
            title={t('studio.graph.groupBoxTitle')}
            aria-label={t('studio.graph.groupBoxTitle')}
        >
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 4.5h11v8h-11zM2.5 4.5v-1M6 2.5h4"/></svg>
            <span>{t('studio.graph.groupBox')}</span>
        </button>
        <button class="al-btn al-btn-sm" onclick={handleDuplicateSelection}>{t('common.duplicate')}</button>
        <button class="al-btn al-btn-sm al-btn-blue" onclick={handleGroup}>{t('studio.graph.group')}</button>
        <button class="al-btn al-btn-sm al-btn-green" onclick={handleBake}>{t('studio.graph.groupBake')}</button>
        <button class="al-btn al-btn-sm al-btn-ghost" onclick={clearMultiSelect}>{t('common.cancel')}</button>
    </div>
{/if}

{#if renamingGroupId}
    {#each currentGroups().filter(group => group.id === renamingGroupId) as group (group.id)}
        {@const box = groupBounds(group, currentInstances())}
        {#if box}
            {@const rp = graphToScreen(box.x + 8, box.y + 4)}
            <div class="ng-group-rename" style="--x:{rp.x}px;--y:{rp.y}px">
                <input
                    class="ng-group-rename-input"
                    type="text"
                    bind:this={groupRenameInput}
                    bind:value={groupRenameDraft}
                    aria-label={t('studio.graph.groupBoxNameLabel')}
                    spellcheck="false"
                    autocomplete="off"
                    onkeydown={e => {
                        if (e.key === 'Enter') { e.preventDefault(); commitGroupRename(); }
                        else if (e.key === 'Escape') { e.preventDefault(); cancelGroupRename(); }
                    }}
                    onblur={commitGroupRename}
                />
            </div>
        {/if}
    {/each}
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
            <span class="ng-search-keys"><kbd>↑↓</kbd> {t('studio.graph.searchFootNavigate')} · <kbd>↵</kbd> {t('studio.graph.searchFootAdd')} · <kbd>esc</kbd> {t('studio.graph.searchFootClose')}</span>
        </div>
    </div>
{/if}

{#if ctxMenu}
    <div class="ng-ctx-menu" role="menu" bind:this={ctxMenuEl} style="left:{ctxMenuPos.x}px;top:{ctxMenuPos.y}px" onmouseleave={() => ctxMenu = null}>
        {#if ctxMenu.groupId}
            <button class="ng-ctx-item" role="menuitem" onclick={onCtxRenameGroup}>
                {t('studio.graph.renameGroupBox')}
            </button>
            <button class="ng-ctx-item danger" role="menuitem" onclick={onCtxDeleteGroup}>
                {t('studio.graph.deleteGroupBox')}
            </button>
        {:else if ctxMenu.instanceId}
            <button class="ng-ctx-item" role="menuitem" onclick={() => { toggleNode(ctxMenu.instanceId); ctxMenu = null; }}>
                {t('studio.graph.toggleBypass')}
            </button>
            <button class="ng-ctx-item" role="menuitem" onclick={onCtxDuplicate}>
                {t('common.duplicate')}
            </button>
            <button class="ng-ctx-item" role="menuitem" onclick={onCtxCopy}>
                {t('studio.graph.copy')}
            </button>
            <button class="ng-ctx-item" role="menuitem" onclick={onCtxRename}>
                {t('studio.graph.rename')}
            </button>
            <button class="ng-ctx-item" role="menuitem" onclick={onCtxDisconnect}>
                {t('studio.graph.disconnectAll')}
            </button>
            {#if ctxMenuInstance?.nodeId === 'composite'}
                <button class="ng-ctx-item" role="menuitem" onclick={onCtxUngroup}>
                    {t('studio.graph.ungroup')}
                </button>
            {/if}
            <button class="ng-ctx-item danger" role="menuitem" onclick={() => { removeNodeAndDetach(ctxMenu.instanceId); ctxMenu = null; }}>
                {t('studio.graph.deleteNode')}
            </button>
        {/if}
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
.ng-empty-cta {
    position: absolute;
    left: 50%;
    top: 60%;
    transform: translate(-50%, -50%);
    z-index: 2;
}
.ng-empty-cta svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
.ng-panel-title h2 { letter-spacing: -0.01em; }
.ng-node-count { font-variant-numeric: tabular-nums; }
.ng-view-tools { display: inline-flex; align-items: center; gap: 2px; flex: 0 0 auto; }
.ng-tool-group { display: inline-flex; align-items: center; gap: 1px; padding-right: 6px; margin-right: 2px; border-right: 1px solid var(--color-border); }
.ng-tool-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 4px;
    width: 24px; height: 24px; padding: 0;
    border: 1px solid transparent; border-radius: 4px; background: transparent;
    color: var(--color-text-secondary); font: inherit; font-size: 10px; font-weight: 600;
    cursor: pointer; transition: background var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth);
}
.ng-tool-btn:hover:not(:disabled) { background: var(--color-surface-1); color: var(--color-text); }
.ng-tool-btn:active:not(:disabled) { background: var(--color-surface-2); }
.ng-tool-btn:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.ng-tool-btn:disabled { opacity: 0.35; cursor: default; }
.ng-tool-btn svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
.ng-tool-btn-wide { width: auto; padding: 0 7px; }
.ng-group-rename { position: absolute; left: var(--x); top: var(--y); z-index: 30; }
.ng-group-rename-input {
    width: 156px; height: 22px; padding: 0 6px;
    border: 1px solid var(--color-accent-border); border-radius: 4px;
    background: var(--color-surface-0); color: var(--color-text);
    font: inherit; font-size: 11px; font-weight: 600; outline: none;
    user-select: text; -webkit-user-select: text;
}
.ng-group-rename-input:focus { border-color: var(--color-accent); box-shadow: 0 0 0 2px var(--color-accent-subtle); }
.ng-device-filter { top: 9px; left: 11px; gap: 5px; }
.ng-filter-pill { border-radius: 9px; padding: 5px 9px; background: rgba(11, 32, 50, 0.82); }
.ng-multiselect-bar { border-radius: 11px; background: rgba(21, 34, 48, 0.94); }
.ng-minimap { position: absolute; z-index: 18; right: 12px; bottom: 12px; width: 140px; height: 94px; box-sizing: border-box; display: grid; place-items: center; overflow: hidden; padding: 5px; border: 1px solid var(--color-border-bright); background: var(--color-glass-header); box-shadow: var(--shadow-card); cursor: grab; touch-action: none; }
.ng-minimap:active { cursor: grabbing; }
.ng-minimap-view { fill: var(--color-accent-subtle); stroke: var(--color-accent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.ng-minimap-group { fill: var(--color-accent-subtle); stroke: var(--color-accent-border); stroke-width: 0.75; vector-effect: non-scaling-stroke; }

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
    display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px 8px;
    max-width: calc(100% - 20px);
    box-sizing: border-box;
    padding: 6px 10px;
    border: 1px solid var(--color-warning-border);
    border-radius: var(--radius-lg);
    background: var(--color-warning-subtle);
    backdrop-filter: blur(10px);
    z-index: 20;
}


.ng-search-overlay {
    position:   absolute;
    z-index:    500;
    left:       max(8px, min(var(--x), calc(100% - 272px)));
    top:        max(8px, min(var(--y), calc(100% - 336px)));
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
    flex-wrap: wrap;
    gap: 4px 8px;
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
    max-width:     calc(100vw - 16px);
    max-height:    calc(100vh - 16px);
    box-sizing:    border-box;
    background:    var(--color-glass-modal);
    border:        1px solid var(--color-border-bright);
    border-radius: var(--radius-md);
    box-shadow:    var(--shadow-modal);
    backdrop-filter: blur(12px);
    overflow-x:    hidden;
    overflow-y:    auto;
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
