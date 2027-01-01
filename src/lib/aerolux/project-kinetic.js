// src/lib/aerolux/project-kinetic.js
// MAIN ENGINE FILE (KINETIC)

function cloneGroups(groups) {
    return (groups ?? []).map(g => ({ ...g, nodeIds: [...(g.nodeIds ?? [])] }));
}

function stripBakesForSave(instances) {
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
                nodeInstances: stripBakesForSave(n.subgraph.nodeInstances),
                wires: n.subgraph.wires.map(w => ({ ...w })),
                groups: cloneGroups(n.subgraph.groups),
            }
            : null,
    }));
}


export function serializeKineticState(kinetic) {
    return {
        rootInstances: stripBakesForSave(kinetic.rootInstances),
        rootWires: kinetic.rootWires.map(w => ({ ...w })),
        rootGroups: cloneGroups(kinetic.rootGroups),
        devices: kinetic.devices.map(d => ({
            ...d,
            position: { ...d.position },
            // live-push connection is session state, not document content. so its not saved
            inputPort: null,
            outputPort: null,
        })),
        transport: {
            bpm: kinetic.transport.bpm,
            timeDiv: kinetic.transport.timeDiv,
            totalDuration: kinetic.transport.totalDuration,
            loop: kinetic.transport.loop,
        },
    };
}

function migrateInstances(instances) {
    return instances.map(node => {
        let migrated = node;
        if (node?.nodeId === 'text' && node.params?.behaviour === 'rows') {
            migrated = {
                ...node,
                params: { ...node.params, layout: node.params.layout ?? 'wrap', behaviour: 'static' },
            };
        }
        if (!migrated.subgraph) return migrated;
        return {
            ...migrated,
            subgraph: {
                ...migrated.subgraph,
                nodeInstances: migrateInstances(migrated.subgraph.nodeInstances ?? []),
                groups: cloneGroups(migrated.subgraph.groups),
            },
        };
    });
}

// devices is null when the file had no valid devices.
export function deserializeKineticState(state) {
    return {
        rootInstances: Array.isArray(state.rootInstances) ? migrateInstances(state.rootInstances) : [],
        rootWires: Array.isArray(state.rootWires) ? state.rootWires : [],
        rootGroups: cloneGroups(state.rootGroups),
        devices: Array.isArray(state.devices) && state.devices.length
            ? state.devices.map(d => ({ ...d, position: { ...(d.position ?? { x: 0, y: 0 }) }, inputPort: null, outputPort: null }))
            : null,
        transport: {
            bpm: typeof state.transport?.bpm === 'number' ? state.transport.bpm : 120,
            timeDiv: typeof state.transport?.timeDiv === 'number' ? state.transport.timeDiv : 96,
            totalDuration: typeof state.transport?.totalDuration === 'number' ? state.transport.totalDuration : 768,
            loop: !!state.transport?.loop,
        },
    };
}

export function isValidKineticState(state) {
    return !!state
        && Array.isArray(state.rootInstances)
        && Array.isArray(state.rootWires)
        && Array.isArray(state.devices);
}
