<!-- src/components/velocity/AutomationPanel.svelte -->
<script>
import PythonPanel        from './PythonPanel.svelte';
import AirbotAgenticPanel from './AirbotAgenticPanel.svelte';
import { t } from '../../stores/locale.svelte.js';

let mode = $state('python');
</script>


<div class="al-card-header">
    <h3 class="al-card-title">{t('velocity.automation')}</h3>
    <div style="display:flex;gap:6px;align-items:center">
        <span class="al-label" style="margin:0">{t('velocity.automationMode')}</span>
        <div class="al-sort-tabs" id="auto-mode-tabs">
            <button
                class="al-stab {mode === 'python' ? 'active' : ''}"
                onclick={() => mode = 'python'}
            >{t('velocity.automationPython')}</button>
            <button
                class="al-stab {mode === 'airbot' ? 'active' : ''}"
                onclick={() => mode = 'airbot'}
            >{t('velocity.automationAirbot')}</button>
        </div>
    </div>
</div>


{#if mode === 'python'}
    <PythonPanel />
{:else}
    <AirbotAgenticPanel />
{/if}