<!-- src/components/studio/controls/ScrubField.svelte -->
<script>
import { t } from '../../../stores/locale.svelte.js';
let {
    label        = '',
    ariaLabel    = '',
    value        = 0,
    min          = -Infinity,
    max          = Infinity,
    step         = 0.01,
    decimals     = 2,
    unit         = '',
    defaultValue = null,
    hint         = '',
    onchange     = () => {},
    ondragstart  = () => {},
} = $props();

const PX_PER_FULL_RANGE = 200;

let editing  = $state(false);
let dragging = $state(false);
let draft    = $state('');
let inputEl  = $state(null);
let dragState = null;

const hasRange = $derived(Number.isFinite(min) && Number.isFinite(max));
const display  = $derived(Number(value).toFixed(decimals));
const fillPct  = $derived(hasRange ? ((value - min) / (max - min)) * 100 : 0);

const clamp = v => Math.min(max, Math.max(min, v));
const snap  = v => Number((Math.round(v / step) * step).toFixed(decimals));

function commit(raw) {
    const n = typeof raw === 'number' ? raw : parseFloat(raw);
    if (!Number.isFinite(n)) return;
    const next = clamp(snap(n));
    if (next !== value) onchange(next);
}

function reset() {
    if (defaultValue == null) return;
    ondragstart();
    commit(defaultValue);
}

function startEdit() {
    editing = true;
    draft = display;
    queueMicrotask(() => inputEl?.select());
}

function finishEdit(apply) {
    if (!editing) return;
    editing = false;
    if (apply) {
        ondragstart();
        commit(draft);
    }
}

function onPointerDown(e) {
    if (e.button !== 0) return;
    if (e.altKey) { reset(); return; }
    dragState = { y: e.clientY, v: value, moved: false, fine: e.shiftKey };
    e.currentTarget.setPointerCapture(e.pointerId);
    ondragstart();
}

function onPointerMove(e) {
    if (!dragState) return;
    if (!dragState.moved && Math.abs(e.clientY - dragState.y) < 2) return;
    dragState.moved = true;
    dragging = true;

    if (e.shiftKey !== dragState.fine) {
        dragState.fine = e.shiftKey;
        dragState.y = e.clientY;
        dragState.v = value;
    }

    const span = hasRange ? max - min : Math.max(1, Math.abs(dragState.v)) * 2;
    const rate = (span / PX_PER_FULL_RANGE) * (dragState.fine ? 0.1 : 1);
    commit(dragState.v + (dragState.y - e.clientY) * rate);
}

function onPointerUp() {
    if (!dragState) return;
    const wasClick = !dragState.moved;
    dragState = null;
    dragging = false;
    if (wasClick) startEdit();
}

function onKeydown(e) {
    const coarse = e.shiftKey ? 10 : 1;
    let next = null;

    if (e.key === 'ArrowUp' || e.key === 'ArrowRight')   next = value + step * coarse;
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') next = value - step * coarse;
    else if (e.key === 'Home' && hasRange) next = min;
    else if (e.key === 'End' && hasRange)  next = max;
    else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); startEdit(); return; }
    else if (e.altKey && e.key === 'Backspace') { e.preventDefault(); reset(); return; }

    if (next === null) return;
    e.preventDefault();
    ondragstart();
    commit(next);
}
</script>

<div class="sf-wrap">
    {#if label}<span class="sf-label">{label}</span>{/if}

    {#if editing}
        <input
            bind:this={inputEl}
            class="sf-input"
            aria-label={ariaLabel || label || t('studio.control.value')}
            bind:value={draft}
            inputmode="decimal"
            onkeydown={e => {
                if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); }
                else if (e.key === 'Escape') { editing = false; }
            }}
            onblur={() => finishEdit(true)}
        />
    {:else}
        <div
            class="sf-field {dragging ? 'dragging' : ''}"
            role="spinbutton"
            tabindex="0"
            aria-label={ariaLabel || label || t('studio.control.value')}
            aria-valuenow={value}
            aria-valuemin={hasRange ? min : undefined}
            aria-valuemax={hasRange ? max : undefined}
            title={t('studio.scrub.hint')}
            onpointerdown={onPointerDown}
            onpointermove={onPointerMove}
            onpointerup={onPointerUp}
            onpointercancel={onPointerUp}
            onkeydown={onKeydown}
        >
            {#if hasRange}
                <span class="sf-fill" style="transform:scaleX({fillPct / 100})" aria-hidden="true"></span>
            {/if}
            <span class="sf-value">{display}</span>
            {#if unit}<span class="sf-unit">{unit}</span>{/if}
        </div>
    {/if}

    {#if hint}<p class="sf-hint">{hint}</p>{/if}
</div>

<style>
.sf-wrap  { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; width: 100%; }
.sf-label { font-size: var(--font-size-xs); color: var(--color-text-dim); }
.sf-hint  { font-size: var(--font-size-xs); color: var(--color-text-dim); line-height: var(--line-height-base); }

.sf-field {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-1);
    height: 30px;
    padding: 0 var(--space-2);
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    border: 1px solid var(--color-border-input);
    box-shadow: inset 0 1px 3px rgba(0,0,0,0.15);
    cursor: ns-resize;
    user-select: none;
    transition: border-color var(--duration-fast) var(--ease-smooth);
}
.sf-field:hover { border-color: var(--color-border-bright); }
.sf-field.dragging { border-color: var(--color-accent-border); }
.sf-field:focus-visible {
    outline: none;
    border-color: var(--color-accent);
    box-shadow: inset 0 1px 3px rgba(0,0,0,0.15), 0 0 0 3px var(--color-accent-glow);
}

/* A hairline under the value reads as a gauge without tinting the field. */
.sf-fill {
    position: absolute;
    left: 0; right: 0; bottom: 0;
    width: 100%; height: 2px;
    background: var(--color-accent);
    opacity: 0.38;
    transform-origin: left center;
    pointer-events: none;
    transition: transform var(--duration-fast) var(--ease-smooth),
                opacity var(--duration-fast) var(--ease-smooth);
}
.sf-field:hover .sf-fill { opacity: 0.62; }
.sf-field.dragging .sf-fill { opacity: 0.9; }

.sf-value {
    position: relative;
    flex: 1;
    font-family: 'Syne', monospace;
    font-size: var(--font-size-sm);
    color: var(--color-text);
    text-align: right;
    font-variant-numeric: tabular-nums;
}
.sf-unit {
    position: relative;
    font-size: var(--font-size-2xs);
    color: var(--color-text-dim);
}

.sf-input {
    width: 100%;
    height: 30px;
    padding: 0 var(--space-2);
    border: 1px solid var(--color-accent);
    border-radius: var(--radius-md);
    background: var(--color-surface-1);
    color: var(--color-text);
    font-family: 'Syne', monospace;
    font-size: var(--font-size-sm);
    text-align: right;
    outline: none;
    box-shadow: 0 0 0 3px var(--color-accent-glow);
}
</style>
