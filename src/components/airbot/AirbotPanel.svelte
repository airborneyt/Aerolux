<script>
import { onMount } from 'svelte';
import { airbotView, airbot, airbotReady, connectLocal, measureSpeed, autoConnectExternal } from '../../stores/airbot.svelte.js';
import { statusPill, primaryAction, clampPanelHeight, clampLimit, overrideWarning, clampPillPosition } from '../../lib/aerolux/airbot/airbotViewModel.js';
import { orbStatusFor } from '../../lib/aerolux/airbot/airbotOrbStatus.js';
import { currentInstances } from '../../stores/kinetic.svelte.js';
import AirbotOrb from './AirbotOrb.svelte';
import AirbotServerControls from './AirbotServerControls.svelte';
import AirbotCandidateRow from './AirbotCandidateRow.svelte';
import AirbotResultView from './AirbotResultView.svelte';
import { detachAirbot, redockAirbot, closeAirbotWindow, airbotWindow, dismissAwayBar } from '../../stores/airbotWindow.svelte.js';
import AirbotSplitView from './AirbotSplitView.svelte';

let { mode = 'dock' } = $props();

const TERMINATIONS = { maxTurns: 'Turn limit reached', noProgress: 'No progress', budget: 'Budget used up', unresolved: 'Could not finish' };
const PLACEHOLDERS = {
    advise: 'Ask about this graph',
    ideate: 'Describe the look to explore',
    fix: 'Describe a problem, or leave blank to check the graph',
    autonomous: 'Describe the goal for the graph',
};

let goal = $state('');
let count = $state(3);
let height = $state(300);

let dockEl = $state(null);
let pillPos = $state(null);
let suppressClick = false;
let drag = null;

function startPillDrag(e) {
    if (e.button !== 0 || !dockEl || mode !== 'dock') return;
    const dr = dockEl.getBoundingClientRect();
    drag = { grabX: e.clientX - dr.left, grabY: e.clientY - dr.top, size: { width: dr.width, height: dr.height }, sx: e.clientX, sy: e.clientY, moved: false };
    pillPos ??= { x: dr.left, y: dr.top };
    window.addEventListener('pointermove', movePill);
    window.addEventListener('pointerup', endPillDrag);
}
function movePill(e) {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4) return;
    drag.moved = true;
    pillPos = clampPillPosition(
        { x: e.clientX - drag.grabX, y: e.clientY - drag.grabY },
        { width: window.innerWidth, height: window.innerHeight }, drag.size);
}
function endPillDrag() {
    window.removeEventListener('pointermove', movePill);
    window.removeEventListener('pointerup', endPillDrag);
    suppressClick = !!drag?.moved;
    drag = null;
}
function expandPill() {
    if (suppressClick) { suppressClick = false; return; }
    airbot().setCollapsed(false);
}
onMount(() => {
    const keepOnScreen = () => {
        if (pillPos && dockEl) pillPos = clampPillPosition(pillPos, { width: window.innerWidth, height: window.innerHeight }, { width: dockEl.offsetWidth, height: dockEl.offsetHeight });
    };
    window.addEventListener('resize', keepOnScreen);
    return () => window.removeEventListener('resize', keepOnScreen);
});

let isLight = $state(false);
let doneFlash = $state(false);
let limits = $state({ maxTurns: 12, maxBranchesPerFork: 3, maxTotalEvaluations: 24, noProgressPatience: 2 });
let explore = $state(true);
let showAdvanced = $state(false);
let replayPaused = $state(false);

const v = $derived(airbotView.value);

// Shown under the effort row whenever Fix or Autonomous is gated (spec 3.6, 21).
const effortHint = $derived.by(() => {
    const gated = v.effortOptions.filter(o => !o.enabled && o.canOverride);
    if (!gated.length) return null;
    if (!airbotReady()) return 'Fix and Autonomous check this machine when the Airbot model connects.';
    return gated.map(o => `${o.label}: ${o.reason}`).join(' ');
});

// The override is a deliberate, warned choice. The checkbox reverts if the warning is declined.
function onOverride(o, e) {
    const on = e.currentTarget.checked;
    if (on && !window.confirm(overrideWarning(o.effort))) {
        e.currentTarget.checked = false;
        return;
    }
    airbot().setOverride(o.effort, on);
}

async function speedCheck() {
    try { await measureSpeed(); } catch (e) { airbot().note(e.message); }
}
const boundExists = $derived(mode === 'window' || (!!v?.boundNodeId && currentInstances().some(n => n.instanceId === v.boundNodeId)));

$effect(() => {
    if (v?.open && v.boundNodeId && !boundExists) airbot().detachNode(v.boundNodeId);
});
const ready = $derived(!!v && airbotReady());
const pill = $derived(v ? statusPill(v) : null);
const action = $derived(v ? primaryAction(v.mode, v) : null);
const orb = $derived(v ? orbStatusFor(v, { ready }) : 'offline');
const orbShown = $derived(orb === 'idle' && doneFlash ? 'done' : orb);
const headline = $derived(!pill ? '' : v.runStatus === 'stopped' ? (TERMINATIONS[v.termination] ?? 'Stopped') : pill.text);
const waiting = $derived(v?.signal?.waiting ?? false);
const impulses = $derived(v?.signal?.impulseCount ?? 0);

$effect(() => {
    if (v?.runStatus === 'completed' && !v.running) {
        doneFlash = true;
        const id = setTimeout(() => { doneFlash = false; }, 1600);
        return () => clearTimeout(id);
    }
});

onMount(() => {
    autoConnectExternal();
    const sync = () => { isLight = document.body.classList.contains('light'); };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
});

async function run() {
    if (action.kind === 'stop') { airbot().stop(); return; }
    if (!airbotReady() && mode === 'dock') {
        try { await connectLocal(); } catch (e) { airbot().note(e.message); return; }
    }
    const budgetLimits = Object.fromEntries(Object.keys(limits).map(k => [k, clampLimit(k, limits[k]) ?? clampLimit(k, 1)]));
    airbot().start(goal, { count, budgetLimits, branching: explore });
}

function startResize(e) {
    const startY = e.clientY, startH = height;
    const move = ev => { height = clampPanelHeight(startH - (ev.clientY - startY)); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}
</script>

{#if v?.open && boundExists && mode === 'dock' && airbotWindow.detached && !airbotWindow.barHidden}
    <div class="ap-away" role="status">
        <span>Airbot is in its own window</span>
        <button class="ap-link" onclick={redockAirbot}>Re-dock</button>
        <button class="ap-away-x" onclick={dismissAwayBar} aria-label="Dismiss">✕</button>
    </div>
{/if}
{#if v?.open && boundExists && (mode === 'window' || !airbotWindow.detached)}
<section class="ap-dock" class:ap-collapsed={v.collapsed && mode === 'dock'} class:ap-window={mode === 'window'} bind:this={dockEl}
    style={mode === 'window' ? '' : v.collapsed ? (pillPos ? `position:fixed;left:${pillPos.x}px;top:${pillPos.y}px;bottom:auto;right:auto` : '') : `height:${height}px`}
    onpointerdown={v.collapsed && mode === 'dock' ? startPillDrag : undefined} aria-label="Airbot">
    {#if v.collapsed && mode === 'dock'}
        <button class="ap-pill" onclick={expandPill} aria-label="Expand Airbot">
            <AirbotOrb status={orbShown} size={56} {waiting} {impulses} light={isLight} />
            <span class="ap-pill-text">Airbot · {headline}</span>
            <span class="ap-chevron" aria-hidden="true">▴</span>
        </button>
    {:else}
        <header class="ap-head">
            <AirbotOrb status={orbShown} size={32} {waiting} {impulses} light={isLight} />
            <span class="ap-title">Airbot</span>
            <div class="ap-efforts" role="radiogroup" aria-label="Effort">
                {#each v.effortOptions as o (o.effort)}
                    <button class="ap-effort" class:on={v.mode === o.effort} role="radio" aria-checked={v.mode === o.effort}
                        disabled={!o.enabled} title={o.reason ?? o.label} onclick={() => airbot().setMode(o.effort)}>{o.label}</button>
                    {#if o.canOverride && !o.enabled}
                        <label class="ap-override"><input type="checkbox" onchange={e => onOverride(o, e)} /> Override</label>
                    {/if}
                {/each}
            </div>
            <span class="ap-status tone-{pill.tone}" role="status">{headline}</span>
            {#if mode === 'dock'}
              <button class="ap-icon" onclick={detachAirbot} aria-label="Open in its own window" title="Open in its own window">⧉</button>
              <button class="ap-icon" onclick={() => airbot().setCollapsed(true)} aria-label="Collapse">▾</button>
            {/if}
            <button class="ap-icon" onclick={mode === 'window' ? closeAirbotWindow : () => airbot().close()} aria-label={mode === 'window' ? 'Close window' : 'Close'}>✕</button>
        </header>
        <AirbotServerControls compact />

        <div class="ap-prompt">
            <input class="ap-input" bind:value={goal} placeholder={PLACEHOLDERS[v.mode]} aria-label="Goal" />
            {#if v.mode === 'ideate'}
                <input class="ap-count" type="number" min="1" max="8" bind:value={count} aria-label="Candidates" />
            {/if}
            <button class="ap-go {action.kind === 'stop' ? 'stop' : ''}" disabled={!action.enabled} onclick={run}>{action.label}</button>
        </div>

        {#if v.mode === 'autonomous'}
            <div class="ap-limits">
                <label>Turns <input class="ap-count" type="number" min="1" max="24" bind:value={limits.maxTurns} /></label>
                <label>Branches <input class="ap-count" type="number" min="1" max="3" bind:value={limits.maxBranchesPerFork} /></label>
                <label>Evaluations <input class="ap-count" type="number" min="1" max="48" bind:value={limits.maxTotalEvaluations} /></label>
                <label class="ap-check"><input type="checkbox" bind:checked={explore} /> Explored alternatives</label>
                <button class="ap-link" onclick={() => (showAdvanced = !showAdvanced)}>{showAdvanced ? 'Hide advanced' : 'Advanced'}</button>
                {#if showAdvanced}
                    <label>No-progress patience <input class="ap-count" type="number" min="1" max="5" bind:value={limits.noProgressPatience} /></label>
                {/if}
            </div>
        {/if}

        {#if v.message}<p class="ap-msg" role="status">{v.message}</p>{/if}
        {#if effortHint}
            <p class="ap-hint">
                {effortHint}
                {#if airbotReady() && mode === 'dock'}<button class="ap-link" onclick={speedCheck}>Check speed</button>{/if}
            </p>
        {/if}
        {#if v.warning}<p class="ap-warn">{v.warning}</p>{/if}

        <AirbotSplitView />

        <div class="ap-resize" role="separator" aria-orientation="horizontal" onpointerdown={startResize}></div>
    {/if}
</section>
{/if}

<style>
.ap-dock {
    position: absolute;
    left: 16px;
    right: 16px;
    bottom: 16px;
    z-index: 30;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px 12px;
    border-radius: var(--radius-xl);
    background: var(--color-glass-modal);
    border: 1px solid var(--color-border-bright);
    box-shadow: var(--shadow-modal);
    backdrop-filter: blur(22px) saturate(1.5);
    -webkit-backdrop-filter: blur(22px) saturate(1.5);
    overflow: hidden;
}
.ap-dock::before {
    content: '';
    position: absolute;
    top: 0; left: 0; right: 0;
    height: 46%;
    background: var(--catchlight);
    pointer-events: none;
}
.ap-dock > * { position: relative; }
.ap-dock.ap-collapsed {
    left: auto;
    padding: 4px 16px 4px 4px;
    border-radius: var(--radius-full);
}
.ap-dock.ap-collapsed { cursor: grab; touch-action: none; }
.ap-dock.ap-collapsed:active { cursor: grabbing; }
.ap-dock.ap-window { position: fixed; inset: 0; height: auto; border-radius: 0; border: 0; box-shadow: none; }
.ap-away { position: absolute; right: 16px; bottom: 16px; z-index: 20; display: flex; align-items: center; gap: 8px; height: 24px; padding: 0 4px 0 10px; border: 1px solid var(--color-border-bright); border-radius: var(--radius-full); background: var(--color-glass-header); backdrop-filter: blur(8px); font-size: 11px; color: var(--color-text-secondary); }
.ap-away-x { width: 18px; height: 18px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: var(--radius-full); background: transparent; color: var(--color-text-dim); font-size: 10px; cursor: pointer; }
.ap-away-x:hover { background: var(--color-surface-2); color: var(--color-text); }
:global(body.no-transparency) .ap-dock { background: var(--color-bg-solid); backdrop-filter: none; -webkit-backdrop-filter: none; }

.ap-pill {
    display: flex;
    align-items: center;
    gap: 10px;
    background: none;
    border: 0;
    color: var(--color-text);
    font: inherit;
    cursor: pointer;
    padding: 0;
}
.ap-pill-text { font-size: 13px; font-weight: 600; white-space: nowrap; }
.ap-chevron { color: var(--color-text-dim); font-size: 11px; }

.ap-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.ap-title { font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
.ap-efforts { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; }
.ap-effort {
    padding: 4px 12px;
    border-radius: var(--radius-full);
    border: 1px solid var(--color-border-bright);
    background: var(--color-surface-1);
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth);
}
.ap-effort:hover:not(:disabled) { background: var(--color-surface-2); color: var(--color-text); }
.ap-effort.on { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); }
.ap-effort:disabled { opacity: 0.4; cursor: not-allowed; }
.ap-override { font-size: 11px; color: var(--color-warning); }
.ap-status { margin-left: auto; font-size: 12px; color: var(--color-text-secondary); }

.ap-icon {
    width: 28px; height: 28px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: var(--color-surface-1);
    color: var(--color-text-secondary);
    font: inherit;
    cursor: pointer;
}
.ap-icon:hover { background: var(--color-surface-2); color: var(--color-text); }

.ap-prompt { display: flex; gap: 8px; align-items: center; }
.ap-input {
    flex: 1;
    height: 36px;
    padding: 0 12px;
    border-radius: var(--radius-full);
    border: 1px solid var(--color-border-input);
    background: var(--color-surface-0);
    color: var(--color-text);
    font: inherit;
    font-size: 13px;
    box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.15);
}
.ap-count {
    width: 56px;
    height: 36px;
    padding: 0 8px;
    border-radius: var(--radius-full);
    border: 1px solid var(--color-border-input);
    background: var(--color-surface-0);
    color: var(--color-text);
    font: inherit;
    font-family: 'Syne', monospace;
    text-align: center;
}
.ap-go {
    height: 36px;
    padding: 0 18px;
    border-radius: var(--radius-full);
    border: 1px solid var(--color-accent-border);
    background: var(--color-accent-subtle);
    color: var(--color-accent-text);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: box-shadow var(--duration-fast) var(--ease-smooth);
}
.ap-go:hover:not(:disabled) { box-shadow: var(--glow-accent); }
.ap-go.stop { background: var(--color-danger-subtle); border-color: var(--color-danger-border); color: var(--color-danger); }
.ap-go:disabled { opacity: 0.4; cursor: not-allowed; }

.ap-input:focus-visible, .ap-count:focus-visible, .ap-go:focus-visible,
.ap-effort:focus-visible, .ap-icon:focus-visible, .ap-pill:focus-visible, .ap-log summary:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}
.ap-input:focus { border-color: var(--color-accent); box-shadow: 0 0 0 3px var(--color-accent-glow); outline: none; }

.ap-limits { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 12px; color: var(--color-text-secondary); }
.ap-limits label { display: inline-flex; align-items: center; gap: 6px; }
.ap-check { cursor: pointer; }
.ap-link { background: none; border: 0; padding: 0; font: inherit; font-size: 12px; color: var(--color-accent-text); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.ap-link:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.ap-msg { font-size: 12px; color: var(--color-text-secondary); margin: 0; }
.ap-hint { font-size: 12px; color: var(--color-text-secondary); margin: 0; }
.ap-link { font: inherit; font-size: 12px; color: var(--color-accent-text); background: none; border: none; padding: 0 0 0 6px; cursor: pointer; text-decoration: underline; }
.ap-link:focus-visible { outline: 2px solid var(--color-accent-border); outline-offset: 2px; border-radius: 2px; }
.ap-warn { font-size: 12px; color: var(--color-warning); margin: 0; }
.ap-body { flex: 1; min-height: 0; overflow: auto; }

.ap-log { font-size: 11px; color: var(--color-text-dim); }
.ap-count-pill {
    font-family: 'Syne', monospace;
    font-size: 10px;
    padding: 1px 6px;
    border-radius: var(--radius-full);
    background: var(--color-surface-2);
}
.ap-time { font-family: 'Syne', monospace; }
.ap-dot { font-size: 8px; }
.ap-text {
    width: 100%;
    white-space: pre-wrap;
    font-family: inherit;
    font-size: 11px;
    color: var(--color-text-secondary);
    margin: 4px 0 6px;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    border: 1px solid var(--color-border);
}

.tone-ok { color: var(--color-success); }
.tone-warn { color: var(--color-warning); }
.tone-error { color: var(--color-danger); }
.tone-busy { color: var(--color-accent-text); }
.tone-idle { color: var(--color-text-dim); }

.ap-resize { position: absolute; left: 0; right: 0; top: 0; height: 6px; cursor: ns-resize; }
</style>