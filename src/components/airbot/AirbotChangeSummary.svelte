<script>
let { summaries = [] } = $props();
let picked = $state(null);
let showAll = $state(false);
const current = $derived(summaries.find(s => s.variationId === picked) ?? summaries[0] ?? null);
</script>

{#if !summaries.length}
    <p class="cs-empty">Generate candidates to see what each one changes.</p>
{:else if current}
    <div class="cs-tabs" role="tablist">
        {#each summaries as s (s.variationId)}
            <button class="cs-tab {current.variationId === s.variationId ? 'on' : ''}" role="tab" onclick={() => (picked = s.variationId)}>{s.label}</button>
        {/each}
    </div>

    <h5 class="cs-h">Graph changes</h5>
    {#if current.lines.length}
        <ul class="cs-list">{#each current.lines as line}<li>{line}</li>{/each}</ul>
    {:else}
        <p class="cs-empty">No graph changes.</p>
    {/if}

    <h5 class="cs-h">Parameters changed</h5>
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
        <p class="cs-empty">No parameters changed.</p>
    {/if}

    <button class="cs-link" onclick={() => (showAll = !showAll)}>{showAll ? 'Hide' : 'Show'} every node's parameters</button>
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
.cs-tabs { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; min-width: 0; }
.cs-tab { height: 26px; max-width: 100%; padding: 0 10px; border-radius: var(--radius-full); border: 1px solid var(--color-border); background: var(--color-surface-1); color: var(--color-text-secondary); font: inherit; font-size: 12px; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cs-tab.on { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); }
.cs-h { margin: 10px 0 4px; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-text-dim); }
.cs-list { margin: 0; padding-left: 18px; font-size: 12px; color: var(--color-text-secondary); }
.cs-rows { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.cs-row { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; min-width: 0; font: 11px/1.4 'Syne', monospace; color: var(--color-text-secondary); }
.cs-node, .cs-key { color: var(--color-text-dim); overflow-wrap: anywhere; min-width: 0; }
.cs-val { min-width: 0; overflow-wrap: anywhere; }
.cs-from { color: var(--color-text-dim); }
.cs-to { color: var(--color-accent-text); }
.cs-block { margin-top: 8px; padding-top: 6px; border-top: 1px solid var(--color-border); font-size: 12px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cs-block-title { overflow-wrap: anywhere; }
.cs-link { margin-top: 8px; background: none; border: 0; padding: 0; color: var(--color-text-dim); font: inherit; font-size: 11px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.cs-empty { margin: 0; font-size: 12px; color: var(--color-text-dim); }
</style>