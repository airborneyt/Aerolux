// src/lib/aerolux/airbot/liveContext.js
// builds a compact, read-only snapshot of live Aerolux state for Airbot

import { buildRefTable, renderGraphSummary } from './nodeRefs.js';
import { knowledgeVersion } from './knowledge/retrieval.js';

const MAX_NODE_LINES = 28;
const MAX_ISSUES = 8;

function valueOrNull(value) {
    return value === undefined ? null : value;
}

export function summarizeSettings(settings = {}) {
    const editor = settings.editor ?? {};
    const theme = settings.theme ?? {};
    const motion = settings.motion ?? {};
    const locale = settings.locale ?? {};
    const launchpad = settings.launchpad ?? {};
    const sound = settings.sound ?? {};
    return {
        themeMode: theme.mode ?? null,
        accentHue: theme.accentH ?? null,
        transparency: theme.transparency !== false,
        motionTier: motion.tier ?? null,
        localePreference: locale.preference ?? null,
        defaultEditor: settings.constants?.defaultEditor ?? null,
        velocitySteps: editor.velocitySteps ?? null,
        velocityAlgorithm: editor.velocityAlgorithm ?? null,
        velocityEasing: editor.velocityEasing ?? null,
        kineticBpm: editor.kineticBpm ?? null,
        kineticTimeDiv: editor.kineticTimeDiv ?? null,
        kineticDuration: editor.kineticDuration ?? null,
        soundEnabled: sound.enabled !== false,
        masterVolume: sound.master ?? null,
        launchpadModel: launchpad.model ?? null,
        launchpadFirmware: launchpad.firmware ?? null,
    };
}

export function summarizeDevices(devices = []) {
    return (devices ?? []).map((d, index) => ({
        index,
        label: d.instanceNo ?? `Device ${index + 1}`,
        enabled: d.enabled !== false,
        primary: !!d.isPrimary,
        outputPort: d.outputPort ?? d.midiOut ?? null,
        inputPort: d.inputPort ?? d.midiIn ?? null,
        displayMode: d.displayMode ?? null,
        hardwareModel: d.hardwareModel ?? 'auto',
        position: d.position ? { x: d.position.x, y: d.position.y } : null,
        rotation: d.rotation ?? 0,
        outputConnected: d.outputIndex != null || !!d.outputPort || !!d.midiOut,
    }));
}

export function summarizeGraph(graph = {}) {
    const nodes = graph.nodeInstances ?? [];
    const wires = graph.wires ?? [];
    const refs = buildRefTable(graph);
    let composites = 0;
    let groupNodes = 0;
    const visit = list => {
        for (const n of list ?? []) {
            if (n.nodeId === 'composite') composites++;
            if (n.nodeId === 'groupInput' || n.nodeId === 'groupInputB') groupNodes++;
            if (n.subgraph) visit(n.subgraph.nodeInstances);
        }
    };
    visit(nodes);
    const summary = renderGraphSummary(graph, refs);
    const lines = summary.split('\n');
    let compactSummary = lines.slice(0, MAX_NODE_LINES + 2).join('\n');
    if (lines.length > MAX_NODE_LINES + 2) compactSummary += `\n- ...${lines.length - MAX_NODE_LINES - 2} more graph lines; call get_current_graph for all nodes and wires`;
    return {
        nodeCount: nodes.length,
        wireCount: wires.length,
        composites,
        groupNodes,
        summary: compactSummary,
        refs: { nodeCount: refs.nodes.size, wireCount: refs.wires.size },
    };
}

export function summarizeSelection(graph, selection = {}) {
    if (!selection) return { selectedNodeRef: null, selectedWireRef: null, selectedNode: null, multiSelectedCount: 0 };
    const refs = buildRefTable(graph);
    const selectedInstanceId = selection.selectedInstanceId ?? null;
    const node = (graph?.nodeInstances ?? []).find(n => n.instanceId === selectedInstanceId) ?? null;
    const nodeRef = refs.nodeById.get(selectedInstanceId)?.ref ?? null;
    return {
        selectedNodeRef: nodeRef,
        selectedNode: node ? {
            ref: nodeRef,
            instanceId: node.instanceId,
            nodeId: node.nodeId,
            label: node.label ?? null,
            enabled: node.enabled !== false,
            params: { ...(node.params ?? {}) },
        } : null,
        selectedWireRef: refs.wireById.get(selection.selectedWireId)?.ref ?? null,
        multiSelectedCount: (selection.multiSelectedIds ?? []).length,
    };
}

export function summarizeTransport(transport = {}) {
    return {
        playing: !!transport.playing,
        playheadTick: transport.playheadTick ?? 0,
        bpm: transport.bpm ?? null,
        timeDiv: transport.timeDiv ?? null,
        totalDuration: transport.totalDuration ?? null,
        loop: !!transport.loop,
    };
}

export function summarizeLaunchpad(launchpad = null) {
    if (!launchpad || typeof launchpad !== 'object') return null;
    const active = launchpad.active ?? null;
    return {
        active: active ? {
            model: active.model ?? active.id ?? null,
            firmware: active.firmware ?? null,
            output: launchpad.active_endpoint ?? active.output ?? null,
        } : null,
        activeLost: !!launchpad.active_lost,
        deviceCount: Array.isArray(launchpad.devices) ? launchpad.devices.length : 0,
        overrides: launchpad.overrides ?? null,
    };
}

export function summarizeWorkspace(workspace = null) {
    if (!workspace || typeof workspace !== 'object') return null;
    const velocity = workspace.velocity ?? null;
    return {
        page: workspace.page ?? null,
        velocity: velocity ? {
            steps: velocity.steps ?? null,
            algorithm: velocity.algorithm ?? null,
            easing: velocity.easing ?? null,
            hslDir: velocity.hslDir ?? null,
            stopCount: Array.isArray(velocity.stops) ? velocity.stops.length : (velocity.stopCount ?? null),
            hueShift: velocity.hueShift ?? null,
            antiRepeat: velocity.antiRepeat ?? null,
            envelope: velocity.envelope ?? null,
            tint: velocity.tint ?? null,
        } : null,
    };
}

export function buildLiveContext({
    graph = { nodeInstances: [], wires: [] },
    selection = null,
    transport = {},
    engineContext = {},
    settings = {},
    workspace = null,
    provider = null,
    capabilities = null,
    validation = null,
    launchpad = null,
    version = null,
} = {}) {
    const palette = engineContext?.palette ?? [];
    const gradients = engineContext?.gradients;
    const gradientCount = gradients instanceof Map ? gradients.size : (Array.isArray(gradients) ? gradients.length : 0);
    const issues = segmentationSafeValidationIssues(validation);
    return {
        version: version ?? knowledgeVersion(),
        page: workspace?.page ?? null,
        provider: provider ?? capabilities?.provider ?? null,
        capabilities: capabilities ? {
            toolCalling: !!capabilities.toolCalling,
            toolMode: capabilities.toolMode ?? null,
            contextWindow: capabilities.contextWindow ?? 0,
        } : null,
        graph: summarizeGraph(graph),
        selection: summarizeSelection(graph, selection),
        validation: {
            valid: issues.length === 0,
            errorCount: issues.filter(i => i.severity === 'error').length,
            warningCount: issues.filter(i => i.severity !== 'error').length,
            issues,
        },
        transport: summarizeTransport(transport),
        devices: summarizeDevices(engineContext?.devices ?? []),
        paletteSize: Array.isArray(palette) ? palette.length : 0,
        gradientCount,
        settings: summarizeSettings(settings),
        workspace: summarizeWorkspace(workspace),
        launchpad: summarizeLaunchpad(launchpad),
    };
}

function segmentationSafeValidationIssues(validation) {
    const raw = Array.isArray(validation) ? validation : (validation?.issues ?? []);
    return raw.filter(i => i?.severity === 'error' || i?.severity === 'warning').slice(0, MAX_ISSUES).map(i => ({
        severity: i.severity,
        category: i.category ?? null,
        message: String(i.message ?? ''),
    }));
}

export function formatLiveContext(live, { includeGraph = true } = {}) {
    if (!live) return '';
    const lines = ['Live Aerolux application context (read-only snapshot from this run):'];
    lines.push(`- App version: ${live.version ?? 'unknown'}`);
    if (live.page) lines.push(`- Current page: ${live.page}`);
    if (live.provider) lines.push(`- Airbot provider: ${live.provider}${live.capabilities ? ` (tool calling: ${live.capabilities.toolCalling ? 'yes' : 'no'}, context window: ${live.capabilities.contextWindow || 'unknown'})` : ''}`);
    const g = live.graph;
    lines.push(`- Kinetic graph: ${g.nodeCount} node${g.nodeCount === 1 ? '' : 's'}, ${g.wireCount} wire${g.wireCount === 1 ? '' : 's'}, ${g.composites} composite${g.composites === 1 ? '' : 's'}`);
    const sel = live.selection;
    if (sel?.selectedNode) lines.push(`- Selection: ${sel.selectedNode.ref} ${sel.selectedNode.nodeId}${sel.selectedNode.label ? ` ("${sel.selectedNode.label}")` : ''}${sel.selectedNode.enabled ? '' : ' disabled'}`);
    else if (sel?.selectedWireRef) lines.push(`- Selection: wire ${sel.selectedWireRef}`);
    else lines.push('- Selection: none');
    const t = live.transport;
    lines.push(`- Transport: ${t.playing ? 'playing' : 'paused'} at tick ${t.playheadTick}/${t.totalDuration ?? 'unknown'}, ${t.bpm ?? '?'} BPM, ${t.timeDiv ?? '?'} ticks/beat, loop ${t.loop ? 'on' : 'off'}`);
    if (live.devices?.length) {
        const enabled = live.devices.filter(d => d.enabled).length;
        const connected = live.devices.filter(d => d.outputConnected).length;
        lines.push(`- Stage devices: ${live.devices.length} total, ${enabled} enabled, ${connected} with an output port`);
    } else {
        lines.push('- Stage devices: none');
    }
    lines.push(`- Palette entries: ${live.paletteSize}; registered gradients: ${live.gradientCount}`);
    const s = live.settings;
    if (s) {
        lines.push(`- Settings: theme ${s.themeMode}, motion ${s.motionTier}, locale ${s.localePreference}, default editor ${s.defaultEditor ?? 'ask'}, Velocity defaults ${s.velocitySteps} steps/${s.velocityAlgorithm}/${s.velocityEasing}, Kinetic defaults ${s.kineticBpm} BPM/${s.kineticTimeDiv} ticks per beat/${s.kineticDuration} ticks, sound ${s.soundEnabled ? 'on' : 'off'}, Launchpad overrides model=${s.launchpadModel ?? 'auto'} firmware=${s.launchpadFirmware ?? 'auto'}`);
    }
    if (live.workspace?.velocity) {
        const v = live.workspace.velocity;
        lines.push(`- Velocity editor: ${v.stopCount ?? '?'} stops, ${v.steps} steps, algorithm ${v.algorithm}, easing ${v.easing}, HSL ${v.hslDir}, hue shift ${v.hueShift}, anti-repeat ${v.antiRepeat ? 'on' : 'off'}`);
    }
    if (live.launchpad) {
        const lp = live.launchpad;
        lines.push(`- Launchpad device layer: ${lp.active ? `connected ${lp.active.model ?? 'device'}${lp.active.firmware ? ` (${lp.active.firmware})` : ''} on ${lp.active.output ?? 'unknown port'}` : 'no active connection'}${lp.activeLost ? ' (connection lost)' : ''}; ${lp.deviceCount} scanned device${lp.deviceCount === 1 ? '' : 's'}`);
    }
    const v = live.validation;
    lines.push(`- Validation: ${v.valid ? 'valid' : `${v.errorCount} error${v.errorCount === 1 ? '' : 's'}, ${v.warningCount} warning${v.warningCount === 1 ? '' : 's'}`}`);
    for (const issue of v.issues.slice(0, MAX_ISSUES)) lines.push(`  - [${issue.severity}] ${issue.message}`);
    if (includeGraph) lines.push('', g.summary);
    return lines.join('\n');
}

export function contextHighlights(live) {
    if (!live) return [];
    const out = [];
    if (live.validation?.errorCount) out.push(`${live.validation.errorCount} validation error(s) in the current graph`);
    if (live.selection?.selectedNode) out.push(`Selected node ${live.selection.selectedNode.ref} (${live.selection.selectedNode.nodeId})`);
    if (live.launchpad?.activeLost) out.push('Launchpad connection was lost');
    if (live.workspace?.page) out.push(`Current page: ${live.workspace.page}`);
    return out;
}
