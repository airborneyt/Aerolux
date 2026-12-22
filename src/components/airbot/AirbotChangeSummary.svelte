<script>
import { t } from '../../stores/locale.svelte.js';
let { summaries = [] } = $props();
let picked = $state(null);
let showAll = $state(false);
const current = $derived(summaries.find(s => s.variationId === picked) ?? summaries[0] ?? null);
</script>

{#if !summaries.length}
    <p class="cs-empty">{t('airbot.summary.emptyGenerate')}</p>
{:else if current}
    <div class="cs-tabs" role="tablist" aria-label={t('airbot.summary.candidateChangesAria')}>
        {#each summaries as s (s.variationId)}
            <button class="cs-tab {current.variationId === s.variationId ? 'on' : ''}" role="tab"
                aria-selected={current.variationId === s.variationId}
                onclick={() => (picked = s.variationId)}>{s.labelKey ? t(s.labelKey) : s.label}</button>
        {/each}
    </div>

    <h5 class="cs-h">{t('airbot.summary.graphChanges')}</h5>
    {#if current.lines.length}
        <ul class="cs-list">{#each current.lines as line}<li>{line.key ? t(line.key, line.params) : line.text ?? line}</li>{/each}</ul>
    {:else}
        <p class="cs-empty">{t('airbot.summary.noGraphChanges')}</p>
    {/if}

    <h5 class="cs-h">{t('airbot.summary.parametersChanged')}</h5>
    {#if current.paramRows.length}
        <div class="cs-rows">
            {#each current.paramRows as r}
                <div class="cs-row">
                    <span class="cs-node">{r.nodeId}</span>
                    <span class="cs-key">{r.key}</span>
                    <span class="cs-val"><span class="cs-from">{r.from}</span> <span aria-hidden="true">→</span> <span class="cs-to">{r.to}</span></span>
                </div>
            {/each}
        </div>
    {:else}
        <p class="cs-empty">{t('airbot.summary.noParametersChanged')}</p>
    {/if}

    <button class="cs-link" onclick={() => (showAll = !showAll)}>{showAll ? t('airbot.summary.hideEveryNode') : t('airbot.summary.showEveryNode')}</button>
    {#if showAll}
        {#each current.nodes as node}
            <div class="cs-block">
                <strong class="cs-block-title">{node.nodeId}{node.label ? ` · ${node.label}` : ''}</strong>
                {#each node.params as p}
                    <div class="cs-row"><span class="cs-key">{p.key}</span><span class="cs-val cs-to">{p.value}</span></div>
                {/each}
            </div>
        {/each}
    {/if}
{/if}

<style>
.cs-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 10px; min-width: 0; }
.cs-tab { height: 24px; max-width: 100%; padding: 0 10px; border-radius: var(--radius-full); border: 1px solid var(--color-border); background: var(--color-surface-0); color: var(--color-text-secondary); font: inherit; font-size: 11px; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth); }
.cs-tab:hover:not(.on) { background: var(--color-surface-1); color: var(--color-text); }
.cs-tab.on { background: var(--color-surface-2); border-color: var(--color-border-bright); color: var(--color-text); box-shadow: var(--shadow-btn); }
.cs-h { margin: 12px 0 6px; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--color-text-secondary); }
.cs-list { margin: 0; padding-left: 17px; font-size: 12px; line-height: 1.55; color: var(--color-text-secondary); }
.cs-rows { border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface-0); overflow: hidden; }
.cs-row { display: flex; flex-wrap: wrap; gap: 2px 9px; align-items: baseline; min-width: 0; padding: 6px 8px; font: 11px/1.4 'Syne', monospace; color: var(--color-text-secondary); }
.cs-row + .cs-row { border-top: 1px solid var(--color-border); }
.cs-node { color: var(--color-text); font-weight: 500; overflow-wrap: anywhere; min-width: 0; }
.cs-key { color: var(--color-text-secondary); overflow-wrap: anywhere; min-width: 0; }
.cs-val { min-width: 0; overflow-wrap: anywhere; }
.cs-from { color: var(--color-text-secondary); }
.cs-to { color: var(--color-accent-text); }
.cs-block { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--color-border); font-size: 11px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cs-block .cs-row { padding: 0; border: 0; }
.cs-block-title { overflow-wrap: anywhere; font-size: 11px; color: var(--color-text); }
.cs-link { margin-top: 10px; background: none; border: 0; padding: 0; color: var(--color-text-secondary); font: inherit; font-size: 11px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.cs-link:hover { color: var(--color-text); }
.cs-empty { margin: 0; font-size: 11px; line-height: 1.5; color: var(--color-text-secondary); }
.cs-tab:focus-visible, .cs-link:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
</style>