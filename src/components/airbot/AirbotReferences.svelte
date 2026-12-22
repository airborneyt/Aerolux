<script>
import { airbot } from '../../stores/airbot/airbot.svelte.js';
import { t } from '../../stores/locale.svelte.js';

let { references = [] } = $props();
</script>

{#if references?.length}
    <div class="ar-list">
        <p class="ar-heading">{t('airbot.references.title')}</p>
        <div class="ar-links">
            {#each references as ref (ref.docPath + '::' + (ref.heading ?? ''))}
                <button class="ar-link" title={t('airbot.references.open', { title: ref.title })} onclick={() => airbot().openDoc(ref.docPath, ref.heading ?? null)}>
                    <span class="ar-n">{ref.n ?? '·'}</span>
                    <span>{ref.title}{ref.heading ? ` — ${ref.heading}` : ''}</span>
                </button>
            {/each}
        </div>
    </div>
{/if}

<style>
.ar-list { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.ar-heading { margin: 0; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--color-text-secondary); }
.ar-links { display: flex; flex-wrap: wrap; gap: 5px; }
.ar-link {
    display: inline-flex; align-items: center; gap: 5px;
    max-width: 100%; padding: 4px 9px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-0);
    color: var(--color-text-secondary);
    font: inherit; font-size: 11px; line-height: 1.35; text-align: left; cursor: pointer;
    overflow-wrap: anywhere;
}
.ar-link:hover { color: var(--color-text); border-color: var(--color-accent-border); background: var(--color-surface-2); }
.ar-n { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 15px; height: 15px; padding: 0 3px; border-radius: var(--radius-full); background: var(--color-surface-2); font-size: 9px; font-variant-numeric: tabular-nums; }
.ar-link:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
</style>
