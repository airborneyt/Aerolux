// src/lib/aerolux/touchbar.svelte.js
// touchbar support for select macbooks
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { router, navigate } from '../../stores/router.svelte.js';
import {
    kinetic, kineticUndoState, currentInstances, undoKinetic, redoKinetic, play, pause, stopAndRewind,
    nudgePlayhead, setLoop, setParam, addAutoPoint, pushKineticUndo, addNode, duplicateNode,
    removeNode, toggleNode, openComposite, closeComposite, groupSelectionIntoComposite, bakeSelection, seekTo, setPrimaryDevice,
    updateDevice, selectNode, addDevice, removeDevice, reorderDeviceLayer,
} from '../../stores/kinetic.svelte.js';
import { touchbarSelection } from '../../stores/kineticUiSignals.svelte.js';
import { editor, sortStopsInPlace } from '../../stores/velocity.svelte.js';
import { undo, redo, pushUndo, undoState } from '../../stores/velocityActions.svelte.js';
import { saveProject, projects, newProject, openProject, loadRecentProject } from '../../stores/projects.svelte.js';
import { NODE_DEFS } from './kinetic/nodeRegistry.js';
import { sampleAutomationLane } from './kinetic/automation.js';
import { findNearestPaletteIndex } from './kinetic/paletteSnap.js';
import { toHex, toHSL, hslToRgb63 } from './velocity/palette.js';
import { showToast } from './toast.js';
import { ambience, ambienceUi, act as actAmbience, start as startAmbience, stop as stopAmbience, addLayer as addAmbienceLayer, setLayer as setAmbienceLayer, removeLayer as removeAmbienceLayer } from '../../stores/ambience.svelte.js';
import { settings } from '../../stores/settings.svelte.js';
import { setMode } from '../../stores/theme.svelte.js';
import { audio } from './audio/index.js';
import { bridge } from '../../stores/bridge.svelte.js';
import { noteEditor, splineEditor, stageEditor, closeNoteEditor, closeSplineEditor } from '../../stores/kineticUiSignals.svelte.js';
import { computeAutoPosition } from './kinetic/devicePlacement.js';
import { t } from '../../stores/locale.svelte.js';

const paramLabel = (p) => (p?.labelKey ? t(p.labelKey) : p?.label ?? '');
const defLabel = (d) => (d?.labelKey ? t(d.labelKey) : d?.label ?? '');
const optLabel = (o) => (o?.labelKey ? t(o.labelKey) : o?.label ?? '');

const EASINGS = ['linear','easeIn','easeOut','sCurve','cubicIn','cubicOut','sineIn','sineOut','sineBoth','expoIn','expoOut','bounce','elastic'];
const ENVELOPES = ['none','fade_in','fade_out','fade_both','bell','valley'];
const ALGOS = ['rgb','lab','hsl','vivid','stepped'];
const SLIDER_W = 280;
const FLUSH_MS = 80;
const button = (id, label, o = {}) => ({ type: 'button', id, label, ...o });
const picker = (id, label, options, selected, o = {}) => ({ type: 'picker', id, label, options, selected, ...o });
const slider = (id, label, min, max, value, width = SLIDER_W) => ({ type: 'slider', id, label, min, max, value, width });
const color = (id, label, value) => ({ type: 'color', id, label, value });
const segmented = (id, labels, selected, o = {}) => ({ type: 'segmented', id, labels, selected, ...o });
const popover = (id, label, items, o = {}) => ({ type: 'popover', id, label, items, ...o });

const hexOf = c => (c ? toHex(c.r, c.g, c.b) : '#000000');
const clamp01 = v => Math.min(1, Math.max(0, v));

// continuous controls: one undo entry at gesture begin, skipped while open

const openGestures = new Map();

function pushForPage() {
    return router.page === 'kinetic' ? pushKineticUndo : pushUndo;
}

function discrete(fn) {
    pushForPage()();
    fn();
}

function continuous(id, fn) {
    if (!openGestures.has(id)) pushForPage()();
    fn();
}

function onGesture({ id, phase }) {
    // playhead moves are transport
    if (id === 'seek' || id === 'kin:seek') return;
    if (phase === 'begin') {
        const push = pushForPage();
        openGestures.set(id, push);
        push();
    } else {
        openGestures.delete(id);
    }
}

function rgb63FromHex(hex) {
    const h = hex.replace('#', '');
    const c = i => Math.round((parseInt(h.slice(i, i + 2), 16) / 255) * 63);
    return [c(0), c(2), c(4)];
}

function nearestIndex(hex) {
    return findNearestPaletteIndex(rgb63FromHex(hex), editor.palette);
}

function selectedStop() {
    return editor.stops.find(s => s.id === editor.selStop) ?? null;
}

function sortedStops() {
    return [...editor.stops].sort((a, b) => a.pos - b.pos);
}

function paletteColour(ci) {
    return editor.palette[ci] ?? { r: 0, g: 0, b: 0 };
}

function addStop() {
    const stops = sortedStops();
    const s = selectedStop();
    if (!s) return;
    const i = stops.indexOf(s);
    const next = stops[i + 1];
    let pos = next ? (s.pos + next.pos) / 2 : (s.pos + 1) / 2;
    if (pos === s.pos) pos = clamp01(s.pos - 0.05);
    const ca = paletteColour(s.ci);
    const cb = next ? paletteColour(next.ci) : ca;
    const ci = findNearestPaletteIndex(
        [Math.round((ca.r + cb.r) / 2), Math.round((ca.g + cb.g) / 2), Math.round((ca.b + cb.b) / 2)],
        editor.palette
    );
    const id = editor.nextId;
    editor.nextId = id + 1;
    editor.stops = [...editor.stops, { id, pos, ci }];
    sortStopsInPlace();
    editor.selStop = id;
}

function deleteStop() {
    if (editor.stops.length <= 2) return;
    const stops = sortedStops();
    const i = stops.findIndex(s => s.id === editor.selStop);
    if (i < 0) return;
    const fallback = stops[i + 1] ?? stops[i - 1];
    editor.stops = editor.stops.filter(s => s.id !== editor.selStop);
    editor.selStop = fallback.id;
}

function reverseStops() {
    const keep = editor.selStop;
    editor.stops = editor.stops.map(s => ({ ...s, pos: 1 - s.pos })).sort((a, b) => a.pos - b.pos);
    editor.selStop = keep;
}

function invertStops() {
    editor.stops = editor.stops.map(st => {
        const c = paletteColour(st.ci);
        const hsl = toHSL(c.r, c.g, c.b);
        const rgb = hslToRgb63((hsl.h + 0.5) % 1, hsl.s, hsl.l);
        return { ...st, ci: findNearestPaletteIndex(rgb, editor.palette) };
    });
}

function randomiseStops() {
    const count = 2 + Math.floor(Math.random() * 7);
    let nextId = editor.nextId;
    const stops = Array.from({ length: count }, (_, i) => ({
        id: nextId++,
        pos: i === 0 ? 0 : i === count - 1 ? 1 : Math.random(),
        ci: 1 + Math.floor(Math.random() * (editor.palette.length - 1)),
    })).sort((a, b) => a.pos - b.pos);
    editor.nextId = nextId;
    editor.stops = stops;
    editor.selStop = stops[0].id;
}


function selectedInstance() {
    return currentInstances().find(n => n.instanceId === kinetic.selectedInstanceId) ?? null;
}

function paramValue(inst, key) {
    const lane = inst.automation?.[key];
    return lane?.length ? sampleAutomationLane(lane, kinetic.transport.playheadTick, inst.params[key]) : inst.params[key];
}

function clampParam(v, p) {
    if (!Number.isFinite(v)) return p.min;
    if (p.wrap) {
        const r = p.max - p.min;
        return ((((v - p.min) % r) + r) % r) + p.min;
    }
    return Math.min(p.max, Math.max(p.min, v));
}

function optionsFor(inst, key, p) {
    if (inst.nodeId === 'output' && key === 'target') {
        return [
            { value: 'canvas', label: t('touchbar.canvasAllDevices') },
            ...kinetic.devices.map(d => ({ value: d.id, label: `${d.instanceNo}${d.isPrimary ? t('touchbar.primarySuffix') : ''}` })),
        ];
    }
    return p.options ?? [];
}

function writeNode(inst, key, v) {
    if (inst.automation?.[key]?.length) addAutoPoint(inst.instanceId, key, kinetic.transport.playheadTick, v);
    else setParam(inst.instanceId, key, v);
}

function defaultParams(def) {
    return Object.fromEntries(Object.entries(def.params).map(([k, p]) => [k, p.default]));
}


function paramSlider(inst, key, p) {
    const v = clampParam(paramValue(inst, key), p);
    const d = p.decimals ?? (p.type === 'int' ? 0 : 2);
    const animated = inst.automation?.[key]?.length ? '◆ ' : '';
    const unit = p.unit ? ` ${p.unit}` : '';
    return slider(`param:${key}`, `${animated}${paramLabel(p)} ${v.toFixed(d)}${unit}`, p.min, p.max, v);
}

function groupSelected(bake) {
    const ids = touchbarSelection.ids.filter(id => currentInstances().some(n => n.instanceId === id));
    if (ids.length < 2) {
        showToast(t('touchbar.selectTwoOrMore'), 'info', 2500);
        return;
    }
    const engineContext = { palette: editor.palette, devices: kinetic.devices };
    const res = bake
        ? bakeSelection(ids, null, engineContext, {})
        : groupSelectionIntoComposite(ids, null);
    if (!res.ok) {
        showToast(res.reason ?? t('touchbar.couldNotGroup'), 'error', 4000);
        return;
    }
    touchbarSelection.ids = [];
    selectNode(res.composite.instanceId);
}

const homeUi = $state({ recentIndex: 0 });

function recentProjects() {
    return [...projects.recents].sort((a, b) => (b.pinned === a.pinned ? (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0) : b.pinned - a.pinned)).slice(0, 8);
}

function homeSurface() {
    const recent = recentProjects();
    const recentIndex = Math.min(homeUi.recentIndex, Math.max(0, recent.length - 1));
    return [
        button('home:new', t('touchbar.new'), { image: 'plus' }),
        button('home:open', t('common.open'), { image: 'folder' }),
        picker('home:recent', t('touchbar.recent'), recent.length ? recent.map(p => p.name) : [t('touchbar.noRecentProjects')], recentIndex, { enabled: recent.length > 0, collapsed: true }),
        button('home:newVelocity', t('nav.velocity'), { image: 'slider.horizontal.3' }),
        button('home:newKinetic', t('nav.kinetic'), { image: 'waveform.path' }),
    ];
}

function handleHome(id, ev) {
    switch (id) {
        case 'home:new': return navigate('home', 'newProject');
        case 'home:open': return openProject();
        case 'home:recent': {
            const recent = recentProjects();
            homeUi.recentIndex = ev.index;
            const project = recent[ev.index];
            if (project) return loadRecentProject(project.path);
            return;
        }
        case 'home:newVelocity': newProject('velocity'); return navigate('velocity');
        case 'home:newKinetic': newProject('kinetic'); return navigate('kinetic');
    }
}

function velocitySurface() {
    const stops = sortedStops();
    const stopIndex = Math.max(0, stops.findIndex(s => s.id === editor.selStop));
    const stop = stops[stopIndex] ?? null;
    return [
        segmented('vel:history', [], -1, {
            images: ['arrow.uturn.backward', 'arrow.uturn.forward'],
            momentary: true,
            enabled: undoState.canUndo || undoState.canRedo,
        }),
        picker('vel:stop', t('touchbar.selectedStop'), stops.map((_, i) => t('touchbar.stopN', { n: i + 1 })), stopIndex, { collapsed: true }),
        popover('vel:stops', t('touchbar.stops'), [
            slider('vel:position', t('touchbar.position'), 0, 100, stop ? stop.pos * 100 : 0, 200),
            color('vel:colour', t('touchbar.colour'), hexOf(stop ? paletteColour(stop.ci) : null)),
            button('vel:addStop', t('touchbar.addStop'), { image: 'plus' }),
            button('vel:removeStop', t('touchbar.removeStop'), { image: 'minus', enabled: stops.length > 2 }),
        ], { image: 'point.3.connected.trianglepath.dotted' }),
        popover('vel:gradient', t('touchbar.gradient'), [
            segmented('vel:algorithm', ALGOS.map(x => t(`touchbar.algo.${x}`)), Math.max(0, ALGOS.indexOf(editor.algorithm))),
            slider('vel:steps', t('touchbar.steps'), 2, 32, editor.steps, 200),
            button('vel:easing', t('touchbar.easing', { value: t(`touchbar.easing.${editor.easing}`) }), { image: 'arrow.trianglehead.2.clockwise.rotate.90' }),
            button('vel:envelope', t('touchbar.envelope', { value: t(`touchbar.envelope.${editor.envelope.shape}`) }), { image: 'waveform.path' }),
            button('vel:antiRepeat', t('touchbar.avoidRepeatedValues'), { active: editor.antiRepeat }),
            ...(editor.algorithm === 'hsl' ? [button('vel:hslDirection', t('touchbar.hueDirection', { value: t(editor.hslDir === 'longest' ? 'touchbar.longest' : 'touchbar.shortest') }), { image: 'arrow.left.and.right' })] : []),
        ], { image: 'slider.horizontal.3' }),
        popover('vel:actions', t('touchbar.gradientActions'), [
            button('vel:reverse', t('touchbar.reverse'), { image: 'arrow.left.arrow.right' }),
            button('vel:invert', t('touchbar.invertHues'), { image: 'circle.lefthalf.filled' }),
            button('vel:randomise', t('touchbar.randomise'), { image: 'shuffle' }),
            button('vel:save', t('touchbar.saveProject'), { image: 'square.and.arrow.down' }),
        ], { image: 'ellipsis.circle' }),
    ];
}

function handleVelocitySurface(id, ev) {
    const stops = sortedStops();
    const selected = selectedStop();
    switch (id) {
        case 'vel:history': ev.index === 0 ? undo() : redo(); return;
        case 'vel:stop': editor.selStop = stops[ev.index]?.id ?? editor.selStop; return;
        case 'vel:position': return continuous(id, () => { if (selected) { selected.pos = clamp01(ev.value / 100); sortStopsInPlace(); } });
        case 'vel:colour': return continuous(id, () => { if (selected) selected.ci = nearestIndex(ev.hex); });
        case 'vel:addStop': return discrete(addStop);
        case 'vel:removeStop': return discrete(deleteStop);
        case 'vel:algorithm': return discrete(() => { editor.algorithm = ALGOS[ev.index] ?? editor.algorithm; });
        case 'vel:steps': return continuous(id, () => { editor.steps = Math.round(ev.value); });
        case 'vel:easing': return discrete(() => { editor.easing = EASINGS[(EASINGS.indexOf(editor.easing) + 1) % EASINGS.length]; });
        case 'vel:envelope': return discrete(() => { editor.envelope = { ...editor.envelope, shape: ENVELOPES[(ENVELOPES.indexOf(editor.envelope.shape) + 1) % ENVELOPES.length] }; });
        case 'vel:antiRepeat': return discrete(() => { editor.antiRepeat = !editor.antiRepeat; });
        case 'vel:hslDirection': return discrete(() => { editor.hslDir = editor.hslDir === 'longest' ? 'shortest' : 'longest'; });
        case 'vel:reverse': return discrete(reverseStops);
        case 'vel:invert': return discrete(invertStops);
        case 'vel:randomise': return discrete(randomiseStops);
        case 'vel:save': return saveProject();
    }
}

function kineticNodeOptions() {
    return Object.values(NODE_DEFS).filter(def => !def.internal);
}

function kineticSurface() {
    if (stageEditor.open) return stageSurface();
    if (noteEditor.open) return noteSurface();
    if (splineEditor.open) return splineSurface();
    const transport = kinetic.transport;
    const instance = selectedInstance();
    const node = instance ? NODE_DEFS[instance.nodeId] : null;
    const params = node ? Object.entries(node.params) : [];
    const numericParams = params.filter(([, p]) => ['knob', 'float', 'int'].includes(p.type) && Number.isFinite(p.min) && Number.isFinite(p.max)).slice(0, 2);
    const toggleParams = params.filter(([, p]) => p.type === 'toggle').slice(0, 2);
    const choiceParams = params.filter(([, p]) => p.type === 'select').slice(0, 1);
    const selectionCount = touchbarSelection.ids.length;
    const primary = kinetic.devices.find(device => device.isPrimary) ?? kinetic.devices[0];
    const nodeOptions = kineticNodeOptions();
    return [
        segmented('kin:history', [], -1, {
            images: ['arrow.uturn.backward', 'arrow.uturn.forward'],
            momentary: true,
            enabled: kineticUndoState.canUndo || kineticUndoState.canRedo,
        }),
        segmented('kin:transport', [], -1, {
            images: ['backward.end.fill', transport.playing ? 'pause.fill' : 'play.fill', 'stop.fill', 'forward.end.fill'],
            momentary: true,
        }),
        button('kin:loop', t('touchbar.loop'), { image: 'repeat', active: transport.loop }),
        slider('kin:seek', t('touchbar.playhead'), 0, transport.totalDuration, transport.playheadTick, 220),
        popover('kin:edit', instance?.label || defLabel(node) || t('touchbar.node'), [
            ...(instance ? [button('kin:bypass', instance.enabled ? t('touchbar.bypassNode') : t('touchbar.enableNode'), { image: instance.enabled ? 'eye.slash' : 'eye', active: !instance.enabled })] : []),
            ...numericParams.map(([key, p]) => paramSlider(instance, key, p)),
            ...toggleParams.map(([key, p]) => button(`kin:toggle:${key}`, paramLabel(p), { active: !!instance.params[key] })),
            ...choiceParams.map(([key, p]) => {
                const choices = optionsFor(instance, key, p);
                const selected = Math.max(0, choices.findIndex(option => option.value === instance.params[key]));
                const current = optLabel(choices[selected]) || t('touchbar.select');
                return button(`kin:choice:${key}`, `${paramLabel(p)}: ${current}`, { image: 'arrow.trianglehead.2.clockwise.rotate.90' });
            }),
            ...(instance ? [button('kin:duplicate', t('common.duplicate'), { image: 'plus.square.on.square' }), button('kin:delete', t('common.delete'), { image: 'trash' })] : [button('kin:noSelection', t('touchbar.selectNodeToEdit'), { enabled: false })]),
            ...(instance?.nodeId === 'composite' ? [button('kin:openComposite', t('touchbar.openGroup'), { image: 'arrow.down.right.square' })] : []),
            ...(kinetic.graphPath.length ? [button('kin:parent', t('touchbar.parentGraph'), { image: 'arrow.up.left' })] : []),
        ], { image: 'slider.horizontal.3' }),
        picker('kin:node', t('touchbar.addNode'), nodeOptions.length ? nodeOptions.map(def => `${t('kinetic.category.' + def.category)} · ${defLabel(def)}`) : [t('touchbar.noNodes')], 0, { collapsed: true, enabled: nodeOptions.length > 0 }),
        ...(selectionCount > 1 ? [popover('kin:selection', t('touchbar.nodesCount', { count: selectionCount }), [
            button('kin:group', t('touchbar.groupSelection'), { image: 'square.stack.3d.up' }),
            button('kin:bakeSelection', t('touchbar.groupAndBake'), { image: 'cube' }),
        ], { image: 'square.stack' })] : []),
        picker('kin:primary', t('touchbar.primaryDevice'), kinetic.devices.length ? kinetic.devices.map(device => device.instanceNo) : [t('touchbar.noDevices')], Math.max(0, kinetic.devices.indexOf(primary)), { collapsed: true, enabled: kinetic.devices.length > 0 }),
        popover('kin:output', primary?.instanceNo ?? t('touchbar.outputs'), [
            button('kin:deviceEnabled', primary?.enabled ? t('touchbar.disableOutput') : t('touchbar.enableOutput'), { active: !!primary?.enabled, enabled: !!primary }),
            button('kin:save', t('touchbar.saveProject'), { image: 'square.and.arrow.down' }),
            button('kin:export', t('touchbar.exportMidi'), { image: 'square.and.arrow.up', enabled: kinetic.devices.some(device => device.enabled) }),
            button('kin:sendLive', t('touchbar.sendToLive'), { image: 'waveform.path', enabled: bridge.connected && kinetic.devices.some(device => device.enabled) }),
            button('kin:stage', t('touchbar.arrangeStage'), { image: 'square.grid.2x2' }),
        ], { image: 'rectangle.on.rectangle' }),
    ];
}

function stageSurface() {
    const devices = kinetic.devices;
    const activeId = devices.some(device => device.id === stageEditor.deviceId)
        ? stageEditor.deviceId
        : (devices.find(device => device.isPrimary) ?? devices[0])?.id;
    const activeIndex = Math.max(0, devices.findIndex(device => device.id === activeId));
    const active = devices[activeIndex] ?? null;
    return [
        picker('stage:device', t('touchbar.stageDevice'), devices.length ? devices.map(device => device.instanceNo) : [t('touchbar.noDevices')], activeIndex, { collapsed: true, enabled: devices.length > 0 }),
        button('stage:primary', active?.isPrimary ? t('touchbar.primaryDevice') : t('touchbar.makePrimary'), { image: 'star.fill', active: !!active?.isPrimary, enabled: !!active }),
        button('stage:enabled', active?.enabled ? t('touchbar.disableOutput') : t('touchbar.enableOutput'), { image: active?.enabled ? 'lightbulb.slash' : 'lightbulb', active: !!active?.enabled, enabled: !!active }),
        button('stage:rotate', t('touchbar.rotate90'), { image: 'rotate.right', enabled: !!active }),
        button('stage:forward', t('touchbar.bringForward'), { image: 'square.3.layers.3d', enabled: !!active }),
        button('stage:backward', t('touchbar.sendBackward'), { image: 'square.3.layers.3d.down', enabled: !!active }),
        button('stage:add', t('touchbar.addDevice'), { image: 'plus' }),
        button('stage:remove', t('touchbar.removeDevice'), { image: 'trash', enabled: devices.length > 1 && !!active }),
        button('stage:close', t('common.done'), { image: 'checkmark' }),
    ];
}

function noteSurface() {
    return [
        segmented('note:history', [], -1, { images: ['arrow.uturn.backward', 'arrow.uturn.forward'], momentary: true }),
        segmented('note:transport', [], -1, { images: ['backward.end.fill', kinetic.transport.playing ? 'pause.fill' : 'play.fill', 'stop.fill', 'forward.end.fill'], momentary: true }),
        slider('note:seek', t('touchbar.playhead'), 0, kinetic.transport.totalDuration, kinetic.transport.playheadTick, 200),
        button('note:record', noteEditor.recordArmed ? t('touchbar.recordingArmed') : t('touchbar.armRecording'), { image: 'record.circle', active: noteEditor.recordArmed }),
        button('note:fit', t('touchbar.fitNotes'), { image: 'arrow.up.left.and.arrow.down.right' }),
        button('note:import', t('touchbar.importMidi'), { image: 'square.and.arrow.down' }),
        button('note:close', t('touchbar.closeNoteEditor'), { image: 'xmark' }),
    ];
}

function splineSurface() {
    const instance = currentInstances().find(item => item.instanceId === splineEditor.instanceId);
    const spline = instance?.params?.spline;
    return [
        button('spline:close', t('touchbar.closeSplineEditor'), { image: 'xmark' }),
        button('spline:curve', t('touchbar.curve', { value: t('touchbar.curveType.' + (spline?.curveType ?? 'linear')) }), { image: 'arrow.trianglehead.2.clockwise.rotate.90', enabled: !!spline }),
        button('spline:closed', spline?.closed ? t('touchbar.openCurve') : t('touchbar.closeCurve'), { image: spline?.closed ? 'point.topleft.down.to.point.bottomright.curvepath' : 'point.bottomleft.forward.to.point.topright.scurvepath', active: !!spline?.closed, enabled: !!spline }),
        slider('spline:resolution', t('touchbar.resolution'), 2, 60, spline?.resolution ?? 12, 180),
        slider('spline:feather', t('touchbar.feather'), 0, 2, spline?.feather ?? 0, 180),
    ];
}

function handleKineticSurface(id, ev) {
    if (stageEditor.open) return handleStage(id, ev);
    if (noteEditor.open) return handleNote(id, ev);
    if (splineEditor.open) return handleSpline(id, ev);
    const instance = selectedInstance();
    switch (id) {
        case 'kin:history': ev.index === 0 ? undoKinetic() : redoKinetic(); return;
        case 'kin:transport':
            if (ev.index === 0) nudgePlayhead(-kinetic.transport.timeDiv);
            else if (ev.index === 1) kinetic.transport.playing ? pause() : play();
            else if (ev.index === 2) stopAndRewind();
            else if (ev.index === 3) nudgePlayhead(kinetic.transport.timeDiv);
            return;
        case 'kin:loop': setLoop(!kinetic.transport.loop); return;
        case 'kin:seek': return seekTo(ev.value);
        case 'kin:node': {
            const def = kineticNodeOptions()[ev.index];
            if (def) addNode(def.id, defaultParams(def));
            return;
        }
        case 'kin:primary': {
            const device = kinetic.devices[ev.index];
            if (device) setPrimaryDevice(device.id);
            return;
        }
        case 'kin:deviceEnabled': {
            const device = kinetic.devices.find(item => item.isPrimary) ?? kinetic.devices[0];
            if (device) discrete(() => updateDevice(device.id, { enabled: !device.enabled }));
            return;
        }
        case 'kin:save': return saveProject();
        case 'kin:export': return window.dispatchEvent(new CustomEvent('aerolux:kinetic:export'));
        case 'kin:sendLive': return window.dispatchEvent(new CustomEvent('aerolux:kinetic:send-live'));
        case 'kin:stage': return window.dispatchEvent(new CustomEvent('aerolux:kinetic:stage'));
        case 'kin:parent': return closeComposite();
        case 'kin:bypass': if (instance) return toggleNode(instance.instanceId); return;
        case 'kin:duplicate': if (instance) return duplicateNode(instance.instanceId); return;
        case 'kin:delete': if (instance) return removeNode(instance.instanceId); return;
        case 'kin:openComposite': if (instance) return openComposite(instance.instanceId); return;
        case 'kin:group': return groupSelected(false);
        case 'kin:bakeSelection': return groupSelected(true);
    }
    if (id.startsWith('kin:toggle:') && instance) {
        const key = id.slice('kin:toggle:'.length);
        return discrete(() => setParam(instance.instanceId, key, !instance.params[key]));
    }
    if (id.startsWith('kin:choice:') && instance) {
        const key = id.slice('kin:choice:'.length);
        const param = NODE_DEFS[instance.nodeId]?.params[key];
        const options = param ? optionsFor(instance, key, param) : [];
        if (options.length) {
            const index = options.findIndex(option => option.value === instance.params[key]);
            const option = options[(index + 1) % options.length];
            return discrete(() => setParam(instance.instanceId, key, option.value));
        }
        return;
    }
    if (id.startsWith('param:') && instance) {
        const key = id.slice(6);
        const param = NODE_DEFS[instance.nodeId]?.params[key];
        if (!param) return;
        return continuous(id, () => writeNode(instance, key, param.type === 'int' ? Math.round(ev.value) : ev.value));
    }
}

function handleStage(id, ev) {
    const device = kinetic.devices.find(item => item.id === stageEditor.deviceId)
        ?? kinetic.devices.find(item => item.isPrimary) ?? kinetic.devices[0];
    switch (id) {
        case 'stage:device': stageEditor.deviceId = kinetic.devices[ev.index]?.id ?? null; return;
        case 'stage:primary': if (device) return setPrimaryDevice(device.id); return;
        case 'stage:enabled': if (device) return discrete(() => updateDevice(device.id, { enabled: !device.enabled })); return;
        case 'stage:rotate': if (device) { pushKineticUndo(); return updateDevice(device.id, { rotation: ((device.rotation + 90) % 360 + 360) % 360 }); } return;
        case 'stage:forward': if (device) return reorderDeviceLayer(device.id, 'front'); return;
        case 'stage:backward': if (device) return reorderDeviceLayer(device.id, 'back'); return;
        case 'stage:add': {
            const added = addDevice({ position: computeAutoPosition(kinetic.devices, { newRotation: 0 }), rotation: 0 });
            stageEditor.deviceId = added?.id ?? null;
            return;
        }
        case 'stage:remove':
            if (device && kinetic.devices.length > 1) {
                const index = kinetic.devices.indexOf(device);
                removeDevice(device.id);
                stageEditor.deviceId = kinetic.devices[Math.min(index, kinetic.devices.length - 1)]?.id ?? null;
            }
            return;
        case 'stage:close': stageEditor.open = false; return;
    }
}

function handleNote(id, ev) {
    switch (id) {
        case 'note:history': ev.index === 0 ? undoKinetic() : redoKinetic(); return;
        case 'note:transport':
            if (ev.index === 0) nudgePlayhead(-kinetic.transport.timeDiv);
            else if (ev.index === 1) kinetic.transport.playing ? pause() : play();
            else if (ev.index === 2) stopAndRewind();
            else if (ev.index === 3) nudgePlayhead(kinetic.transport.timeDiv);
            return;
        case 'note:seek': return seekTo(ev.value);
        case 'note:record': noteEditor.recordArmed = !noteEditor.recordArmed; return;
        case 'note:fit': return window.dispatchEvent(new CustomEvent('aerolux:note:fit'));
        case 'note:import': return window.dispatchEvent(new CustomEvent('aerolux:note:import'));
        case 'note:close': return closeNoteEditor();
    }
}

function handleSpline(id, ev) {
    if (id === 'spline:close') return closeSplineEditor();
    const instance = currentInstances().find(item => item.instanceId === splineEditor.instanceId);
    if (!instance) return;
    const spline = instance.params.spline;
    switch (id) {
        case 'spline:curve': {
            const types = ['linear', 'catmullRom', 'cardinal', 'bezier', 'bspline'];
            const index = Math.max(0, types.indexOf(spline.curveType));
            pushKineticUndo();
            return setParam(instance.instanceId, 'spline', { ...spline, curveType: types[(index + 1) % types.length] });
        }
        case 'spline:closed':
            pushKineticUndo();
            return setParam(instance.instanceId, 'spline', { ...spline, closed: !spline.closed });
        case 'spline:resolution': return continuous(id, () => setParam(instance.instanceId, 'spline', { ...spline, resolution: Math.round(ev.value) }));
        case 'spline:feather': return continuous(id, () => setParam(instance.instanceId, 'spline', { ...spline, feather: ev.value }));
    }
}

function ambienceItems() {
    const layer = ambience.layers.find(l => l.id === ambience.selectedLayer) ?? null;
    const modes = ambience.modes;
    const selectedMode = Math.min(Math.max(0, ambienceAddMode), Math.max(0, modes.length - 1));
    return [
        button('amb:transport', ambience.state === 'running' ? t('touchbar.stop') : t('touchbar.start'), {
            image: ambience.state === 'running' ? 'stop.fill' : 'play.fill',
            enabled: ambience.state === 'stopping' ? false : ambience.state === 'running' || (!ambienceUi.busy && ambience.devices.some(d => !d.owner || d.owner === 'ambience')),
        }),
        picker('amb:selectLayer', t('touchbar.layer'), ambience.layers.length ? ambience.layers.map(l => l.label) : [t('touchbar.noLayers')], Math.max(0, ambience.layers.findIndex(l => l.id === ambience.selectedLayer)), { enabled: ambience.layers.length > 0, collapsed: true }),
        picker('amb:addMode', t('touchbar.newLayerType'), modes.length ? modes.map(m => (m.labelKey ? t(m.labelKey) : m.label)) : [t('touchbar.noLayerTypes')], selectedMode, { enabled: modes.length > 0 && !ambienceUi.busy, collapsed: true }),
        button('amb:addLayer', t('touchbar.addLayer'), { image: 'plus', enabled: modes.length > 0 && !ambienceUi.busy }),
        popover('amb:layerActions', layer?.label ?? t('touchbar.layerActions'), [
            button('amb:layerEnabled', layer?.enabled ? t('touchbar.disableLayer') : t('touchbar.enableLayer'), { image: layer?.enabled ? 'eye.slash' : 'eye', enabled: !!layer && !ambienceUi.busy, active: !!layer?.enabled }),
            button('amb:removeLayer', t('touchbar.removeLayer'), { image: 'trash', enabled: !!layer && ambience.layers.length > 1 && !ambienceUi.busy }),
        ], { image: 'square.3.layers.3d' }),
    ];
}

let ambienceAddMode = 0;
function handleAmbience(id, ev) {
    const layer = ambience.layers.find(l => l.id === ambience.selectedLayer) ?? null;
    switch (id) {
        case 'amb:transport':
            return ambience.state === 'running' ? actAmbience(() => stopAmbience()) : actAmbience(async () => {
                const ids = ambience.devices.filter(d => !d.owner || d.owner === 'ambience').map(d => d.id);
                if (!ids.length) throw new Error(t('touchbar.attachDeviceFirst'));
                const result = await startAmbience(ids);
                if (result.skipped.length) showToast(t('touchbar.devicesBusy', { count: result.skipped.length }), 'warning', 2600);
            });
        case 'amb:selectLayer': ambience.selectedLayer = ambience.layers[ev.index]?.id ?? null; return;
        case 'amb:addMode': ambienceAddMode = ev.index; return;
        case 'amb:addLayer': {
            const mode = ambience.modes[ambienceAddMode] ?? ambience.modes[0];
            if (mode) return actAmbience(() => addAmbienceLayer(mode.id));
            return;
        }
        case 'amb:layerEnabled':
            if (layer) return actAmbience(() => setAmbienceLayer(layer.id, 'enabled', !layer.enabled));
            return;
        case 'amb:removeLayer':
            if (layer && ambience.layers.length > 1) return actAmbience(() => removeAmbienceLayer(layer.id));
            return;
    }
}

function settingsItems() {
    const modes = ['system', 'light', 'dark'];
    return [
        picker('settings:appearance', t('touchbar.appearance'), [t('touchbar.appearanceSystem'), t('touchbar.appearanceLight'), t('touchbar.appearanceDark')], Math.max(0, modes.indexOf(settings.theme.mode))),
        button('settings:sound', settings.sound.enabled ? t('touchbar.soundOn') : t('touchbar.soundOff'), {
            image: settings.sound.enabled ? 'speaker.wave.2.fill' : 'speaker.slash.fill',
            active: settings.sound.enabled,
        }),
        button('settings:home', t('nav.home'), { image: 'house' }),
    ];
}

function handleSettings(id, ev) {
    if (id === 'settings:appearance') return setMode(['system', 'light', 'dark'][ev.index] ?? 'system');
    if (id === 'settings:sound') {
        const enabled = !settings.sound.enabled;
        return audio.setEnabled(enabled);
    }
    if (id === 'settings:home') return navigate('home');
}

function handle(ev) {
    if (router.page === 'home') return handleHome(ev.id, ev);
    if (router.page === 'velocity') return handleVelocitySurface(ev.id, ev);
    if (router.page === 'kinetic') return handleKineticSurface(ev.id, ev);
    if (router.page === 'ambience') return handleAmbience(ev.id, ev);
    if (router.page === 'settings') return handleSettings(ev.id, ev);
}


function buildItems() {
    if (router.page === 'velocity') return velocitySurface();
    if (router.page === 'kinetic') return kineticSurface();
    if (router.page === 'home') return homeSurface();
    if (router.page === 'ambience') return ambienceItems();
    if (router.page === 'settings') return settingsItems();
    return [];
}

let latest = [];
let lastShape = null;
let lastPayload = null;
let timer = null;

// structure: anything that changes what Rust must build (ids, nesting, counts, slider range)
function shape(items) {
    return items.map(it => {
        switch (it.type) {
            case 'space': return `space:${it.size ?? ''}`;
            case 'popover': return { id: it.id, c: shape(it.items) };
            case 'picker': return { id: it.id, options: it.options };
            case 'segmented': return { id: it.id, labels: it.labels, images: it.images };
            case 'slider': return { id: it.id, min: it.min, max: it.max };
            case 'scrubber': return { id: it.id, n: it.colors.length };
            default: return it.id;
        }
    });
}

function flush() {
    timer = null;
    const sh = JSON.stringify(shape(latest));
    const payload = JSON.stringify(latest);
    if (sh !== lastShape) {
        lastShape = sh;
        lastPayload = payload;
        invoke('touchbar_set', { items: latest }).catch(console.warn);
    } else if (payload !== lastPayload) {
        lastPayload = payload;
        invoke('touchbar_update', { items: latest }).catch(console.warn);
    }
}

function schedule() {
    if (timer == null) timer = setTimeout(flush, FLUSH_MS);
}

export async function initTouchBar() {
    if (!(await invoke('touchbar_available').catch(() => false))) return;
    await listen('touchbar:gesture', e => onGesture(e.payload));
    await listen('touchbar:action', e => handle(e.payload));
    $effect.root(() => {
        $effect(() => {
            latest = buildItems();
            schedule();
        });
    });
}
