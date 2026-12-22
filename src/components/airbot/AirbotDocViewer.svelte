<script>
import { tick, onMount } from 'svelte';
import { airbotView, airbot } from '../../stores/airbot/airbot.svelte.js';
import { getDocument, knowledgeVersion, loadCorpus } from '../../lib/aerolux/airbot/knowledge/retrieval.js';
import { parseMarkdownBlocks, docSlugify } from '../../lib/aerolux/airbot/knowledge/docViewer.js';
import { t } from '../../stores/locale.svelte.js';

const v = $derived(airbotView.value);
const viewer = $derived(v?.docViewer ?? { open: false, docPath: null, heading: null });
let corpusReady = $state(false);
onMount(() => {
    void loadCorpus().then(() => { corpusReady = true; }).catch(() => {});
});
const doc = $derived(viewer.open && corpusReady ? getDocument(viewer.docPath) : null);
const blocks = $derived(doc ? parseMarkdownBlocks(doc.markdown) : []);
const version = $derived(corpusReady ? knowledgeVersion() : null);
let bodyEl = $state(null);

$effect(() => {
    const key = `${viewer.open}|${viewer.docPath ?? ''}|${viewer.heading ?? ''}`;
    if (!viewer.open || !key) return;
    tick().then(() => {
        if (!bodyEl) return;
        const anchor = viewer.heading ? docSlugify(viewer.heading) : null;
        const target = anchor ? bodyEl.querySelector(`[data-anchor="${anchor}"]`) : null;
        if (target) target.scrollIntoView({ block: 'start' });
        else bodyEl.scrollTop = 0;
    }).catch(() => {});
});

function closeOnKey(e) {
    if (e.key === 'Escape' && viewer.open) {
        e.stopPropagation();
        airbot().closeDoc();
    }
}
</script>

<svelte:window onkeydown={closeOnKey} />

{#if viewer.open}
    <div class="dv-backdrop" role="dialog" aria-modal="true" tabindex="-1" aria-label={doc?.title ?? t('airbot.docs.title')} onclick={(e) => { if (e.target === e.currentTarget) airbot().closeDoc(); }} onkeydown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); airbot().closeDoc(); } }}>
        <div class="dv">
            <header class="dv-head">
                <div class="dv-title-wrap">
                    <span class="dv-kicker">{t('airbot.docs.offline', { version })}</span>
                    <strong>{doc?.title ?? t('airbot.docs.title')}</strong>
                    {#if doc}
                        <span class="dv-meta">{doc.category} · {doc.path}{doc.nodeId ? ` · ${doc.nodeId}` : ''}</span>
                    {/if}
                </div>
                <button class="dv-close" onclick={() => airbot().closeDoc()} aria-label={t('common.close')} title={t('common.close')}>✕</button>
            </header>
            <div class="dv-body" bind:this={bodyEl}>
                {#if !doc}
                    <p class="dv-empty">{t('airbot.docs.notFound')}</p>
                {:else}
                    {#each blocks as block, i (i)}
                        {#if block.type === 'heading'}
                            {#if block.level <= 1}
                                <h1 data-anchor={block.anchor}>{block.text}</h1>
                            {:else if block.level === 2}
                                <h2 data-anchor={block.anchor}>{block.text}</h2>
                            {:else if block.level === 3}
                                <h3 data-anchor={block.anchor}>{block.text}</h3>
                            {:else}
                                <h4 data-anchor={block.anchor}>{block.text}</h4>
                            {/if}
                        {:else if block.type === 'paragraph'}
                            <p>{block.text}</p>
                        {:else if block.type === 'list'}
                            {#if block.ordered}
                                <ol>{#each block.items as item, j (j)}<li>{item}</li>{/each}</ol>
                            {:else}
                                <ul>{#each block.items as item, j (j)}<li>{item}</li>{/each}</ul>
                            {/if}
                        {:else if block.type === 'code'}
                            <pre class="dv-code"><code>{block.text}</code></pre>
                        {:else if block.type === 'table'}
                            <div class="dv-table-wrap">
                                <table>
                                    <thead><tr>{#each block.headers as cell, j (j)}<th>{cell}</th>{/each}</tr></thead>
                                    <tbody>
                                        {#each block.rows as row, j (j)}
                                            <tr>{#each row as cell, k (k)}<td>{cell}</td>{/each}</tr>
                                        {/each}
                                    </tbody>
                                </table>
                            </div>
                        {:else if block.type === 'quote'}
                            <blockquote>{block.text}</blockquote>
                        {:else if block.type === 'hr'}
                            <hr />
                        {/if}
                    {/each}
                {/if}
            </div>
        </div>
    </div>
{/if}

<style>
.dv-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 12px; background: rgba(0, 0, 0, 0.55); backdrop-filter: blur(4px); }
.dv { width: min(660px, 100%); max-height: 100%; min-height: 0; display: flex; flex-direction: column; border-radius: var(--radius-lg); border: 1px solid var(--color-border-bright); background: var(--color-bg-solid); color: var(--color-text); box-shadow: var(--shadow-modal); overflow: hidden; }
.dv-head { flex: none; display: flex; align-items: flex-start; gap: 10px; padding: 11px 12px 10px 14px; border-bottom: 1px solid var(--color-border); background: var(--color-glass-header); }
.dv-title-wrap { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dv-kicker { font-size: 9px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--color-text-secondary); }
.dv-title-wrap strong { font-size: 13px; font-weight: 600; overflow-wrap: anywhere; }
.dv-meta { font-size: 10px; color: var(--color-text-secondary); overflow-wrap: anywhere; }
.dv-close { flex: none; width: 26px; height: 26px; border: 1px solid transparent; border-radius: var(--radius-full); background: transparent; color: var(--color-text-secondary); cursor: pointer; font: inherit; font-size: 11px; }
.dv-close:hover { background: var(--color-surface-2); border-color: var(--color-border); color: var(--color-text); }
.dv-body { flex: 1; min-height: 0; overflow: auto; padding: 14px 16px 20px; font-size: 12px; line-height: 1.65; color: var(--color-text); }
.dv-body h1 { margin: 0 0 10px; font-size: 17px; line-height: 1.25; }
.dv-body h2 { margin: 18px 0 6px; padding-top: 12px; border-top: 1px solid var(--color-border); font-size: 14px; line-height: 1.3; }
.dv-body h3 { margin: 14px 0 4px; font-size: 12.5px; }
.dv-body h4 { margin: 12px 0 4px; font-size: 12px; }
.dv-body h1:first-child, .dv-body h2:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
.dv-body p { margin: 0 0 9px; overflow-wrap: anywhere; }
.dv-body ul, .dv-body ol { margin: 0 0 9px; padding-left: 19px; }
.dv-body li { margin: 3px 0; overflow-wrap: anywhere; }
.dv-body blockquote { margin: 0 0 10px; padding: 6px 10px; border-left: 2px solid var(--color-accent-border); background: var(--color-surface-0); color: var(--color-text-secondary); }
.dv-body hr { border: 0; border-top: 1px solid var(--color-border); margin: 14px 0; }
.dv-code { margin: 0 0 10px; padding: 9px 11px; overflow: auto; border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-surface-0); font: 11px/1.5 'Syne', monospace; white-space: pre; }
.dv-table-wrap { margin: 0 0 10px; overflow-x: auto; border: 1px solid var(--color-border); border-radius: var(--radius-md); }
.dv-body table { border-collapse: collapse; width: 100%; font-size: 11px; }
.dv-body th, .dv-body td { padding: 6px 8px; border-bottom: 1px solid var(--color-border); text-align: left; vertical-align: top; overflow-wrap: anywhere; }
.dv-body th { background: var(--color-surface-1); font-weight: 600; }
.dv-body tr:last-child td { border-bottom: 0; }
.dv-empty { margin: 20px 0; text-align: center; color: var(--color-text-secondary); }
.dv-close:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
