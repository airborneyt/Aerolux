<script>
import AirbotLoopPreview from './AirbotLoopPreview.svelte';
import { t } from '../../stores/locale.svelte.js';

let { model, frames = [], onLoad, onDismiss, paused = false, compact = false } = $props();

function stripFrom(frame) {
    if (!(frame instanceof Map)) return null;
    const stops = [];
    for (let x = 1; x <= 8; x++) {
        const c = frame.get(50 + x);
        stops.push(c ? `rgb(${Math.round(c[0] / 63 * 255)}, ${Math.round(c[1] / 63 * 255)}, ${Math.round(c[2] / 63 * 255)})` : 'rgb(20, 22, 34)');
    }
    return `linear-gradient(90deg, ${stops.join(', ')})`;
}

const strip = $derived(stripFrom(frames[0]));
const displayLabel = $derived(model.labelKey ? t(model.labelKey) : model.label);
</script>

<article class="cc" class:cc-compact={compact} aria-label={t('airbot.candidate.ariaLabel', { label: displayLabel })}>
    <div class="cc-strip" style:background={strip ?? 'var(--color-surface-2)'}></div>
    <div class="cc-body">
        <header class="cc-head">
            <span class="cc-name">{displayLabel}</span>
            <span class="cc-status tone-{model.status === 'ok' ? 'ok' : 'error'}">{model.statusText}</span>
        </header>
        <div class="cc-preview"><AirbotLoopPreview {frames} size={compact ? 96 : 132} {paused} /></div>
        {#if !compact}
            <ul class="cc-diff" title={model.diffEntries.map(e => e.key ? t(e.key, e.params) : e.text).join('\n')}>{#each model.diffEntries as entry}<li>{entry.key ? t(entry.key, entry.params) : entry.text}</li>{/each}</ul>
        {/if}
        <p class="cc-meta">{model.looksConstant ? t('airbot.candidate.litPercentConstant', { percent: model.litPercent }) : t('airbot.candidate.litPercent', { percent: model.litPercent })}</p>
        {#if !compact}
            {#if model.error}<p class="cc-issue">{model.error}</p>{/if}
            {#each model.issues as issue}<p class="cc-issue">{issue}</p>{/each}
            {#if model.moreIssues}<p class="cc-issue">{t('airbot.candidate.moreIssues', { count: model.moreIssues })}</p>{/if}
        {/if}
        <div class="cc-actions">
            <button class="cc-load" disabled={!model.canLoad} title={model.loadReason ?? ''} onclick={onLoad}>{t('airbot.load')}</button>
            <button class="cc-dismiss" onclick={onDismiss}>{t('airbot.dismiss')}</button>
        </div>
    </div>
</article>

<style>
.cc {
    width: 228px;
    flex: none;
    display: flex;
    flex-direction: column;
    border-radius: var(--radius-lg);
    overflow: hidden;
    background: var(--color-surface-1);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-card);
    scroll-snap-align: start;
    transition: box-shadow var(--duration-base) var(--ease-smooth), border-color var(--duration-base) var(--ease-smooth);
}
.cc-compact { width: 176px; }
.cc:hover { box-shadow: var(--shadow-card-hover); border-color: var(--color-border-bright); }
.cc:focus-within { border-color: var(--color-accent-border); }
.cc-strip { height: 16px; flex: none; }
.cc-compact .cc-strip { height: 12px; }
.cc-body { display: flex; flex-direction: column; gap: 7px; padding: 11px 12px 12px; }
.cc-compact .cc-body { gap: 6px; padding: 9px 10px 10px; }
.cc-head { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; font-size: 12px; }
.cc-compact .cc-head { flex-direction: column; gap: 1px; }
.cc-name { font-weight: 600; }
.cc-status { font-size: 10px; font-variant-numeric: tabular-nums; }
.cc-preview { display: flex; justify-content: center; }
.cc-diff { list-style: none; margin: 0; padding: 0; max-height: 50px; overflow: hidden; font-size: 10px; line-height: 1.45; color: var(--color-text-secondary); font-family: 'Syne', monospace; }
.cc-meta { font-size: 10px; color: var(--color-text-secondary); margin: 0; font-family: 'Syne', monospace; font-variant-numeric: tabular-nums; }
.cc-issue { font-size: 11px; line-height: 1.45; color: var(--color-warning); margin: 0; }
.cc-actions { display: flex; gap: 6px; margin-top: 3px; }
.cc-load, .cc-dismiss {
    flex: 1;
    height: 28px;
    border-radius: var(--radius-full);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    border: 1px solid var(--color-border-bright);
    background: var(--color-surface-2);
    color: var(--color-text-secondary);
    transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth), box-shadow var(--duration-fast) var(--ease-smooth);
}
.cc-compact .cc-load, .cc-compact .cc-dismiss { height: 26px; }
.cc-load { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); font-weight: 600; }
.cc-load:hover:not(:disabled) { box-shadow: var(--glow-accent); }
.cc-dismiss:hover { background: var(--color-surface-3); color: var(--color-text); }
.cc-load:disabled { opacity: 0.4; cursor: not-allowed; }
.cc-load:focus-visible, .cc-dismiss:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.tone-ok { color: var(--color-success); }
.tone-error { color: var(--color-danger); }
</style>
