<script>
import { airbotView, airbot } from '../../stores/airbot/airbot.svelte.js';
import { t } from '../../stores/locale.svelte.js';

let { actions = [] } = $props();
const v = $derived(airbotView.value);
const status = $derived(v?.actionStatus ?? {});
</script>

{#if actions?.length}
    <div class="al-list">
        <p class="al-heading">{t('airbot.actions.suggested')}</p>
        <div class="al-buttons">
            {#each actions as action (action.id)}
                {@const state = status[action.id]}
                <button
                    class="al-btn"
                    class:done={state?.ok}
                    class:failed={state && !state.ok && !state.pending}
                    disabled={state?.pending || state?.ok}
                    title={action.reason || action.label}
                    onclick={() => airbot().executeAction(action)}
                >
                    <span>{action.label}</span>
                    {#if state?.pending}<em>{t('airbot.actions.working')}</em>{/if}
                    {#if state?.ok}<em>{t('airbot.actions.applied')}</em>{/if}
                    {#if state && !state.ok && !state.pending}<em>{t('airbot.actions.failed')}</em>{/if}
                </button>
            {/each}
        </div>
    </div>
{/if}

<style>
.al-list { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.al-heading { margin: 0; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: var(--color-text-secondary); }
.al-buttons { display: flex; flex-wrap: wrap; gap: 6px; }
.al-btn {
    display: inline-flex; align-items: center; gap: 6px;
    min-height: 28px; padding: 0 12px;
    border-radius: var(--radius-full);
    border: 1px solid var(--color-border-bright);
    background: var(--color-surface-2);
    color: var(--color-text);
    font: inherit; font-size: 11px; cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), box-shadow var(--duration-fast) var(--ease-smooth);
}
.al-btn:hover:not(:disabled) { border-color: var(--color-accent-border); box-shadow: var(--glow-accent); }
.al-btn:disabled { cursor: default; opacity: 0.72; }
.al-btn.done { border-color: var(--color-success); color: var(--color-success); }
.al-btn.failed { border-color: var(--color-danger); color: var(--color-danger); }
.al-btn em { font-style: normal; font-size: 10px; opacity: 0.8; }
.al-btn:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
