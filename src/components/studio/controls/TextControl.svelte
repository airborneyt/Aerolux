<!-- src/components/studio/controls/TextControl.svelte -->
<script>
import { t } from '../../../stores/locale.svelte.js';
let { label = '', ariaLabel = '', value = '', hint = '', maxLength = 128, onchange = () => {} } = $props();
</script>

<div class="txt-wrap">
    {#if label}<p class="al-label">{label}</p>{/if}
    {#if hint}<p class="al-hint-text" style="margin-bottom:6px">{hint}</p>{/if}
    <input class="al-text-input" aria-label={ariaLabel || label || t('kinetic.param.text.text.label')} type="text" value={value} maxlength={maxLength}
        oninput={e => onchange(e.currentTarget.value)} />
</div>

<style>
.txt-wrap { display:flex; flex-direction:column; gap:4px; }
:global(.txt-wrap input.al-text-input) { width:100%; min-width:0; min-height:32px; padding-inline:9px; }
</style>
