<!-- src/components/studio/controls/SelectControl.svelte -->
<script>
import { t } from '../../../stores/locale.svelte.js';
let { label = '', ariaLabel = '', value = '', options = [], hint = '', onchange = () => {} } = $props();
</script>

<div class="sel-wrap">
    {#if label}<p class="al-label">{label}</p>{/if}
    {#if hint}<p class="al-hint-text" style="margin-bottom:6px">{hint}</p>{/if}
    <select class="al-select" aria-label={ariaLabel || label || t('studio.control.chooseOption')} value={value} onchange={e => onchange(e.target.value)}>
        {#each options as opt}
            <option value={opt.value}>{opt.labelKey ? t(opt.labelKey) : opt.label}</option>
        {/each}
    </select>
</div>

<style>
.sel-wrap { display: flex; flex-direction: column; gap: 4px; }
:global(.sel-wrap select.al-select) { width: 100%; min-width: 0; min-height: 30px; padding-inline: 9px 26px; }
</style>
