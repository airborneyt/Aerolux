<!-- src/components/velocity/TintPanel.svelte -->
<script>
import { editor } from '../../stores/velocity.svelte.js';
import { toHex } from '../../lib/aerolux/velocity/palette.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { t } from '../../stores/locale.svelte.js';

const tintColour = $derived(
    editor.tint.ci !== null
        ? toHex(
            (editor.palette[editor.tint.ci] ?? editor.palette[0]).r,
            (editor.palette[editor.tint.ci] ?? editor.palette[0]).g,
            (editor.palette[editor.tint.ci] ?? editor.palette[0]).b
          )
        : 'rgba(255,255,255,0.05)'
);

const tintLabel = $derived(
    editor.tint.ci !== null ? `#${editor.tint.ci} ${tintColour}` : t('velocity.none')
);

const fades = $derived([
    { value: 'none',   label: t('velocity.none') },
    { value: 'in',     label: t('velocity.tintFadeIn') },
    { value: 'out',    label: t('velocity.tintFadeOut') },
    { value: 'centre', label: t('velocity.tintFadeCentre') },
]);

function clearTint() {
    if (editor.tint.ci !== null) {
        editor.tint.ci   = null;
        editor.tint.fade = null;
        editor.pickingTint = false;
        showToast(t('toasts.velocity.tintCleared'), 'info', 1500)
    } else {
        showToast(t('toasts.velocity.nothingToClear'), 'info' , 1500)
    }
    
}
</script>

<div class="al-card al-settings-card">
    <p class="al-label">{t('velocity.tint')}</p>
    <div class="al-range-row">
        <input type="range" min="0" max="100" step="1" bind:value={editor.tint.str} />
        <span class="al-val">{editor.tint.str}%</span>
    </div>
    <div class="al-tint-row">
        <div class="al-colour-dot" style="background:{tintColour}"></div>
        <button
            class="al-btn {editor.pickingTint ? 'al-btn-amber' : ''}"
            onclick={() => editor.pickingTint = !editor.pickingTint}
        >{editor.pickingTint ? t('common.cancel') : t('velocity.tintPick')}</button>
        <button class="al-btn" onclick={clearTint}>{t('velocity.clear')}</button>
        <span class="al-dim">{tintLabel}</span>
    </div>
    {#if editor.pickingTint}
        <p class="al-hint-text al-amber">{t('velocity.tintPickHint')}</p>
    {/if}
    <p class="al-label" style="margin-top:10px">{t('velocity.fade')}</p>
    <div class="al-pill-group">
        {#each fades as f}
            <button
                class="al-pill {(editor.tint.fade ?? 'none') === f.value ? 'active' : ''}"
                onclick={() => editor.tint.fade = f.value === 'none' ? null : f.value}
            >{f.label}</button>
        {/each}
    </div>
</div>