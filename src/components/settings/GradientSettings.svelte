<script>
import { settings, saveSetting, resolvedAppearanceMode } from '../../stores/settings.svelte.js';
import { applyTheme } from '../../stores/theme.svelte.js';
import { defaultGradient, gradientCSS } from '../../lib/aerolux/theme-gradient.js';
import { rememberSettingsCategory } from '../../lib/aerolux/remember-settings-category.js';
import { t } from '../../stores/locale.svelte.js';
import GradientEditor from './GradientEditor.svelte';

let gradient = $derived(settings.theme.gradient);
function update(value) {
    saveSetting('theme.gradient', value);
    applyTheme();
}
function toggle(enabled) {
    update(enabled ? defaultGradient(resolvedAppearanceMode(settings.theme.mode)) : null);
}
</script>

<details class="gradients" use:rememberSettingsCategory={{ key: 'appearance.gradients' }}>
    <summary>{t('gradient.title')}</summary>
    <div class="al-setting-row">
        <div class="al-setting-label">{t('gradient.enable')}</div>
        <label class="al-toggle-wrap">
            <input type="checkbox" checked={!!gradient} onchange={e => toggle(e.currentTarget.checked)} />
            <span>{gradient ? t('shared.enabled') : t('shared.disabled')}</span>
        </label>
    </div>
    {#if gradient}
        <div class="preview" style:background={gradientCSS(gradient)} aria-hidden="true"></div>
        <GradientEditor {gradient} onchange={update} />
        {#each ['shell', 'panels', 'buttons'] as group}
            <div class="al-setting-row">
                <label class="al-setting-label" for={'gradient-' + group}>{t('gradient.' + group)}</label>
                <select id={'gradient-' + group} class="al-select" value={gradient.surfaceModes?.[group] ?? (group === 'buttons' ? 'solid' : gradient.surfaces)}
                    onchange={e => update({
                        ...gradient,
                        surfaceModes: { ...gradient.surfaceModes, [group]: e.currentTarget.value },
                        surfaceGradient: e.currentTarget.value === 'custom'
                            ? gradient.surfaceGradient || defaultGradient(resolvedAppearanceMode(settings.theme.mode))
                            : gradient.surfaceGradient,
                    })}>
                    {#each ['solid', 'inherit', 'tint', 'custom'] as mode}
                        <option value={mode}>{t('gradient.' + mode)}</option>
                    {/each}
                </select>
            </div>
        {/each}
        {#if Object.values(gradient.surfaceModes || {}).includes('custom') || (!gradient.surfaceModes && gradient.surfaces === 'custom')}
            <div class="al-settings-subgroup-title">{t('gradient.custom')}</div>
            <GradientEditor gradient={gradient.surfaceGradient || defaultGradient(resolvedAppearanceMode(settings.theme.mode))}
                onchange={value => update({ ...gradient, surfaceGradient: value })} />
        {/if}
    {/if}
</details>

<style>
.gradients { padding: var(--space-3) 0; border-bottom: 1px solid var(--color-border); }
summary { cursor: pointer; font-size: var(--font-size-sm); font-weight: 600; }
.al-setting-row { min-height: 56px; padding: var(--space-3) 0; flex-wrap: wrap; }
.al-select { width: 180px; max-width: 100%; }
.al-toggle-wrap { color: var(--color-text-secondary); font-size: var(--font-size-sm); }
.preview { height: 64px; border: 1px solid var(--color-border-bright); border-radius: var(--radius-md); margin-bottom: var(--space-3); }
</style>
