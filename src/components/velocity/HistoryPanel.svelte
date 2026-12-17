<!-- src/components/velocity/HistoryPanel.svelte -->
<script>
import { editor } from '../../stores/velocity.svelte.js';
import { historyEntries, clearHistory, pushUndo } from '../../stores/velocityActions.svelte.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { t, formatTime } from '../../stores/locale.svelte.js';
import GradientBar from '../shared/GradientBar.svelte';

function restore(entry) {
    pushUndo();
    editor.stops     = JSON.parse(JSON.stringify(entry.stops));
    editor.algorithm = entry.algorithm;
    editor.easing    = entry.easing;
    editor.steps     = entry.steps;
    editor.hslDir    = entry.hslDir    ?? editor.hslDir;
    editor.hueShift  = entry.hueShift  ?? 0;
    editor.tint      = entry.tint      ? { ...entry.tint }     : { ci: null, str: 0, fade: null };
    editor.envelope  = entry.envelope  ? { ...entry.envelope } : { shape: 'none', attack: 0.2, release: 0.2, floor: 0.0 };
    editor.selStop   = entry.stops[0].id;
    editor.nextId    = Math.max(...entry.stops.map(s => s.id)) + 1;
    showToast(t('toasts.velocity.historyRestored'), 'success', 1500);
}
</script>

<div class="al-card" id="history-panel">
    <div class="al-card-header">
        <h3 class="al-card-title">{t('velocity.historyTitle')}</h3>
        <button class="al-btn" onclick={() => { clearHistory(); showToast(t('toasts.velocity.historyCleared'),'info',1500); }}>
            {t('velocity.clear')}
        </button>
    </div>
    <p class="al-hint-text" style="margin-bottom:8px">
        {t('velocity.historyHint')}
    </p>

    <div class="al-history-list">
        {#if !historyEntries.list.length}
            <p class="al-hint-text" style="padding:4px">
                {t('velocity.historyEmpty')}
            </p>
        {:else}
            {#each historyEntries.list as entry}
                <div class="al-hist-item"
                    onclick={() => restore(entry)}
                    title={t('velocity.historyRestoreTitle', { time: formatTime(new Date(entry.ts)) })}
                >
                    <GradientBar
                        gradResult={entry.result}
                        palette={editor.palette}
                        height="18px"
                    />
                    <span class="al-hist-ts">
                        {formatTime(new Date(entry.ts),
                            { hour: '2-digit', minute: '2-digit' })}
                    </span>
                </div>
            {/each}
        {/if}
    </div>
</div>