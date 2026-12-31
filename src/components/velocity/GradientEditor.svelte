<!-- src/components/velocity/GradientEditor.svelte -->
<script>
import { trackImpressionsEvent } from '../../lib/aerolux/impressions/index.js';
import { onMount, onDestroy } from 'svelte';
import { editor, gradResult, repeatSteps, sortStopsInPlace } from '../../stores/velocity.svelte.js';
import { pushUndo, undoState } from '../../stores/velocityActions.svelte.js';
import { initRepeatPanel } from '../../lib/aerolux/velocity/repeat-panel.js';
import { findNearest, lerpRgb } from '../../lib/aerolux/velocity/gradient.js';
import { toHSL, hslToRgb63 } from '../../lib/aerolux/velocity/palette.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { rgbToLab } from '../../lib/aerolux/velocity/palette.js';
import { hapticSnap } from '../../lib/aerolux/haptics.js';
import { t } from '../../stores/locale.svelte.js';
import GradientTrack from './GradientTrack.svelte';

const canUndo = $derived(undoState.canUndo);
const canRedo = $derived(undoState.canRedo);

const gr      = $derived(gradResult());
const repeats = $derived(repeatSteps());

let { onUndo, onRedo } = $props();

let dragging = null;
let lastSnapPoint = null;
let disposeRepeatPanel = () => {};

let prevAntiRepeat = editor.antiRepeat;
$effect(() => {
    if (editor.antiRepeat !== prevAntiRepeat) {
        showToast(
            editor.antiRepeat ? t('toasts.velocity.antiRepeatOn') : t('toasts.velocity.antiRepeatOff'),
            'info', 1500
        );
        prevAntiRepeat = editor.antiRepeat;
    }
});

onMount(() => {
    disposeRepeatPanel = initRepeatPanel({
        getPalette:     () => editor.palette,
        getLabCache:    () => {
            if (!editor.paletteLabCache) {
                editor.paletteLabCache = editor.palette.map(c =>
                    rgbToLab(c.r, c.g, c.b)
                );
            }
            return editor.paletteLabCache;
        },
        getEditorState: () => ({
            stops:      JSON.parse(JSON.stringify(editor.stops)),
            algorithm:  editor.algorithm,
            easing:     editor.easing,
            hslDir:     editor.hslDir,
            steps:      editor.steps,
            hueShift:   editor.hueShift,
            tint:       { ...editor.tint },
            envelope:   { ...editor.envelope },
            antiRepeat: editor.antiRepeat,
        }),
        setAlgorithm: (a) => { editor.algorithm = a; },
        setSteps:     (n) => { editor.steps = n; },
        getGradResult:     () => gradResult(),
        pushUndo,
        updateUndoButtons: () => {},
        syncUiToState:     () => {},
        renderAll:         () => {},
        showToast,
    });
    const onMousemove = (e) => {
    if (!dragging) return;
    const rawPos = Math.max(0, Math.min(1, (e.clientX - dragging.rect.left) / dragging.rect.width));
    let pos = rawPos;
    if (e.shiftKey) {
        const snapStep = 0.05;
        pos = Math.round(rawPos / snapStep) * snapStep;
        const snapPoint = Math.round(pos * 100);
        if (snapPoint !== lastSnapPoint) {
            hapticSnap();
            lastSnapPoint = snapPoint;
        }
    } else {
        lastSnapPoint = null;
    }
    const stop = editor.stops.find(s => s.id === dragging.id);
    if (stop) {
        stop.pos = pos;
    }
    sortStopsInPlace();
};
    const onMouseup = () => { dragging = null; };
    document.addEventListener('mousemove', onMousemove);
    document.addEventListener('mouseup',   onMouseup);
    return () => {
        disposeRepeatPanel();
        document.removeEventListener('mousemove', onMousemove);
        document.removeEventListener('mouseup',   onMouseup);
    };    
});

function onTrackMousedown(e) {
    const mk = e.target.closest('.al-stop-mk');
    if (mk) {
        pushUndo();
        editor.selStop = parseInt(mk.dataset.id);
        dragging = { id: editor.selStop, rect: e.currentTarget.getBoundingClientRect() };
        e.preventDefault();
        return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    let pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    if (e.shiftKey) {
        pos = Math.round(pos / 0.05) * 0.05;
    }
    const sorted = [...editor.stops].sort((a, b) => a.pos - b.pos);
    let s0 = sorted[0], s1 = sorted[sorted.length - 1];
    for (let j = 0; j < sorted.length - 1; j++) {
        if (pos >= sorted[j].pos && pos <= sorted[j + 1].pos) {
            s0 = sorted[j]; s1 = sorted[j + 1]; break;
        }
    }
    const span = s1.pos - s0.pos;
    const lt   = span < 0.0001 ? 0 : (pos - s0.pos) / span;
    const ca   = editor.palette[s0.ci] ?? editor.palette[0];
    const cb   = editor.palette[s1.ci] ?? editor.palette[0];
    const ci   = findNearest(
        lerpRgb([ca.r, ca.g, ca.b], [cb.r, cb.g, cb.b], Math.max(0, Math.min(1, lt))),
        editor.palette, 'rgb'
    );
    pushUndo();
    const ns = { id: editor.nextId++, pos, ci };
    editor.stops.push(ns);
    editor.selStop = ns.id;
    dragging = { id: ns.id, rect };
}

function setPosFromInput(e) {
    const s = editor.stops.find(s => s.id === editor.selStop);
    if (!s) return;
    pushUndo();
    s.pos = Math.max(0, Math.min(1, parseInt(e.target.value) / 100));
    sortStopsInPlace();
}

function deleteStop() {
    if (editor.stops.length <= 2) { showToast(t('toasts.velocity.needAtLeastStops', { count: 2 }), 'warning'); return; }
    pushUndo();
    editor.stops   = editor.stops.filter(s => s.id !== editor.selStop);
    editor.selStop = editor.stops[0].id;
    showToast(t('toasts.velocity.stopDeleted'), 'info', 1500);
}

function reverse() {
    pushUndo();
    editor.stops = editor.stops.map(s => ({ ...s, pos: 1 - s.pos }));
    sortStopsInPlace();
    trackImpressionsEvent('gradient.commit');
    showToast(t('toasts.velocity.gradientReversed'), 'info', 1500);
}

function randomise() {
    pushUndo();
    const count = 2 + Math.floor(Math.random() * 7);
    editor.stops = Array.from({ length: count }, (_, i) => ({
        id:  editor.nextId++,
        pos: i === 0 ? 0 : i === count - 1 ? 1 : Math.random(),
        ci:  1 + Math.floor(Math.random() * (editor.palette.length - 1)),
    }));
    sortStopsInPlace();
    editor.selStop = editor.stops[0].id;
    trackImpressionsEvent('gradient.commit');
    showToast(t('toasts.velocity.randomised'), 'info', 1500);
}

function invert() {
    pushUndo();
    editor.stops = editor.stops.map(stop => {
        const c = editor.palette[stop.ci] ?? editor.palette[0];
        const { h, s, l } = toHSL(c.r, c.g, c.b);
        const compRgb = hslToRgb63((h + 0.5) % 1.0, s, l);
        return { ...stop, ci: findNearest(compRgb, editor.palette, 'rgb') };
    });
    trackImpressionsEvent('gradient.commit');
    showToast(t('toasts.velocity.coloursInverted'), 'info', 1500);
}

function isTyping(e) {
    const tag = e.target?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable;
}
export async function onKeyDown(e){
    if (isTyping(e)) return;

    if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        randomise();
    }  

    if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        invert();
    }
}

onMount(async () => window.addEventListener('keydown', onKeyDown));
onDestroy(() => window.removeEventListener('keydown', onKeyDown));

</script>

<div class="al-card-header">
    <h3 class="al-card-title">{t('velocity.gradientEditor')}</h3>
    <div style="display:flex;gap:6px;align-items:center">
        <label class:al-btn-blue={editor.antiRepeat === true} class="al-btn" title={t('velocity.minimiseRepeats')}>
            <input type="checkbox" bind:checked={editor.antiRepeat} style="display:none" />♤
        </label>
        <button class="al-icon-btn" disabled={!canUndo} onclick={onUndo}   title={t('velocity.undoShortcut')}>↩</button>
        <button class="al-icon-btn" disabled={!canRedo} onclick={onRedo}   title={t('velocity.redoShortcut')}>↪</button>
        <button class="al-icon-btn" onclick={reverse}   title={t('velocity.reverseGradient')}>⇄</button>
        <button class="al-icon-btn" onclick={invert}    title={t('velocity.invertColours')}>⊕</button>
        <button class="al-icon-btn" onclick={randomise} title={t('velocity.randomiseStops')}>⚄</button>
    </div>
</div>

<p class="al-hint-text">
    {t('velocity.gradientHint')}
</p>

<GradientTrack
    gradResult={gr}
    palette={editor.palette}
    stops={editor.stops}
    selStop={editor.selStop}
    {repeats}
    antiRepeat={editor.antiRepeat}
    interactive
    onTrackMousedown={onTrackMousedown}
    onStopPosChange={setPosFromInput}
    onStopDelete={deleteStop}
/>

<div class="al-warning"
     style="display:{editor.antiRepeat && repeats.length ? 'flex' : 'none'}">
    <span>⚠</span>
    <span>
        {t('velocity.repeatedColoursWarning', { count: repeats.length, steps: repeats.map(i => `${i}→${i+1}`).join(', ') })}
    </span>
    <button class="al-btn al-btn-sm al-btn-warning"
        id="repeat-autofix-btn"
        style="margin-left:auto;white-space:nowrap"
    >{t('velocity.autoFix')}</button>
</div>
