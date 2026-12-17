<!-- src/components/velocity/StepsAndCurve.svelte -->
<script>
import { editor } from '../../stores/velocity.svelte.js';
import { t } from '../../stores/locale.svelte.js';

const easings = $derived([
    { value: 'linear',   label: t('velocity.easingLinear') },
    { value: 'easeIn',   label: t('velocity.easingEaseIn') },
    { value: 'easeOut',  label: t('velocity.easingEaseOut') },
    { value: 'sCurve',   label: t('velocity.easingSCurve') },
    { value: 'cubicIn',  label: t('velocity.easingCubicIn') },
    { value: 'cubicOut', label: t('velocity.easingCubicOut') },
    { value: 'sineIn',   label: t('velocity.easingSineIn') },
    { value: 'sineOut',  label: t('velocity.easingSineOut') },
    { value: 'sineBoth', label: t('velocity.easingSineBoth') },
    { value: 'expoIn',   label: t('velocity.easingExpoIn') },
    { value: 'expoOut',  label: t('velocity.easingExpoOut') },
    { value: 'bounce',   label: t('velocity.easingBounce') },
    { value: 'elastic',  label: t('velocity.easingElastic') },
]);

const envShapes = $derived([
    { value: 'none',      label: t('velocity.none') },
    { value: 'fade_in',   label: t('velocity.envFadeIn') },
    { value: 'fade_out',  label: t('velocity.envFadeOut') },
    { value: 'fade_both', label: t('velocity.envFadeBoth') },
    { value: 'bell',      label: t('velocity.envBell') },
    { value: 'valley',    label: t('velocity.envValley') },
]);

const showAttack  = $derived(['fade_in', 'fade_both'].includes(editor.envelope.shape));
const showRelease = $derived(['fade_out', 'fade_both'].includes(editor.envelope.shape));
const showSliders = $derived(editor.envelope.shape !== 'none');
</script>

<div class="al-card al-settings-card">
    <p class="al-label">{t('velocity.steps')} <span class="al-dim">({t('velocity.stepsMax', { max: 32 })})</span></p>
    <div class="al-range-row">
        <input type="range" min="2" max="32" step="1" bind:value={editor.steps} />
        <span class="al-val">{editor.steps}</span>
    </div>

    <p class="al-label" style="margin-top:10px">{t('velocity.curve')}</p>
    <div class="al-pill-group">
        {#each easings as e}
            <button
                class="al-pill {editor.easing === e.value ? 'active' : ''}"
                onclick={() => editor.easing = e.value}
            >{e.label}</button>
        {/each}
    </div>

    <p class="al-label">{t('velocity.brightnessEnvelope')}</p>
    <div class="al-pill-group" style="margin-bottom:10px">
        {#each envShapes as s}
            <button
                class="al-pill {editor.envelope.shape === s.value ? 'active' : ''}"
                onclick={() => editor.envelope.shape = s.value}
            >{s.label}</button>
        {/each}
    </div>

    {#if showSliders}
        {#if showAttack}
            <div class="al-range-row" style="margin-bottom:6px">
                <span class="al-label" style="margin:0;min-width:52px">{t('velocity.attack')}</span>
                <input type="range" min="0" max="100" step="1"
                    value={Math.round(editor.envelope.attack * 100)}
                    oninput={e => editor.envelope.attack = parseInt(e.target.value) / 100} />
                <span class="al-val">{Math.round(editor.envelope.attack * 100)}%</span>
            </div>
        {/if}
        {#if showRelease}
            <div class="al-range-row" style="margin-bottom:6px">
                <span class="al-label" style="margin:0;min-width:52px">{t('velocity.release')}</span>
                <input type="range" min="0" max="100" step="1"
                    value={Math.round(editor.envelope.release * 100)}
                    oninput={e => editor.envelope.release = parseInt(e.target.value) / 100} />
                <span class="al-val">{Math.round(editor.envelope.release * 100)}%</span>
            </div>
        {/if}
        <div class="al-range-row">
            <span class="al-label" style="margin:0;min-width:52px">{t('velocity.floor')}</span>
            <input type="range" min="0" max="100" step="1"
                value={Math.round(editor.envelope.floor * 100)}
                oninput={e => editor.envelope.floor = parseInt(e.target.value) / 100} />
            <span class="al-val">{Math.round(editor.envelope.floor * 100)}%</span>
        </div>
    {/if}
</div>