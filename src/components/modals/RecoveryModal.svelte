<!-- src/components/modals/RecoveryModal.svelte -->
<script>
import { recoveryPrompt, resolveRecoveryPrompt } from '../../lib/aerolux/crash-recovery.svelte.js';
import { t, formatTime } from '../../stores/locale.svelte.js';

const projectName = $derived(recoveryPrompt.data?.name ?? t('modals.recovery.untitled'));
const savedAtLabel = $derived(
    recoveryPrompt.data?.savedAt
        ? formatTime(new Date(recoveryPrompt.data.savedAt), { hour: '2-digit', minute: '2-digit' })
        : ''
);
</script>

{#if recoveryPrompt.open}
<div class="rcm-overlay">
    <div class="rcm-modal">
        <span class="rcm-icon">⚠</span>
        <h2 class="rcm-title">{t('modals.recovery.title')}</h2>
        <p class="rcm-subtitle">
            {t('modals.recovery.unsavedChangesTo')} <strong>"{projectName}"</strong> {t('modals.recovery.fromLastSession')}
            {#if savedAtLabel}({t('modals.recovery.autosavedAround')} {savedAtLabel}){/if}.
            {t('modals.recovery.recoverQuestion')}
        </p>

        <div class="rcm-actions">
            <button class="al-btn al-btn-ghost" onclick={() => resolveRecoveryPrompt('discard')}>
                {t('modals.recovery.discard')}
            </button>
            <button class="al-btn al-btn-blue" onclick={() => resolveRecoveryPrompt('restore')}>
                {t('modals.recovery.restore')}
            </button>
        </div>
    </div>
</div>
{/if}

<style>
.rcm-overlay {
    position:        fixed;
    inset:           0;
    z-index:         2100;
    display:         flex;
    align-items:     center;
    justify-content: center;
    background:      var(--color-glass-overlay);
    backdrop-filter:         blur(10px) saturate(1.2);
    -webkit-backdrop-filter: blur(10px) saturate(1.2);
    animation:       al-overlay-in var(--duration-enter) var(--ease-out) both;
}

.rcm-modal {
    background:              var(--color-glass-modal);
    border:                  1px solid var(--color-warning-border);
    border-radius:           var(--radius-xl);
    padding:                 var(--space-6);
    width:                   min(90vw, 440px);
    backdrop-filter:         blur(20px) saturate(1.4);
    -webkit-backdrop-filter: blur(20px) saturate(1.4);
    box-shadow:              var(--shadow-modal);
    animation:               al-modal-in var(--duration-enter) var(--ease-spring) both;
    text-align:              left;
}

.rcm-icon {
    display:       block;
    font-size:     28px;
    margin-bottom: var(--space-3);
    color:         var(--color-warning);
}

.rcm-title {
    font-size:     var(--font-size-lg);
    font-weight:   var(--font-weight-semibold);
    margin-bottom: var(--space-2);
}

.rcm-subtitle {
    font-size:     var(--font-size-sm);
    color:         var(--color-text-secondary);
    line-height:   var(--line-height-base);
    margin-bottom: var(--space-5);
}

.rcm-actions {
    display:         flex;
    justify-content: right;
    gap:             var(--space-2);
}
</style>