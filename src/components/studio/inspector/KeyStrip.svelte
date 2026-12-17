<!-- src/components/studio/inspector/KeyStrip.svelte -->
<!-- playhead buttons only; they never edit keys -->
<script>
import { sampleAutomationLane, INTERP_TYPES } from '../../../lib/aerolux/kinetic/automation.js';
import { t, formatNumber } from '../../../stores/locale.svelte.js';
import { requestCurveReveal } from '../../../stores/kineticUiSignals.svelte.js';
import SelectControl from '../controls/SelectControl.svelte';

let {
    instanceId,
    paramKey,
    lane     = [],
    tick     = 0,
    duration = 1,
    min      = null,
    max      = null,
    prevKey  = null,
    nextKey  = null,
    curveKey = null,
    onseek    = () => {},
    onsetcurve = () => {},
} = $props();

const SAMPLES = 64;
const VB_W = 200, VB_H = 24, PAD = 3;

const span   = $derived(Math.max(1, duration));
const values = $derived(lane.map(p => p.value));
const lo     = $derived(min ?? (values.length ? Math.min(...values) : 0));
const hi     = $derived(max ?? (values.length ? Math.max(...values) : 1));
const range  = $derived(hi - lo || 1);

const xOf = t => (t / span) * VB_W;
const yOf = v => PAD + (1 - (v - lo) / range) * (VB_H - PAD * 2);
const pct = t => Math.max(0, Math.min(100, (t / span) * 100));

const path = $derived.by(() => {
    if (!lane.length) return '';
    let d = '';
    for (let i = 0; i <= SAMPLES; i++) {
        const t = (i / SAMPLES) * span;
        const v = sampleAutomationLane(lane, t, lane[0].value);
        d += `${i === 0 ? 'M' : 'L'}${xOf(t).toFixed(2)} ${yOf(v).toFixed(2)} `;
    }
    return d;
});

const onKey  = $derived(lane.some(p => p.tick === tick));
const status = $derived(
    onKey      ? t('studio.keyStrip.statusOnKey')
  : !prevKey   ? t('studio.keyStrip.statusBeforeFirst')
  : !nextKey   ? t('studio.keyStrip.statusAfterLast')
  :              t('studio.keyStrip.statusBetween')
);

const easingOptions = $derived(INTERP_TYPES.map(it => ({ value: it, label: t(`kinetic.interp.${it}`) })));

function reveal() { requestCurveReveal(instanceId, paramKey); }

function onSparkKey(e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); reveal(); }
}
</script>

<div class="ks">
    <div
        class="ks-spark"
        role="button"
        tabindex="0"
        onclick={reveal}
        onkeydown={onSparkKey}
        aria-label={t('studio.keyStrip.openCurveAria')}
        title={t('studio.keyStrip.openCurveTitle')}
    >
        <svg viewBox="0 0 {VB_W} {VB_H}" width="100%" height={VB_H} aria-hidden="true">
            <path d={path} class="ks-line" />
            <line x1={xOf(tick)} x2={xOf(tick)} y1="0" y2={VB_H} class="ks-head" />
            {#each lane as p (p.tick)}
                <circle cx={xOf(p.tick)} cy={yOf(p.value)} r="2" class="ks-dot {p.tick === tick ? 'current' : ''}" />
            {/each}
        </svg>
    </div>

    <div class="ks-strip" aria-label={t('studio.keyStrip.keys')}>
        {#each lane as p (p.tick)}
            <button
                type="button"
                class="ks-key {p.tick === tick ? 'current' : ''}"
                style="left:{pct(p.tick)}%"
                onclick={() => onseek(p.tick)}
                aria-label={t('studio.keyStrip.goToKey', { tick: formatNumber(p.tick) })}
                title={t('studio.keyStrip.tickTitle', { tick: formatNumber(p.tick), value: formatNumber(p.value) })}
            ></button>
        {/each}
        <span class="ks-playhead" style="left:{pct(tick)}%" aria-hidden="true"></span>
    </div>

    <div class="ks-bar">
        <div class="ks-steps">
            <button type="button" class="ks-step" disabled={!lane.length} onclick={() => onseek(lane[0].tick)}>{t('studio.keyStrip.first')}</button>
            <button type="button" class="ks-step" disabled={!prevKey} onclick={() => onseek(prevKey.tick)}>{t('studio.keyStrip.prev')}</button>
            <button type="button" class="ks-step" disabled={!nextKey} onclick={() => onseek(nextKey.tick)}>{t('studio.keyStrip.next')}</button>
            <button type="button" class="ks-step" disabled={!lane.length} onclick={() => onseek(lane.at(-1).tick)}>{t('studio.keyStrip.last')}</button>
        </div>
        <span class="ks-status {onKey ? 'on' : ''}">{status}</span>
        <button type="button" class="ks-link" onclick={reveal} title={t('studio.keyStrip.openCurveAria')}>
            {t('studio.keyStrip.editCurve')}
        </button>
    </div>

    {#if curveKey && nextKey}
        <SelectControl
            label={t('studio.keyStrip.easingLabel')}
            value={curveKey.interp ?? 'linear'}
            options={easingOptions}
            onchange={v => onsetcurve(curveKey.tick, v)}
        />
    {/if}
</div>

<style>
.ks { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }

.ks-spark {
    padding: var(--space-1) 0;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth);
}
.ks-spark:hover { background: var(--color-surface-1); }
.ks-spark:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.ks-spark svg { display: block; overflow: visible; }

.ks-line { fill: none; stroke: var(--color-accent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
.ks-head { stroke: var(--color-text); stroke-width: 1; opacity: 0.6; vector-effect: non-scaling-stroke; }
.ks-dot  { fill: var(--color-bg-solid); stroke: var(--color-accent); stroke-width: 1; }
.ks-dot.current { fill: var(--color-accent); }

.ks-strip { position: relative; height: 16px; margin: 0 var(--space-1); }
.ks-strip::before {
    content: '';
    position: absolute; left: 0; right: 0; top: 50%; height: 1px;
    transform: translateY(-50%);
    background: var(--color-border-bright);
}
.ks-key {
    position: absolute; top: 50%;
    width: 8px; height: 8px; padding: 0;
    margin: -4px 0 0 -4px;
    background: var(--color-bg-solid);
    border: 1px solid var(--color-accent);
    transform: rotate(45deg);
    cursor: pointer;
}
.ks-key:hover { transform: rotate(45deg) scale(1.3); }
.ks-key.current { background: var(--color-accent); }
.ks-key:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 3px; }
.ks-playhead {
    position: absolute; top: 0; bottom: 0; width: 1px;
    background: var(--color-text);
    transform: translateX(-50%);
    pointer-events: none;
}

.ks-bar { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
.ks-steps { display: inline-flex; gap: 2px; }
.ks-step {
    height: 22px;
    padding: 0 var(--space-2);
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    color: var(--color-text-secondary);
    font: inherit;
    font-size: var(--font-size-xs);
    cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.ks-step:hover:not(:disabled) { background: var(--color-surface-2); color: var(--color-text); }
.ks-step:disabled { opacity: 0.3; cursor: default; }
.ks-step:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

.ks-status {
    flex: none;
    font-size: var(--font-size-xs);
    color: var(--color-text-dim);
    white-space: nowrap;
}
.ks-status.on { color: var(--color-accent-text); }

.ks-link {
    margin-left: auto;
    background: none; border: 0; padding: 0;
    font: inherit; font-size: var(--font-size-xs);
    color: var(--color-text-secondary);
    cursor: pointer; white-space: nowrap;
}
.ks-link:hover { color: var(--color-accent-text); text-decoration: underline; }
.ks-link:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>