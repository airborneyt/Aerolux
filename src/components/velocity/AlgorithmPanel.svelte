<!-- src/components/velocity/AlgorithmPanel.svelte -->
<script>
import { editor } from '../../stores/velocity.svelte.js';
import { t } from '../../stores/locale.svelte.js';

const algos = $derived([
    { value: 'rgb', label: t('velocity.algorithmRgbNearest') },
    { value: 'lab', label: t('velocity.algorithmPerceptual') },
    { value: 'hsl', label: t('velocity.algorithmHslPath') },
    { value: 'stepped', label: t('velocity.algorithmStepped') },
    { value: 'vivid', label: t('velocity.algorithmVivid') },
]);

const hslDirs = $derived([
    { value: 'shortest', label: t('velocity.directionShortest') },
    { value: 'longest', label: t('velocity.directionLongest') }
]);
</script>

<div class="al-card al-settings-card">
    <p class="al-label">{t('velocity.algorithm')}</p>

    <div class="al-pill-group">
        {#each algos as algo}
            <button
                class="al-pill"
                class:active={editor.algorithm === algo.value}
                onclick={() => editor.algorithm = algo.value}
            >{algo.label}</button>
        {/each}
    </div>

    {#if editor.algorithm === 'hsl'}
        <div style="margin-top:10px">
            <p class="al-label">{t('velocity.hslDirection')}</p>
            <div class="al-pill-group">
                {#each hslDirs as dir}
                    <button
                        class="al-pill"
                        class:active={editor.hslDir === dir.value}
                        onclick={() => editor.hslDir = dir.value}
                    >{dir.label}</button>
                {/each}
            </div>
        </div>
    {/if}
</div>