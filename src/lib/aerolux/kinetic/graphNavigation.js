// src/lib/aerolux/kinetic/graphNavigation.js
// geometry, arrangement and connection-highlight helpers for the node graph

export const NODE_WIDTH = 190;
export const NODE_HEIGHT = 66;
export const GRID_SIZE = 20;

const GROUP_PADDING = 20;
const GROUP_HEADER_HEIGHT = 28;
const GROUP_HEADER_GAP = 10;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const snapToGrid = (value, grid = GRID_SIZE) => Math.round(value / grid) * grid;

function nodeRect(node, nodeWidth, nodeHeight) {
    const x = node?.position?.x ?? 0;
    const y = node?.position?.y ?? 0;
    return { x, y, width: nodeWidth, height: nodeHeight };
}

/** bounding box around a set of node instances or null when empty */
export function boundsForNodes(instances, nodeIds = null, { nodeWidth = NODE_WIDTH, nodeHeight = NODE_HEIGHT } = {}) {
    const idSet = nodeIds ? new Set(nodeIds) : null;
    const nodes = (instances ?? []).filter(n => !idSet || idSet.has(n.instanceId));
    if (!nodes.length) return null;
    const rects = nodes.map(n => nodeRect(n, nodeWidth, nodeHeight));
    const x = Math.min(...rects.map(r => r.x));
    const y = Math.min(...rects.map(r => r.y));
    const right = Math.max(...rects.map(r => r.x + r.width));
    const bottom = Math.max(...rects.map(r => r.y + r.height));
    return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
}

/** bounding box for a visual group box including its padding and header */
export function groupBounds(group, instances, { nodeWidth = NODE_WIDTH, nodeHeight = NODE_HEIGHT } = {}) {
    const members = boundsForNodes(instances, group?.nodeIds ?? [], { nodeWidth, nodeHeight });
    if (!members) return null;
    const x = members.x - GROUP_PADDING;
    const y = members.y - GROUP_HEADER_HEIGHT - GROUP_HEADER_GAP;
    const width = members.width + GROUP_PADDING * 2;
    const height = (members.y + members.height + GROUP_PADDING) - y;
    return {
        x,
        y,
        width,
        height,
        headerHeight: GROUP_HEADER_HEIGHT,
    };
}

/** fit a graph bounding box into a viewport returning the new pan/zoom */
export function fitViewToBounds(bounds, viewportWidth, viewportHeight, {
    padding = 48,
    minZoom = 0.25,
    maxZoom = 1,
} = {}) {
    if (!bounds || viewportWidth <= 0 || viewportHeight <= 0) return null;
    const availableWidth = Math.max(1, viewportWidth - padding * 2);
    const availableHeight = Math.max(1, viewportHeight - padding * 2);
    const zoom = clamp(Math.min(availableWidth / bounds.width, availableHeight / bounds.height), minZoom, Math.max(minZoom, maxZoom));
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    return {
        zoom,
        pan: {
            x: viewportWidth / 2 - centerX * zoom,
            y: viewportHeight / 2 - centerY * zoom,
        },
    };
}

/* centre the viewport on a selection */
export function centerViewOnBounds(bounds, viewportWidth, viewportHeight, zoom, {
    padding = 48,
    minZoom = 0.25,
} = {}) {
    if (!bounds || viewportWidth <= 0 || viewportHeight <= 0) return null;
    const availableWidth = Math.max(1, viewportWidth - padding * 2);
    const availableHeight = Math.max(1, viewportHeight - padding * 2);
    const fitZoom = Math.min(availableWidth / bounds.width, availableHeight / bounds.height);
    const nextZoom = fitZoom < zoom ? Math.max(minZoom, fitZoom) : zoom;
    const centerX = bounds.x + bounds.width / 2;
    const centerY = bounds.y + bounds.height / 2;
    return {
        zoom: nextZoom,
        pan: {
            x: viewportWidth / 2 - centerX * nextZoom,
            y: viewportHeight / 2 - centerY * nextZoom,
        },
    };
}

/**
 * find a free position near the current selection (or near the graph when
 * nothing is selected)
 */
export function suggestNodePosition(instances, selectedIds = [], {
    nodeWidth = NODE_WIDTH,
    nodeHeight = NODE_HEIGHT,
    grid = GRID_SIZE,
    gap = 48,
    margin = 16,
} = {}) {
    const list = Array.isArray(instances) ? instances : [];
    const selectedSet = new Set(selectedIds ?? []);
    const selected = list.filter(n => selectedSet.has(n.instanceId));
    const reference = selected.length ? selected : (list.length ? [list[list.length - 1]] : []);
    if (!reference.length) return { x: 80, y: 80 };

    const bounds = boundsForNodes(reference, null, { nodeWidth, nodeHeight });
    const collides = (x, y) => list.some(n => {
        const nx = n.position?.x ?? 0;
        const ny = n.position?.y ?? 0;
        return x < nx + nodeWidth + margin
            && x + nodeWidth + margin > nx
            && y < ny + nodeHeight + margin
            && y + nodeHeight + margin > ny;
    });

    const step = Math.ceil((nodeHeight + gap) / grid) * grid;
    const startX = snapToGrid(bounds.x + bounds.width + gap, grid);
    const startY = snapToGrid(bounds.y + bounds.height / 2 - nodeHeight / 2, grid);

    for (let i = 0; i < 200; i++) {
        const x = startX;
        const y = snapToGrid(startY + i * step, grid);
        if (!collides(x, y)) return { x, y };
    }

    // dense graph fallback: try a column underneath the reference bounds
    const belowY = snapToGrid(bounds.y + bounds.height + gap, grid);
    for (let i = 0; i < 200; i++) {
        const x = snapToGrid(bounds.x + i * step, grid);
        if (!collides(x, belowY)) return { x, y: belowY };
    }
    return { x: startX, y: startY };
}

/** compute aligned positions for selected nodes. returns [] when < 2 nodes */
export function computeAlignment(instances, selectedIds, mode, {
    nodeWidth = NODE_WIDTH,
    nodeHeight = NODE_HEIGHT,
} = {}) {
    const idSet = new Set(selectedIds ?? []);
    const selected = (instances ?? []).filter(n => idSet.has(n.instanceId));
    if (selected.length < 2) return [];
    const bounds = boundsForNodes(selected, null, { nodeWidth, nodeHeight });

    let xTarget = null;
    let yTarget = null;
    switch (mode) {
        case 'left':
            xTarget = bounds.x;
            break;
        case 'centerHorizontal':
            xTarget = bounds.x + bounds.width / 2 - nodeWidth / 2;
            break;
        case 'right':
            xTarget = bounds.x + bounds.width - nodeWidth;
            break;
        case 'top':
            yTarget = bounds.y;
            break;
        case 'centerVertical':
            yTarget = bounds.y + bounds.height / 2 - nodeHeight / 2;
            break;
        case 'bottom':
            yTarget = bounds.y + bounds.height - nodeHeight;
            break;
        default:
            return [];
    }

    return selected.map(n => ({
        instanceId: n.instanceId,
        x: xTarget ?? (n.position?.x ?? 0),
        y: yTarget ?? (n.position?.y ?? 0),
    }));
}

/** evenly space selected nodes between the first and last on one axis */
export function computeDistribution(instances, selectedIds, axis, {
    nodeWidth = NODE_WIDTH,
    nodeHeight = NODE_HEIGHT,
} = {}) {
    const idSet = new Set(selectedIds ?? []);
    const selected = (instances ?? []).filter(n => idSet.has(n.instanceId));
    if (selected.length < 3) return [];

    const horizontal = axis === 'horizontal';
    const size = horizontal ? nodeWidth : nodeHeight;
    const otherSize = horizontal ? nodeHeight : nodeWidth;
    const entries = selected.map((n, index) => {
        const x = n.position?.x ?? 0;
        const y = n.position?.y ?? 0;
        const center = (horizontal ? x : y) + size / 2;
        const other = horizontal ? y : x;
        return { instanceId: n.instanceId, x, y, center, other, index };
    }).sort((a, b) => a.center - b.center || a.other - b.other || a.index - b.index);

    const first = entries[0].center;
    const last = entries[entries.length - 1].center;
    const step = (last - first) / (entries.length - 1);

    return entries.map((entry, i) => {
        const center = first + step * i;
        const value = center - size / 2;
        return {
            instanceId: entry.instanceId,
            x: horizontal ? value : entry.x,
            y: horizontal ? entry.y : value,
        };
    });
}

/**
 * find the complete connected signal path through a hovered node or wire
 * traversal follows both upstream and downstream wires
 */
export function connectedPath(wires, { nodeId = null, wireId = null } = {}) {
    const nodeIds = new Set();
    const wireIds = new Set();
    const list = Array.isArray(wires) ? wires : [];
    const targetWire = wireId ? list.find(w => w.id === wireId) ?? null : null;
    if (!nodeId && !targetWire) return { nodeIds, wireIds, active: false };

    const incoming = new Map();
    const outgoing = new Map();
    const link = (map, key, value) => {
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(value);
    };
    for (const wire of list) {
        link(outgoing, wire.fromId, wire);
        link(incoming, wire.toId, wire);
    }

    const walk = (starts, adjacency, direction) => {
        const queue = [...starts];
        for (const start of starts) nodeIds.add(start);
        while (queue.length) {
            const current = queue.shift();
            for (const wire of adjacency.get(current) ?? []) {
                wireIds.add(wire.id);
                const next = direction === 'upstream' ? wire.fromId : wire.toId;
                if (!nodeIds.has(next)) {
                    nodeIds.add(next);
                    queue.push(next);
                }
            }
        }
    };

    if (targetWire) {
        nodeIds.add(targetWire.fromId);
        nodeIds.add(targetWire.toId);
        wireIds.add(targetWire.id);
        walk([targetWire.fromId], incoming, 'upstream');
        walk([targetWire.toId], outgoing, 'downstream');
    } else {
        nodeIds.add(nodeId);
        walk([nodeId], incoming, 'upstream');
        walk([nodeId], outgoing, 'downstream');
    }
    return { nodeIds, wireIds, active: true };
}
