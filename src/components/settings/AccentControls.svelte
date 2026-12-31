<script>
import { settings, saveSetting } from '../../stores/settings.svelte.js';
import {
    getResolvedAccentH, getAccentSaturation, getAccentLightness, applyTheme, resetAccent,
} from '../../stores/theme.svelte.js';
import { t } from '../../stores/locale.svelte.js';

let hue = $derived(getResolvedAccentH());
let saturation = $derived(getAccentSaturation());
let lightness = $derived(getAccentLightness());
const controls = [
    { key: 'accentH', label: 'accentHue', max: 359, unit: '°' },
    { key: 'saturation', label: 'saturation', max: 100, unit: '%' },
    { key: 'accentL', label: 'accentLightness', max: 100, unit: '%' },
];

function update(key, event) {
    saveSetting('theme.' + key, Number(event.currentTarget.value));
    applyTheme();
}
</script>

<div class="accent-controls">
    <div class="heading">
        <div>
            <div class="al-setting-label">{t('shared.accentColour')}</div>
            <p>{t('appearance.accentDescription')}</p>
        </div>
        <span class="swatch" style:background={'hsl(' + hue + ', ' + saturation + '%, ' + lightness + '%)'} aria-hidden="true"></span>
    </div>
    {#each controls as control}
        {@const value = control.key === 'accentH' ? hue : control.key === 'saturation' ? saturation : lightness}
        <div class="control">
            <label for={'custom-' + control.key}>{t('appearance.' + control.label)}</label>
            <input id={'custom-' + control.key} type="range" min="0" max={control.max} step="1"
                style:--track={control.key === 'saturation'
                    ? 'linear-gradient(to right, hsl(' + hue + ', 0%, ' + lightness + '%), hsl(' + hue + ', 100%, ' + lightness + '%))'
                    : control.key === 'accentL'
                        ? 'linear-gradient(to right, black, hsl(' + hue + ', ' + saturation + '%, 50%), white)'
                        : 'none'}
                {value} class:hue={control.key === 'accentH'} oninput={e => update(control.key, e)} />
            <span aria-hidden="true">{value}{control.unit}</span>
        </div>
    {/each}
    <button class="al-btn al-btn-ghost al-btn-sm" onclick={resetAccent}>{t('appearance.resetAccent')}</button>
</div>

<style>
.accent-controls { padding: var(--space-3) 0; border-bottom: 1px solid var(--color-border); }
.heading { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-3); }
p { margin: 2px 0 0; color: var(--color-text-secondary); font-size: var(--font-size-sm); }
.swatch { width: 36px; height: 36px; border: 1px solid var(--color-border-bright); border-radius: var(--radius-md); flex: none; }
.control { display: grid; grid-template-columns: minmax(90px, 1fr) minmax(80px, 2fr) 48px; align-items: center; gap: var(--space-3); margin-bottom: var(--space-2); font-size: var(--font-size-sm); }
.control input { width: 100%; min-width: 0; }
:global(.al-settings-page) .control input[type="range"] { width: 100%; flex: 1; }
.control input:not(.hue) { background: var(--track); }
.control span { text-align: end; color: var(--color-text-secondary); font-variant-numeric: tabular-nums; }
input.hue { appearance: none; height: 6px; border-radius: 8px; background: linear-gradient(to right, red, yellow, lime, cyan, blue, magenta, red); }
input:focus-visible, button:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 3px; }
</style>
