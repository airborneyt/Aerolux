<!-- src/components/studio/controls/KnobControl.svelte -->
<script>
import { untrack } from 'svelte';
import { Spring } from 'svelte/motion';
import { createDragHaptic } from '../../../lib/aerolux/haptics.js';
import { t } from '../../../stores/locale.svelte.js';

let {
    label        = '',
    ariaLabel    = '',
    value        = 0,
    min          = -180,
    max          = 180,
    unit         = '',
    wrap         = false,
    decimals     = 1,
    step         = null,
    defaultValue = null,
    hint         = '',
    onchange     = () => {},
    ondragstart  = () => {},
} = $props();

const PX_PER_FULL_RANGE = 180;
const FINE_MULTIPLIER   = 0.2;
const CENTRE = 28, ARC_R = 24;
const LIMITED_START = -135, LIMITED_SWEEP = 270;

const effAriaLabel = $derived(ariaLabel || label || t('studio.control.value'));
const reduceMotion = typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const clamp    = v => Math.min(max, Math.max(min, v));
const clamp01  = v => Math.min(1, Math.max(0, v));
const round    = v => Number(v.toFixed(decimals));
const mod      = (a, n) => ((a % n) + n) % n;
const wrapInto = v => mod(v - min, range) + min;

const range     = $derived(max - min);
const baseStep  = $derived(step ?? range / 100);
const restValue = $derived(defaultValue ?? (min <= 0 && max >= 0 ? 0 : min));

let dragValue = $state(null);
let dragging  = $state(false);
let editing   = $state(false);
let draft     = $state('');
let knobEl    = $state(null);
let lastY     = 0;
let haptic    = null;

const current    = $derived(dragValue ?? value);
const displayVal = $derived(wrap ? current : clamp(current));
const valueText  = $derived(`${displayVal.toFixed(decimals)}${unit ? ' ' + unit : ''}`);

// fraction of the range, 0..1. wrapping params fold into one revolution
const frac = $derived(((wrap ? wrapInto(displayVal) : displayVal) - min) / range);

const originFrac = $derived(min < 0 && max > 0 ? -min / range : 0);

const toAngle = f => wrap
    ? (f - originFrac) * 360
    : LIMITED_START + f * LIMITED_SWEEP;

const initFrac = untrack(() => frac);
const travel = new Spring(initFrac, { stiffness: 0.18, damping: 0.62 });
let target = initFrac;
let lastFrac = initFrac;
$effect(() => {
    const f = frac;
    const jump = reduceMotion || (!wrap && Math.abs(f - lastFrac) > 0.5);
    if (jump) {
        target = f;
        travel.set(f, { hard: true });
    } else {
        let d = f - lastFrac;
        if (wrap) {
            if (d > 0.5) d -= 1;
            else if (d < -0.5) d += 1;
        }
        target += d;
        travel.set(target);
    }
    lastFrac = f;
});

const valueDeg  = $derived(toAngle(wrap ? travel.current : clamp01(travel.current)));
const indicatorDeg = $derived(wrap ? valueDeg : toAngle(travel.current));
const originDeg = $derived(toAngle(originFrac));

function polar(deg, r) {
    const rad = deg * Math.PI / 180;
    return [CENTRE + r * Math.sin(rad), CENTRE - r * Math.cos(rad)];
}

// clockwise from `fromDeg` for `span` degrees
function arcPath(fromDeg, span, r) {
    const s = Math.min(span, 359.9); // a full ring needs two distinct endpoints
    if (s < 0.01) return '';
    const [x0, y0] = polar(fromDeg, r);
    const [x1, y1] = polar(fromDeg + s, r);
    return `M ${x0} ${y0} A ${r} ${r} 0 ${s > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

// signed distance from the origin to the value. wrapping params take the shorter way round, so the fill never covers more than half a turn
const fillDelta = $derived(
    wrap
        ? mod(valueDeg - originDeg + 180, 360) - 180
        : valueDeg - originDeg
);
const fillPath = $derived(
    fillDelta >= 0
        ? arcPath(originDeg, fillDelta, ARC_R)
        : arcPath(originDeg + fillDelta, -fillDelta, ARC_R)
);

const trackPath = $derived(
    wrap
        ? arcPath(toAngle(0), 360, ARC_R)
        : arcPath(LIMITED_START, LIMITED_SWEEP, ARC_R)
);

const tickFracs = $derived(wrap ? [] : [0, 0.5, 1]);
const ticks = $derived(tickFracs.map(f => {
    const d = toAngle(f);
    const [x1, y1] = polar(d, 26);
    const [x2, y2] = polar(d, 28.5);
    return { x1, y1, x2, y2 };
}));

function commit(v) {
    onchange(round(wrap ? v : clamp(v)));
}

function onPointerDown(e) {
    if (e.button !== 0 || editing) return;
    e.preventDefault();
    knobEl.focus();
    knobEl.setPointerCapture(e.pointerId);
    ondragstart();
    dragging  = true;
    lastY     = e.clientY;
    dragValue = displayVal;
    haptic    = createDragHaptic(6);
}

function onPointerMove(e) {
    if (!dragging) return;
    const dy = lastY - e.clientY;
    lastY = e.clientY;
    haptic?.tick(dy);
    const sens = (range / PX_PER_FULL_RANGE) * (e.shiftKey ? FINE_MULTIPLIER : 1);
    const next = dragValue + dy * sens;
    dragValue = wrap ? next : clamp(next);
    onchange(round(dragValue));
}

function endDrag() {
    if (!dragging) return;
    dragging  = false;
    dragValue = null;
    haptic    = null;
}

function onDoubleClick() {
    ondragstart();
    commit(restValue);
}

function onKeyDown(e) {
    const fine = e.shiftKey ? 0.1 : 1;
    let next;
    switch (e.key) {
        case 'ArrowUp':
        case 'ArrowRight': next = displayVal + baseStep * fine; break;
        case 'ArrowDown':
        case 'ArrowLeft':  next = displayVal - baseStep * fine; break;
        case 'PageUp':     next = displayVal + baseStep * 10; break;
        case 'PageDown':   next = displayVal - baseStep * 10; break;
        case 'Home':       if (wrap) return; next = min; break;
        case 'End':        if (wrap) return; next = max; break;
        case 'Enter':      e.preventDefault(); startEdit(); return;
        default:           return;
    }
    e.preventDefault();
    ondragstart();
    commit(next);
}

function startEdit() {
    if (dragging) return;
    draft   = displayVal.toFixed(decimals);
    editing = true;
}

function commitEdit() {
    if (!editing) return;
    editing = false;
    const parsed = parseFloat(draft);
    if (Number.isNaN(parsed)) return;
    ondragstart();
    commit(parsed);
}

function cancelEdit() { editing = false; }

function onEditKey(e) {
    if (e.key === 'Enter')  { e.preventDefault(); commitEdit(); }
    if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
    e.stopPropagation();
}

function focusAndSelect(node) {
    node.focus();
    node.select();
}
</script>

<div class="knob-wrap">
    {#if label}<p class="al-label">{label}</p>{/if}

    <div
        bind:this={knobEl}
        class="knob {dragging ? 'dragging' : ''}"
        role="slider"
        tabindex="0"
        aria-label={effAriaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={round(displayVal)}
        aria-valuetext={valueText}
        title={t('studio.knob.hint')}
        onpointerdown={onPointerDown}
        onpointermove={onPointerMove}
        onpointerup={endDrag}
        onpointercancel={endDrag}
        ondblclick={onDoubleClick}
        onkeydown={onKeyDown}
    >
        <div class="knob-body"></div>
        <svg viewBox="0 0 56 56" aria-hidden="true">
            <path d={trackPath} class="knob-track" />
            <path d={fillPath} class="knob-fill" />
            {#each ticks as t}
                <line x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} class="knob-tick" />
            {/each}
            <g transform="rotate({indicatorDeg} {CENTRE} {CENTRE})">
                <line x1={CENTRE} y1={CENTRE - 15} x2={CENTRE} y2={CENTRE - 9} class="knob-notch" />
            </g>
        </svg>
    </div>

    {#if editing}
        <div class="knob-readout">
            <input
                class="knob-input"
                bind:value={draft}
                use:focusAndSelect
                onblur={commitEdit}
                onkeydown={onEditKey}
                inputmode="decimal"
                aria-label={t('studio.knob.valueAria', { name: effAriaLabel })}
            />
        </div>
    {:else}
        <button type="button" class="knob-readout" title={t('studio.knob.editValue')} aria-label={t('studio.knob.editValueAria', { name: effAriaLabel })} onclick={startEdit}>
            <span class="knob-value">{displayVal.toFixed(decimals)}</span>
            {#if unit}<span class="knob-unit">{unit}</span>{/if}
        </button>
    {/if}

    {#if hint}<p class="al-hint-text knob-hint">{hint}</p>{/if}
</div>

<style>
.knob-wrap {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

/* dial */

.knob {
    position: relative;
    width: 48px;
    height: 48px;
    flex-shrink: 0;
    border-radius: 50%;
    cursor: ns-resize;
    touch-action: none;
    outline: none;
    user-select: none;
    -webkit-user-select: none;
}
.knob.dragging { cursor: grabbing; }

/* frosted glass cap with an Aero catch-light and a soft refraction shade */
.knob-body {
    position: absolute;
    inset: 8px;
    border-radius: 50%;
    overflow: hidden;
    background: var(--color-surface-1);
    border: 1px solid var(--color-border-bright);
    box-shadow:
        var(--shadow-btn),
        inset 0 1px 0 rgba(255,255,255,0.10);
    transition:
        transform  var(--duration-base) var(--ease-out),
        box-shadow var(--duration-base) var(--ease-smooth);
}
.knob-body::before {
    content: '';
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 38%;
    background: var(--catchlight);
    border-radius: inherit;
    pointer-events: none;
}
.knob-body::after {
    content: none;
}

.knob:hover .knob-body {
    box-shadow:
        var(--shadow-btn-hover),
        inset 0 1px 0 rgba(255,255,255,0.14),
        0 0 0 2px var(--color-accent-subtle);
}
.knob.dragging .knob-body {
    transform: scale(1.05);
    box-shadow:
        var(--shadow-btn-hover),
        inset 0 1px 0 rgba(255,255,255,0.14),
        0 0 0 2px var(--color-accent-subtle),
        var(--glow-accent);
}
.knob:focus-visible .knob-body {
    box-shadow: 0 0 0 2px var(--color-accent), var(--shadow-btn);
}

/* arc, notch, ticks */

.knob svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    pointer-events: none;
}
.knob-track {
    fill: none;
    stroke: var(--color-surface-3);
    stroke-width: 3;
    stroke-linecap: round;
}
.knob-fill {
    fill: none;
    stroke: var(--color-accent);
    stroke-width: 3;
    stroke-linecap: round;
    filter: drop-shadow(0 0 3px var(--color-accent-glow));
}
.knob-tick {
    stroke: var(--color-text-dim);
    stroke-width: 1;
    stroke-linecap: round;
}
.knob-notch {
    stroke: var(--color-text);
    stroke-width: 2.5;
    stroke-linecap: round;
    filter: drop-shadow(0 1px 1px rgba(0,0,0,0.35));
}

/* readout: a small glass pill */

.knob-readout {
    display: flex;
    align-items: baseline;
    gap: 3px;
    min-height: 24px;
    padding: 2px 0;
    margin: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: text;
    transition:
        color var(--duration-fast) var(--ease-smooth);
}
.knob-readout:hover { color: var(--color-accent-text); }
.knob-readout:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; border-radius: var(--radius-xs); }

.knob-value {
    font-family: 'Syne', monospace;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    color: var(--color-text);
}
.knob-unit { font-size: 10px; color: var(--color-text-dim); }

.knob-input {
    width: 64px;
    height: 20px;
    padding: 0 4px;
    font-family: 'Syne', monospace;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: center;
    border: 1px solid var(--color-accent-border);
    border-radius: var(--radius-full);
    background: var(--color-surface-1);
    color: var(--color-text);
    outline: none;
    box-shadow: 0 0 0 3px var(--color-accent-glow);
}

.knob-hint { flex: 1 1 100%; margin: 0; font-size: var(--font-size-xs); }
.knob-wrap:has(.knob-hint) { flex-wrap: wrap; }
</style>
