<script>
import AirbotLoopPreview from './AirbotLoopPreview.svelte';

let { model, frames = [], onLoad, onDismiss, paused = false } = $props();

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
</script>

<article class="cc" aria-label="Candidate {model.label}">
    <div class="cc-strip" style:background={strip ?? 'var(--color-surface-2)'}></div>
    <div class="cc-body">
        <header class="cc-head">
            <span class="cc-name">{model.label}</span>
            <span class="cc-status tone-{model.status === 'ok' ? 'ok' : 'error'}">{model.statusText}</span>
        </header>
        <div class="cc-preview"><AirbotLoopPreview {frames} size={132} {paused} /></div>
        <ul class="cc-diff">{#each model.diffLines as line}<li>{line}</li>{/each}</ul>
        <p class="cc-meta">{model.litPercent}% lit{model.looksConstant ? ' · looks constant' : ''}</p>
        {#if model.error}<p class="cc-issue">{model.error}</p>{/if}
        {#each model.issues as issue}<p class="cc-issue">{issue}</p>{/each}
        {#if model.moreIssues}<p class="cc-issue">+{model.moreIssues} more</p>{/if}
        <div class="cc-actions">
            <button class="cc-load" disabled={!model.canLoad} title={model.loadReason ?? ''} onclick={onLoad}>Load</button>
            <button class="cc-dismiss" onclick={onDismiss}>Dismiss</button>
        </div>
    </div>
</article>

<style>
.cc {
    width: 220px;
    flex: none;
    display: flex;
    flex-direction: column;
    border-radius: var(--radius-lg);
    overflow: hidden;
    background: var(--color-surface-1);
    border: 1px solid var(--color-border);
    box-shadow: var(--shadow-card);
    transition: box-shadow var(--duration-base) var(--ease-smooth), border-color var(--duration-base) var(--ease-smooth);
}
.cc:hover { box-shadow: var(--shadow-card-hover); border-color: var(--color-border-bright); }
.cc-strip { height: 14px; flex: none; }
.cc-body { display: flex; flex-direction: column; gap: 6px; padding: 10px; }
.cc-head { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; font-size: 13px; }
.cc-name { font-weight: 600; }
.cc-status { font-size: 11px; }
.cc-preview { display: flex; justify-content: center; }
.cc-diff { list-style: none; margin: 0; padding: 0; font-size: 11px; color: var(--color-text-secondary); font-family: 'Syne', monospace; }
.cc-meta { font-size: 11px; color: var(--color-text-dim); margin: 0; font-family: 'Syne', monospace; }
.cc-issue { font-size: 11px; color: var(--color-warning); margin: 0; }
.cc-actions { display: flex; gap: 6px; margin-top: 2px; }
.cc-load, .cc-dismiss {
    flex: 1;
    height: 28px;
    border-radius: var(--radius-full);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    border: 1px solid var(--color-border-bright);
    background: var(--color-surface-2);
    color: var(--color-text-secondary);
}
.cc-load { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); font-weight: 600; }
.cc-load:hover:not(:disabled) { box-shadow: var(--glow-accent); }
.cc-dismiss:hover { color: var(--color-text); }
.cc-load:disabled { opacity: 0.4; cursor: not-allowed; }
.cc-load:focus-visible, .cc-dismiss:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.tone-ok { color: var(--color-success); }
.tone-error { color: var(--color-danger); }
</style>