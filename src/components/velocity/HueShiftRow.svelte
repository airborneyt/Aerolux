<!-- src/components/velocity/HueShiftRow.svelte -->
<script>
import { editor } from '../../stores/velocity.svelte.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { pushUndo } from '../../stores/velocityActions.svelte.js';
import { t } from '../../stores/locale.svelte.js';

function reset() {
    if (editor.hueShift !== 0) {
        pushUndo()
        editor.hueShift = 0;
        showToast(t('toasts.velocity.hueShiftReset'), 'info', 1500);
    } else {
        showToast(t('toasts.velocity.nothingToReset'), 'info', 1500);
    }    
}
</script>

<div class="al-hue-row" style="display:flex;align-items:center;gap:8px;margin-top:8px;flex-wrap:wrap">
    <span class="al-label" style="margin:0;min-width:60px">{t('velocity.hueShift')}</span>
    <input type="range" min="0" max="360" step="1"
        bind:value={editor.hueShift} style="flex:1" />
    <span class="al-val">{editor.hueShift}°</span>
    <button class="al-btn" onclick={reset}
        style="padding:4px 8px;font-size:11px">{t('velocity.reset')}</button>
</div>