<script>
import { settings, saveSetting, resolvedAppearanceMode } from '../../stores/settings.svelte.js';
import { t } from '../../stores/locale.svelte.js';
import { rememberSettingsCategory } from '../../lib/aerolux/remember-settings-category.js';
import {
    APPEARANCE_COLLECTIONS, previewColours, getAppearancePreset, isCustomized, setAppearancePreset, resetAppearance, randomizeAppearance,
} from '../../stores/theme.svelte.js';

let { section } = $props();
const modes = ['light', 'dark'];
let resolvedMode = $derived(resolvedAppearanceMode(settings.theme.mode));
let randomStyle = $state('random');
let generationFailed = $state(false);

async function randomize() {
    generationFailed = !(await randomizeAppearance(randomStyle));
}
function familyLabel(mode) {
    return t(mode === 'light' ? 'appearance.lightFamily' : 'appearance.darkFamily');
}

function variantsFor(mode, collection) {
    const selected = getAppearancePreset(mode);
    const otherMode = mode === 'light' ? 'dark' : 'light';
    const belongs = APPEARANCE_COLLECTIONS[otherMode].find(c => c.id === collection.id)?.variants.includes(selected);
    return belongs && !collection.variants.includes(selected) ? [...collection.variants, selected] : collection.variants;
}

const controls = [
    { key: 'windowTransparency', min: 0, max: 90, fallback: 0 },
    { key: 'glass', min: 0, max: 100, fallback: 50 },
    { key: 'blur', min: 0, max: 150, fallback: 100 },
    { key: 'corners', min: 50, max: 150, fallback: 100 },
    { key: 'borders', min: 25, max: 100, fallback: 50 },
    { key: 'scale', min: 90, max: 115, fallback: 100 },
    { key: 'speed', min: 75, max: 125, fallback: 100, motion: true },
];

function valueFor(control) {
    if (control.motion) return settings.motion.speed ?? control.fallback;
    if (control.key === 'saturation') {
        return settings.theme.saturation ?? (resolvedMode === 'light' ? 85 : 88);
    }
    return settings.theme[control.key] ?? control.fallback;
}

function update(control, event) {
    const value = Number(event.currentTarget.value);
    saveSetting((control.motion ? 'motion.' : 'theme.') + control.key, value);
}
</script>

{#if section === 'presets'}
    <div class="preset-section">
        <div class="preset-heading"><span class="al-setting-label">{t('appearance.presets')}</span></div>
        <div class="al-setting-row random-row">
            <label class="al-setting-label" for="random-style">{t('appearance.randomStyle')}</label>
            <div class="random-controls">
                <select id="random-style" class="al-select" bind:value={randomStyle}>
                    <option value="random">{t('appearance.randomAny')}</option>
                    <option value="solid">{t('gradient.solid')}</option>
                    <option value="translucent">{t('settings.general.windowTransparency')}</option>
                    <option value="gradient">{t('gradient.title')}</option>
                </select>
                <button class="al-btn al-btn-sm" onclick={randomize}>{t('appearance.randomize')}</button>
            </div>
        </div>
        {#if generationFailed}<p role="status">{t('appearance.randomFailed')}</p>{/if}
        {#each modes as mode}
            <details class="mode-family" use:rememberSettingsCategory={{ key: 'appearance.' + mode, open: resolvedMode === mode }}>
                <summary>
                    <span>{familyLabel(mode)}</span>
                    <span class="family-current">{settings.theme.profiles[mode].customName || t('appearance.' + getAppearancePreset(mode))}{getAppearancePreset(mode) !== 'custom' && isCustomized(mode) ? ' · ' + t('appearance.custom') : ''}</span>
                </summary>
                {#each APPEARANCE_COLLECTIONS[mode] as collection}
                    <details class="collection" use:rememberSettingsCategory={{ key: 'appearance.' + mode + '.' + collection.id, open: variantsFor(mode, collection).includes(getAppearancePreset(mode)) }}>
                        <summary>{t('appearance.family' + collection.id[0].toUpperCase() + collection.id.slice(1))}</summary>
                        <div class="presets" role="group" aria-label={familyLabel(mode) + ' · ' + t('appearance.family' + collection.id[0].toUpperCase() + collection.id.slice(1))}>
                            {#each variantsFor(mode, collection) as id}
                                {@const colours = previewColours(id, mode)}
                                <button class="preset" class:selected={getAppearancePreset(mode) === id}
                                    aria-pressed={getAppearancePreset(mode) === id}
                                    onclick={() => setAppearancePreset(id, mode)}>
                                    <span class="sample" class:light={mode === 'light'}
                                        style:--sample-accent={colours.accent}
                                        style:--sample-surface={colours.surface} aria-hidden="true">
                                        <span class="sample-bar"></span>
                                        <span class="sample-body"><i></i><i></i></span>
                                    </span>
                                    <span>{t('appearance.' + id)}</span>
                                </button>
                            {/each}
                        </div>
                    </details>
                {/each}
            </details>
        {/each}
    </div>
{:else}
    <details class="advanced" use:rememberSettingsCategory={{ key: 'appearance.advanced' }}>
        <summary>{t('appearance.advanced')}</summary>
        <div class="advanced-content">
            {#each controls as control}
                <div class="option">
                    <div>
                        <label for={'appearance-' + control.key}>{t('appearance.' + control.key)}</label>
                        <p>{t('appearance.' + control.key + 'Description')}</p>
                    </div>
                    <div class="slider">
                        <input id={'appearance-' + control.key} type="range"
                            min={control.min} max={control.max} step="1"
                            disabled={control.key === 'windowTransparency' && settings.theme.transparency === false}
                            value={valueFor(control)} oninput={e => update(control, e)} />
                        <span aria-hidden="true">{valueFor(control)}%</span>
                    </div>
                </div>
            {/each}
            <div class="option">
                <div>
                    <div class="al-setting-label" id="appearance-density">{t('appearance.density')}</div>
                    <p>{t('appearance.densityDescription')}</p>
                </div>
                <select class="al-select" aria-labelledby="appearance-density" value={settings.theme.density}
                    onchange={e => saveSetting('theme.density', e.currentTarget.value)}>
                    <option value="comfortable">{t('appearance.comfortable')}</option>
                    <option value="compact">{t('appearance.compact')}</option>
                </select>
            </div>
        </div>
    </details>
    <div class="reset-row">
        <button class="al-btn al-btn-sm" onclick={resetAppearance}>{t('appearance.reset')}</button>
    </div>
{/if}

<style>
.random-row, .random-controls { flex-wrap: wrap; gap: var(--space-2); }
.random-controls { display: flex; align-items: center; }
.random-controls .al-select { width: 150px; max-width: 100%; }
.preset-section { padding: var(--space-3) 0; }
.mode-family { border: 1px solid var(--color-border); border-radius: var(--radius-md); margin-top: var(--space-2); padding: var(--space-2) var(--space-3); }
.mode-family > summary { display: flex; align-items: center; gap: var(--space-2); }
.mode-family > summary::before { content: '▸'; }
.mode-family[open] > summary::before { content: '▾'; }
.family-current { margin-inline-start: auto; color: var(--color-text-secondary); font-size: var(--font-size-xs); font-weight: 400; }
.collection { margin: var(--space-2) 0; padding-inline-start: var(--space-3); }
.collection > summary { padding: var(--space-1) 0; }
.preset-heading { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-2); }
.presets { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-2); }
.preset {
    display: flex; flex-direction: column; gap: var(--space-2); text-align: start;
    padding: var(--space-2); border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-md); color: var(--color-text);
    background: var(--color-surface-0); font-size: var(--font-size-sm); cursor: pointer;
}
.preset.selected { border-color: var(--color-accent); box-shadow: inset 0 0 0 1px var(--color-accent); }
.sample {
    display: flex; flex-direction: column; gap: 4px; width: 100%; height: 42px;
    padding: 5px; border-radius: var(--radius-sm); background: var(--sample-surface);
    border: 1px solid #ffffff24;
}
.sample.light { border-color: #182d3924; }
.sample-bar { width: 40%; height: 5px; border-radius: 3px; background: var(--sample-accent); }
.sample-body { display: flex; gap: 4px; flex: 1; }
.sample-body i { display: block; width: 25%; border-radius: 3px; background: #ffffff20; }
.sample-body i + i { width: 60%; }
.light .sample-body i { background: #183c4820; }
.advanced { border-top: 1px solid var(--color-border); padding: var(--space-3) 0; }
summary { cursor: pointer; color: var(--color-text); font-size: var(--font-size-sm); font-weight: 600; }
.option, .reset-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); }
.option { padding: var(--space-3) 0; border-bottom: 1px solid var(--color-border); }
.option label { font-size: var(--font-size-md); font-weight: 500; }
.option p { margin: 2px 0 0; font-size: var(--font-size-sm); color: var(--color-text-secondary); }
.slider { display: flex; align-items: center; gap: var(--space-2); }
.slider span { min-width: 42px; text-align: end; font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.reset-row { padding: var(--space-2) 0 var(--space-3); }
button:focus-visible, summary:focus-visible, input:focus-visible, select:focus-visible {
    outline: 2px solid var(--color-accent); outline-offset: 2px;
}
@media (max-width: 620px) {
    .presets { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .option { flex-direction: column; align-items: flex-start; }
    .slider { width: 100%; }
    .slider input { flex: 1; min-width: 0; }
}
</style>
