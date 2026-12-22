<!-- src/components/modals/UnsavedChangesModal.svelte -->
<script>
import { unsavedPrompt, resolveUnsavedPrompt } from '../../lib/aerolux/menu.svelte.js';
import { projects } from '../../stores/projects.svelte.js';
import { t } from '../../stores/locale.svelte.js';

const triggerCopy = {
    new:  'modals.unsaved.startingNew',
    open: 'modals.unsaved.openingAnother',
    exit: 'modals.unsaved.quitting',
};

const subtitle = $derived(
    t('modals.unsaved.subtitle', { action: t(triggerCopy[unsavedPrompt.pending] ?? 'modals.unsaved.thisAction') })
);
</script>

{#if unsavedPrompt.open}
<div class="ucm-overlay">
    <div class="ucm-modal">
        <h2 class="ucm-title">{t('modals.unsaved.title', { name: projects.currentName })}</h2>
        <p class="ucm-subtitle">{subtitle}</p>

        <div class="ucm-actions">
            <button class="al-btn al-btn-ghost" onclick={() => resolveUnsavedPrompt('cancel')}>
                {t('common.cancel')}
            </button>
            <button class="al-btn al-btn-danger" onclick={() => resolveUnsavedPrompt('discard')}>
                {t('modals.unsaved.dontSave')}
            </button>
            <button class="al-btn al-btn-blue" onclick={() => resolveUnsavedPrompt('save')}>
                {t('common.save')}
            </button>
        </div>
    </div>
</div>
{/if}

<style>
.ucm-overlay {
    position:        fixed;
    inset:           0;
    z-index:         9999;
    display:         flex;
    align-items:     center;
    justify-content: center;
    background:      var(--color-glass-overlay);
    backdrop-filter:         blur(10px) saturate(1.2);
    -webkit-backdrop-filter: blur(10px) saturate(1.2);
    animation:       al-overlay-in var(--duration-enter) var(--ease-out) both;
}

.ucm-modal {
    background:              var(--color-glass-modal);
    border:                  1px solid var(--color-border-bright);
    border-radius:           var(--radius-xl);
    padding:                 var(--space-6);
    width:                   min(90vw, 420px);
    backdrop-filter:         blur(20px) saturate(1.4);
    -webkit-backdrop-filter: blur(20px) saturate(1.4);
    box-shadow:              var(--shadow-modal);
    animation:               al-modal-in var(--duration-enter) var(--ease-spring) both;
}

.ucm-title {
    font-size:     var(--font-size-lg);
    font-weight:   var(--font-weight-semibold);
    margin-bottom: var(--space-2);
}

.ucm-subtitle {
    font-size:     var(--font-size-sm);
    color:         var(--color-text-secondary);
    line-height:   var(--line-height-base);
    margin-bottom: var(--space-5);
}

.ucm-actions {
    display:         flex;
    justify-content: flex-end;
    gap:             var(--space-2);
}
</style>