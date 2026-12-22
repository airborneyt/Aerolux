<script>
import { onMount } from 'svelte';
import { airbotView, airbot, airbotReady, measureSpeed, refreshAirbotRuntime } from '../../stores/airbot/airbot.svelte.js';
import { initAirbotServer } from '../../stores/airbot/airbotServer.svelte.js';
import { statusPill, pillHeadline, primaryAction, renderReasonKeys, clampPanelHeight, clampLimit, overrideWarning, clampPillPosition } from '../../lib/aerolux/airbot/airbotViewModel.js';
import { t } from '../../stores/locale.svelte.js';
import { hasResultFor } from '../../lib/aerolux/airbot/layoutPlan.js';
import { orbStatusFor } from '../../lib/aerolux/airbot/airbotOrbStatus.js';
import { currentInstances } from '../../stores/kinetic.svelte.js';
import AirbotOrb from './AirbotOrb.svelte';
import AirbotServerControls from './AirbotServerControls.svelte';
import { detachAirbot, redockAirbot, closeAirbotWindow, airbotWindow, dismissAwayBar } from '../../stores/airbot/airbotWindow.svelte.js';
import AirbotSplitView from './AirbotSplitView.svelte';
import AirbotDocViewer from './AirbotDocViewer.svelte';

let { mode = 'dock' } = $props();

const PLACEHOLDER_KEYS = {
    advise: 'airbot.placeholder.advise',
    ideate: 'airbot.placeholder.ideate',
    fix: 'airbot.placeholder.fix',
    autonomous: 'airbot.placeholder.autonomous',
};

let goal = $state('');
let count = $state(3);
let height = $state(300);
let userResized = false;
let autoExpanded = false;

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

const v = $derived(airbotView.value);
const gatedOptions = $derived(v?.effortOptions?.filter(o => !o.enabled && o.canOverride) ?? []);

const effortHint = $derived.by(() => {
    if (!gatedOptions.length) return null;
    if (!airbotReady()) return t('airbot.hint.fixChecksWhenConnected');
    return gatedOptions.map(o => t('airbot.hint.gatedReason', { label: o.labelKey ? t(o.labelKey) : o.label, reason: o.reasonKeys?.length ? renderReasonKeys(o.reasonKeys) : o.reason })).join(' ');
});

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
const headline = $derived(v ? pillHeadline(v) : '');
const waiting = $derived(v?.signal?.waiting ?? false);
const impulses = $derived(v?.signal?.impulseCount ?? 0);

$effect(() => {
    if (v?.runStatus === 'completed' && !v.running) {
        doneFlash = true;
        const id = setTimeout(() => { doneFlash = false; }, 1600);
        return () => clearTimeout(id);
    }
});

$effect(() => {
    const result = hasResultFor(v);
    if (!userResized && result && !autoExpanded) {
        height = clampPanelHeight(Math.min(440, Math.max(360, Math.round(window.innerHeight * 0.58))));
        autoExpanded = true;
    } else if (!userResized && !result && autoExpanded) {
        height = 300;
        autoExpanded = false;
    }
});

onMount(() => {
    initAirbotServer();
    refreshAirbotRuntime({ recheck: false });
    const sync = () => { isLight = document.body.classList.contains('light'); };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
});

async function run() {
    if (action.kind === 'stop') { airbot().stop(); return; }
    if (!airbotReady() && mode === 'dock') {
        try {
            const result = await refreshAirbotRuntime({ recheck: true });
            if (!airbotReady()) {
                airbot().note(result?.error ?? t('airbot.error.startModelFromPanel'));
                return;
            }
        } catch (e) {
            airbot().note(e.message);
            return;
        }
    }
    const budgetLimits = Object.fromEntries(Object.keys(limits).map(k => [k, clampLimit(k, limits[k]) ?? clampLimit(k, 1)]));
    airbot().start(goal, { count, budgetLimits, branching: explore });
}

function startResize(e) {
    userResized = true;
    const startY = e.clientY, startH = height;
    const move = ev => { height = clampPanelHeight(startH - (ev.clientY - startY)); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}
function nudgeHeight(e) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    userResized = true;
    height = clampPanelHeight(height + (e.key === 'ArrowUp' ? 16 : -16));
}
</script>

{#if v?.open && boundExists && mode === 'dock' && airbotWindow.detached && !airbotWindow.barHidden}
    <div class="ap-away" role="status">
        <span>{t('airbot.awayInOwnWindow')}</span>
        <button class="ap-link" onclick={redockAirbot}>{t('airbot.redock')}</button>
        <button class="ap-away-x" onclick={dismissAwayBar} aria-label={t('airbot.dismiss')}>✕</button>
    </div>
{/if}
{#if v?.open && boundExists && (mode === 'window' || !airbotWindow.detached)}
<section class="ap-dock" class:ap-collapsed={v.collapsed && mode === 'dock'} class:ap-window={mode === 'window'} bind:this={dockEl}
    style={mode === 'window' ? '' : v.collapsed ? (pillPos ? `position:fixed;left:${pillPos.x}px;top:${pillPos.y}px;bottom:auto;right:auto` : '') : `height:${height}px`}
    onpointerdown={v.collapsed && mode === 'dock' ? startPillDrag : undefined} aria-label="Airbot">
    {#if v.collapsed && mode === 'dock'}
        <button class="ap-pill" onclick={expandPill} aria-label={t('airbot.expandAirbot')}>
            <AirbotOrb status={orbShown} size={56} {waiting} {impulses} light={isLight} />
            <span class="ap-pill-text"><strong>Airbot</strong><span class="ap-pill-state">· {headline}</span></span>
            <span class="ap-chevron" aria-hidden="true">▲</span>
        </button>
    {:else}
        <header class="ap-head">
            <div class="ap-ident">
                <AirbotOrb status={orbShown} size={32} {waiting} {impulses} light={isLight} />
                <div class="ap-ident-text">
                    <span class="ap-title">Airbot</span>
                    <span class="ap-status" role="status">
                        <span class="ap-dot tone-{pill.tone}" aria-hidden="true"></span>
                        <span class="ap-status-text">{headline}</span>
                    </span>
                </div>
            </div>

            <div class="ap-modes" role="radiogroup" aria-label={t('airbot.effortAria')}>
                {#each v.effortOptions as o (o.effort)}
                    <button class="ap-mode" class:on={v.mode === o.effort} role="radio" aria-checked={v.mode === o.effort}
                        disabled={!o.enabled} title={o.reasonKeys?.length ? renderReasonKeys(o.reasonKeys) : (o.reason ?? (o.labelKey ? t(o.labelKey) : o.label))} onclick={() => airbot().setMode(o.effort)}>{o.labelKey ? t(o.labelKey) : o.label}</button>
                {/each}
            </div>

            <div class="ap-head-actions">
                {#if mode === 'dock'}
                    <button class="al-icon-btn ap-icon" onclick={detachAirbot} aria-label={t('airbot.openOwnWindow')} title={t('airbot.openOwnWindow')}>⧉</button>
                    <button class="al-icon-btn ap-icon" onclick={() => airbot().setCollapsed(true)} aria-label={t('airbot.collapse')} title={t('airbot.collapse')}>▼</button>
                {/if}
                <button class="al-icon-btn ap-icon" onclick={mode === 'window' ? closeAirbotWindow : () => airbot().close()} aria-label={mode === 'window' ? t('airbot.closeWindow') : t('common.close')} title={mode === 'window' ? t('airbot.closeWindow') : t('common.close')}>✕</button>
            </div>
        </header>

        <div class="ap-body">
            <AirbotServerControls compact />

            <div class="ap-compose">
                <div class="ap-prompt">
                    <input class="ap-input" bind:value={goal} placeholder={t(PLACEHOLDER_KEYS[v.mode])} aria-label={t('airbot.goalLabel')} />
                    {#if v.mode === 'ideate'}
                        <label class="ap-count-field">
                            <span class="ap-count-label">{t('airbot.candidates')}</span>
                            <input class="ap-count" type="number" min="1" max="8" bind:value={count} aria-label={t('airbot.candidatesCountLabel')} />
                        </label>
                    {/if}
                    <button class="ap-go {action.kind === 'stop' ? 'stop' : ''}" disabled={!action.enabled} onclick={run}>{action.label}</button>
                </div>

                {#if v.mode === 'autonomous'}
                    <div class="ap-limits">
                        <label class="ap-limit"><span>{t('airbot.limit.turns')}</span><input class="al-num-input ap-num" type="number" min="1" max="24" bind:value={limits.maxTurns} aria-label={t('airbot.limit.maxTurns')} /></label>
                        <label class="ap-limit"><span>{t('airbot.limit.branches')}</span><input class="al-num-input ap-num" type="number" min="1" max="3" bind:value={limits.maxBranchesPerFork} aria-label={t('airbot.limit.maxBranches')} /></label>
                        <label class="ap-limit"><span>{t('airbot.limit.evaluations')}</span><input class="al-num-input ap-num" type="number" min="1" max="48" bind:value={limits.maxTotalEvaluations} aria-label={t('airbot.limit.maxEvaluations')} /></label>
                        <label class="al-checkbox-label ap-check"><input type="checkbox" bind:checked={explore} /> {t('airbot.exploreAlternatives')}</label>
                        <button class="ap-link" onclick={() => (showAdvanced = !showAdvanced)}>{showAdvanced ? t('airbot.hideAdvanced') : t('airbot.advanced')}</button>
                        {#if showAdvanced}
                            <label class="ap-limit"><span>{t('airbot.limit.noProgressPatience')}</span><input class="al-num-input ap-num" type="number" min="1" max="5" bind:value={limits.noProgressPatience} aria-label={t('airbot.limit.noProgressPatience')} /></label>
                        {/if}
                    </div>
                {/if}

                {#if v.message || effortHint || v.warning}
                    <div class="ap-notices">
                        {#if v.message}<p class="ap-msg" role="status">{v.messageReasonKeys?.length ? renderReasonKeys(v.messageReasonKeys) : v.messageKey ? t(v.messageKey, v.messageParams ?? undefined) : v.message}</p>{/if}
                        {#if effortHint}
                            <p class="ap-hint">
                                <span>{effortHint}</span>
                                {#if airbotReady() && mode === 'dock'}<button class="ap-link" onclick={speedCheck}>{t('airbot.checkSpeed')}</button>{/if}
                                {#each gatedOptions as o (o.effort)}
                                    <label class="ap-override"><input type="checkbox" onchange={e => onOverride(o, e)} /> {t('airbot.overrideLabel')}</label>
                                {/each}
                            </p>
                        {/if}
                        {#if v.warning}<p class="ap-warn">{v.warningKey ? t(v.warningKey, v.warningParams?.effortKey ? { effort: t(v.warningParams.effortKey) } : v.warningParams ?? undefined) : v.warning}</p>{/if}
                    </div>
                {/if}
            </div>

            <div class="ap-work"><AirbotSplitView /></div>
        </div>

        {#if mode === 'dock'}
            <div class="ap-resize" role="separator" aria-orientation="horizontal" aria-label={t('airbot.resizePanel')}
                aria-valuenow={height} aria-valuemin={160} aria-valuemax={520} tabindex="0"
                onpointerdown={startResize} onkeydown={nudgeHeight}><span></span></div>
        {/if}
    {/if}
</section>
<AirbotDocViewer />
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
    padding: 12px 14px;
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
    padding: 4px 12px 4px 4px;
    border-radius: var(--radius-full);
}
.ap-dock.ap-collapsed { cursor: grab; touch-action: none; }
.ap-dock.ap-collapsed:active { cursor: grabbing; }
.ap-dock.ap-window { position: fixed; inset: 0; height: auto; border-radius: 0; border: 0; box-shadow: none; }

.ap-away {
    position: absolute;
    right: 16px;
    bottom: 16px;
    z-index: 20;
    display: flex;
    align-items: center;
    gap: 10px;
    height: 28px;
    padding: 0 5px 0 12px;
    border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-full);
    background: var(--color-glass-header);
    backdrop-filter: blur(8px);
    font-size: 11px;
    color: var(--color-text-secondary);
}
.ap-away-x {
    width: 20px; height: 20px;
    display: flex; align-items: center; justify-content: center;
    border: 0; border-radius: var(--radius-full);
    background: transparent; color: var(--color-text-secondary);
    font-size: 10px; cursor: pointer;
}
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
    min-width: 0;
}
.ap-pill-text { display: flex; align-items: baseline; gap: 5px; font-size: 13px; min-width: 0; }
.ap-pill-text strong { font-weight: 600; white-space: nowrap; }
.ap-pill-state { color: var(--color-text-secondary); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ap-chevron {
    display: inline-flex; align-items: center; justify-content: center;
    width: 24px; height: 24px; flex: none;
    border-radius: var(--radius-full);
    color: var(--color-text-secondary);
    font-size: 10px;
    transition: background var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.ap-pill:hover .ap-chevron { background: var(--color-surface-2); color: var(--color-text); }

.ap-head {
    flex: none;
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    min-height: 34px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--color-border);
}
.ap-ident { display: flex; align-items: center; gap: 9px; min-width: 0; }
.ap-ident-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.ap-title { font-size: 14px; font-weight: 600; letter-spacing: -0.01em; line-height: 1.15; }
.ap-status { display: flex; align-items: center; gap: 5px; min-width: 0; font-size: 11px; line-height: 1.2; color: var(--color-text-secondary); }
.ap-status-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 30ch; }
.ap-dot { width: 5px; height: 5px; flex: none; border-radius: 50%; background: var(--color-text-dim); }
.ap-dot.tone-ok { background: var(--color-success); }
.ap-dot.tone-warn { background: var(--color-warning); }
.ap-dot.tone-error { background: var(--color-danger); }
.ap-dot.tone-busy { background: var(--color-accent); }
.ap-dot.tone-idle { background: var(--color-text-dim); }

.ap-modes {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
    border: 1px solid var(--color-border);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.18);
}
.ap-mode {
    height: 24px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.ap-mode:hover:not(:disabled):not(.on) { background: var(--color-surface-1); color: var(--color-text); }
.ap-mode.on {
    background: var(--color-surface-2);
    border-color: var(--color-border-bright);
    color: var(--color-text);
    font-weight: 600;
    box-shadow: var(--shadow-btn);
}
.ap-mode:disabled { opacity: 0.35; cursor: not-allowed; }

.ap-head-actions { display: flex; align-items: center; gap: 4px; margin-left: auto; }
.ap-icon { font-size: 12px; line-height: 1; }

.ap-body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 10px; padding-top: 10px; }
.ap-compose { flex: none; display: flex; flex-direction: column; gap: 8px; }

.ap-prompt { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ap-input {
    flex: 1 1 240px;
    min-width: 0;
    height: 34px;
    padding: 0 14px;
    border-radius: var(--radius-full);
    border: 1px solid var(--color-border-input);
    background: var(--color-surface-0);
    color: var(--color-text);
    font: inherit;
    font-size: 13px;
    box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.15);
}
.ap-input::placeholder { color: var(--color-text-secondary); }
.ap-input:focus {
    border-color: var(--color-accent);
    box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.15), 0 0 0 3px var(--color-accent-glow);
    outline: none;
}

.ap-count-field {
    display: flex;
    align-items: center;
    gap: 7px;
    height: 34px;
    padding: 0 12px;
    border-radius: var(--radius-full);
    border: 1px solid var(--color-border-input);
    background: var(--color-surface-0);
}
.ap-count-field:focus-within { border-color: var(--color-accent); box-shadow: 0 0 0 3px var(--color-accent-glow); }
.ap-count-label { font-size: 11px; color: var(--color-text-secondary); white-space: nowrap; }
.ap-count {
    width: 32px;
    height: 24px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-family: 'Syne', monospace;
    font-size: 12px;
    text-align: center;
    outline: none;
}

.ap-go {
    height: 34px;
    padding: 0 18px;
    border-radius: var(--radius-full);
    border: 1px solid var(--color-accent-border);
    background: var(--color-accent-subtle);
    color: var(--color-accent-text);
    font: inherit;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: box-shadow var(--duration-fast) var(--ease-smooth), transform var(--duration-fast) var(--ease-smooth);
}
.ap-go:hover:not(:disabled) { box-shadow: var(--glow-accent); }
.ap-go:active:not(:disabled) { transform: scale(0.98); }
.ap-go.stop { background: var(--color-danger-subtle); border-color: var(--color-danger-border); color: var(--color-danger); }
.ap-go:disabled { opacity: 0.4; cursor: not-allowed; }

.ap-limits { display: flex; align-items: center; gap: 8px 14px; flex-wrap: wrap; }
.ap-limit { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--color-text-secondary); }
.ap-num { width: 50px; height: 28px; }
.ap-check { font-size: 11px; gap: 6px; }
.ap-check input[type="checkbox"] { width: 13px; height: 13px; }

.ap-link {
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    font-size: 11px;
    color: var(--color-text-secondary);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
}
.ap-link:hover { color: var(--color-text); }

.ap-notices { display: flex; flex-direction: column; gap: 5px; }
.ap-msg, .ap-hint, .ap-warn { margin: 0; font-size: 11px; line-height: 1.5; }
.ap-msg, .ap-hint { color: var(--color-text-secondary); }
.ap-hint { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ap-warn { color: var(--color-warning); }
.ap-override { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--color-warning); cursor: pointer; }
.ap-override input[type="checkbox"] { width: 13px; height: 13px; accent-color: var(--color-warning); }

.ap-work { flex: 1; min-height: 0; display: flex; }
.ap-work > :global(*) { flex: 1; min-height: 0; }

.ap-input:focus-visible, .ap-count:focus-visible, .ap-go:focus-visible,
.ap-mode:focus-visible, .ap-pill:focus-visible, .ap-link:focus-visible, .ap-override:focus-within {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}

.ap-resize {
    position: absolute;
    left: 0; right: 0; top: 0;
    height: 8px;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding-top: 3px;
    cursor: ns-resize;
    z-index: 2;
}
.ap-resize span {
    width: 34px;
    height: 3px;
    border-radius: var(--radius-full);
    background: var(--color-border-bright);
    opacity: 0;
    transition: opacity var(--duration-fast) var(--ease-smooth), background var(--duration-fast) var(--ease-smooth);
}
.ap-dock:hover .ap-resize span, .ap-resize:focus-visible span { opacity: 1; }
.ap-resize:hover span { background: var(--color-accent-border); opacity: 1; }
.ap-resize:focus-visible { outline: none; }
</style>
