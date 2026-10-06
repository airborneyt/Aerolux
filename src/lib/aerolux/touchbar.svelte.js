// src/lib/aerolux/touchbar.svelte.js
// Declarative Touch Bar spec. Rust owns popover drill-in, so there is no mode state here.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { router, navigate } from '../../stores/router.svelte.js';
import {
    kinetic, currentInstances, undoKinetic, redoKinetic, play, pause, stopAndRewind,
    nudgePlayhead, setLoop, setParam, addAutoPoint, pushKineticUndo,
} from '../../stores/kinetic.svelte.js';
import { editor } from '../../stores/velocity.svelte.js';
import { undo, redo, pushUndo } from '../../stores/velocityActions.svelte.js';
import { saveProject } from '../../stores/projects.svelte.js';
import { NODE_DEFS } from './kinetic/nodeRegistry.js';
import { sampleAutomationLane } from './kinetic/automation.js';
import { getSortedPalette, toHex } from './palette.js';

const EASINGS   = ['linear','easeIn','easeOut','sCurve','cubicIn','cubicOut','sineIn','sineOut','sineBoth','expoIn','expoOut','bounce','elastic'];
const ENVELOPES = ['none','fade_in','fade_out','fade_both','bell','valley'];
const SORTS     = [['original','Original'],['hue','Hue'],['sat','Sat'],['lum','Lum']];
const ALGOS     = ['rgb','lab','hsl','vivid','stepped'];
const PARAMS_PER_POPOVER = 3;

// Props that change in place (sent via touchbar_update). Everything else is "structure";
// a structure change rebuilds the bar, which closes any open popover.
const DYNAMIC = new Set(['label','image','active','enabled','selected','value','colors']);

// ids MUST be unique across the whole spec (duplicate ids make NSTouchBar throw)
const SPACE    = { type: 'space' };
const button   = (id, label, o = {}) => ({ type: 'button', id, label, ...o });
const picker   = (id, label, options, selected, o = {}) => ({ type: 'picker', id, label, options, selected, ...o });
const slider   = (id, label, min, max, value, width) => ({ type: 'slider', id, label, min, max, value, width });
const scrubber = (id, colors, selected, width) => ({ type: 'scrubber', id, colors, selected, width });
const popover  = (id, label, items, o = {}) => ({ type: 'popover', id, label, items, ...o });

const UNDO_REDO = () => [
    button('undo', '', { image: 'arrow.uturn.backward' }),
    button('redo', '', { image: 'arrow.uturn.forward' }),
];
const SAVE = () => button('save', 'Save', { image: 'square.and.arrow.down' });

// palette ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
let swatchOrder = [];   // scrubber index -> palette index
function paletteEntries() {
    const list = getSortedPalette(editor.palette, editor.sortMode, editor.swatchOrder) ?? editor.palette;
    const entries = list.map(e => (typeof e === 'number' ? editor.palette[e] : e)).filter(e => e && e.i !== 0);
    swatchOrder = entries.map(e => e.i);
    return entries.map(e => toHex(e.r, e.g, e.b));
}

// spec builders ––––––––––––––––––––––––––––––––––––––––––––––––––––
function velocityItems() {
    const stop = editor.stops.find(s => s.id === editor.selStop);
    const colors = paletteEntries();
    const stopIdx = swatchOrder.indexOf(stop?.ci);
    const tintIdx = swatchOrder.indexOf(editor.tint.ci);
    return [
        ...UNDO_REDO(), SPACE,
        popover('m.palette', 'Palette', [
            picker('sort', 'Sort', SORTS.map(s => s[1]), Math.max(0, SORTS.findIndex(s => s[0] === editor.sortMode))),
            scrubber('palette', colors, stopIdx, 560),
        ], { image: 'paintpalette' }),
        popover('m.algo', `Algo: ${editor.algorithm.toUpperCase()}`, [
            picker('algo', 'Algorithm', ALGOS.map(a => a.toUpperCase()), ALGOS.indexOf(editor.algorithm)),
            picker('dir', 'Direction', ['Shortest', 'Longest'], editor.hslDir === 'longest' ? 1 : 0,
                { enabled: editor.algorithm === 'hsl' }),   // always present: toggling enabled doesn't rebuild
        ]),
        popover('m.steps', `Steps: ${editor.steps}`, [
            slider('steps', 'Steps', 2, 16, editor.steps, 360),
            button('antiRepeat', 'Anti-repeat', { active: editor.antiRepeat }),
        ]),
        popover('m.curve', 'Curve', [
            picker('easing', `Ease: ${editor.easing}`, EASINGS, Math.max(0, EASINGS.indexOf(editor.easing)), { collapsed: true }),
            picker('env', `Env: ${editor.envelope.shape}`, ENVELOPES, Math.max(0, ENVELOPES.indexOf(editor.envelope.shape)), { collapsed: true }),
        ]),
        popover('m.tint', editor.tint.str > 0 ? 'Tint ●' : 'Tint', [
            slider('tintStr', 'Strength', 0, 100, editor.tint.str, 240),
            scrubber('tintColour', colors, tintIdx, 380),
            button('tintClear', 'Clear'),
        ]),
        SPACE, SAVE(),
    ];
}

const selectedInstance = () => currentInstances().find(n => n.instanceId === kinetic.selectedInstanceId) ?? null;
const numericParams = inst => Object.entries(NODE_DEFS[inst.nodeId]?.params ?? {}).filter(([, p]) =>
    ['knob', 'float', 'int'].includes(p.type) && Number.isFinite(p.min) && Number.isFinite(p.max));

function paramValue(inst, key) {
    const lane = inst.automation?.[key];
    return lane?.length ? sampleAutomationLane(lane, kinetic.transport.playheadTick, inst.params[key]) : inst.params[key];
}

function kineticItems() {
    const t = kinetic.transport;
    const inst = selectedInstance();
    const params = inst ? numericParams(inst) : [];
    const name = inst ? (inst.label || NODE_DEFS[inst.nodeId].label) : '';
    const chunks = [];
    for (let i = 0; i < params.length; i += PARAMS_PER_POPOVER) chunks.push(params.slice(i, i + PARAMS_PER_POPOVER));
    return [
        ...UNDO_REDO(), SPACE,
        button('back1', '', { image: 'backward.end.fill' }),
        button('stop',  '', { image: 'stop.fill' }),
        button('play',  '', { image: t.playing ? 'pause.fill' : 'play.fill', active: t.playing }),
        button('fwd1',  '', { image: 'forward.end.fill' }),
        button('loop',  '', { image: 'repeat', active: t.loop }),
        SPACE,
        ...chunks.map((c, i) => popover(`m.params.${i}`,
            chunks.length > 1 ? `${name} ${i + 1}/${chunks.length}` : name,
            c.map(([key, p]) => slider(`param:${key}`, p.label, p.min, p.max, paramValue(inst, key), 300)))),
        SPACE, SAVE(),
    ];
}

function itemsForPage() {
    if (router.page === 'velocity') return velocityItems();
    if (router.page === 'kinetic')  return kineticItems();
    if (router.page === 'home')     return [button('new', '✦ New'), button('open', 'Open', { image: 'folder' })];
    return [];
}

// actions ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
let lastGesture = 0;              // one undo entry per continuous drag, not one per event
function gesture(pushFn) {
    const now = performance.now();
    if (now - lastGesture > 500) pushFn();
    lastGesture = now;
}

function pickSwatch(id, index) {
    const ci = swatchOrder[index];
    if (ci == null) return;
    if (id === 'tintColour') {
        window.Aerolux.gradient.setTint({ ...editor.tint, ci, str: editor.tint.str || 50 });
        return;
    }
    const stop = editor.stops.find(s => s.id === editor.selStop);
    if (!stop) return;
    pushUndo();
    stop.ci = ci;
}

function setKineticParam(key, raw) {
    const inst = selectedInstance();
    if (!inst) return;
    const p = NODE_DEFS[inst.nodeId].params[key];
    const v = p.type === 'int' ? Math.round(raw) : raw;
    gesture(pushKineticUndo);
    if (inst.automation?.[key]?.length) addAutoPoint(inst.instanceId, key, kinetic.transport.playheadTick, v);
    else setParam(inst.instanceId, key, v);
}

function handle({ id, value, index }) {
    if (id === 'palette' || id === 'tintColour') return pickSwatch(id, index);
    if (id.startsWith('param:')) return setKineticParam(id.slice(6), value);
    switch (id) {
        case 'sort':       editor.sortMode = SORTS[index][0]; break;
        case 'algo':       window.Aerolux.gradient.setAlgorithm(ALGOS[index]); break;
        case 'dir':        window.Aerolux.gradient.setHslDir(index ? 'longest' : 'shortest'); break;
        case 'easing':     window.Aerolux.gradient.setEasing(EASINGS[index]); break;
        case 'env':        window.Aerolux.gradient.setEnvelope({ ...editor.envelope, shape: ENVELOPES[index] }); break;
        case 'steps':      gesture(pushUndo); editor.steps = Math.round(value); break;
        case 'tintStr':    gesture(pushUndo); editor.tint = { ...editor.tint, str: Math.round(value) }; break;
        case 'antiRepeat': window.Aerolux.gradient.setAntiRepeat(!editor.antiRepeat); break;
        case 'tintClear':  window.Aerolux.gradient.setTint({ ci: null, str: 0, fade: null }); break;
        case 'undo':       router.page === 'kinetic' ? undoKinetic() : undo(); break;
        case 'redo':       router.page === 'kinetic' ? redoKinetic() : redo(); break;
        case 'save':       saveProject(); break;
        case 'new':        navigate('home', 'newProject'); break;
        case 'open':       navigate('home', 'openProject'); break;
        case 'play':       kinetic.transport.playing ? pause() : play(); break;
        case 'stop':       stopAndRewind(); break;
        case 'back1':      nudgePlayhead(-kinetic.transport.timeDiv); break;
        case 'fwd1':       nudgePlayhead(kinetic.transport.timeDiv); break;
        case 'loop':       setLoop(!kinetic.transport.loop); break;
    }
}

// wiring ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––
export async function initTouchBar() {
    if (!(await invoke('touchbar_available').catch(() => false))) return;
    await listen('touchbar:action', e => handle(e.payload));

    $effect.root(() => {
        let lastKey = null;
        $effect(() => {
            const items = itemsForPage();
            const key = JSON.stringify(items, (k, v) => (DYNAMIC.has(k) ? undefined : v));
            if (key !== lastKey) {
                lastKey = key;
                invoke('touchbar_set', { items }).catch(console.warn);     // rebuild
            } else {
                invoke('touchbar_update', { items }).catch(console.warn);  // in place
            }
        });
    });
}