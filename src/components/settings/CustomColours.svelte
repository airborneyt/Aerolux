<script>
import { getAppearanceColours, setCustomColour, startCustomAppearance, applyTheme, saveAppearanceCopy, useSavedAppearance, deleteSavedAppearance } from '../../stores/theme.svelte.js';
import { settings } from '../../stores/settings.svelte.js';
import { t } from '../../stores/locale.svelte.js';
import { rememberSettingsCategory } from '../../lib/aerolux/remember-settings-category.js';

let colours = $derived(getAppearanceColours());
const fields = ['background', 'surface', 'text', 'mutedText', 'border'];
let name = $state('');

async function saveCopy(event) {
    event.preventDefault();
    if (!name.trim()) return;
    await saveAppearanceCopy(name);
    name = '';
}

function commit(key, value) {
    setCustomColour(key, value);
    applyTheme();
}

function commitHex(key, event) {
    const input = event.currentTarget;
    const value = input.value.trim();
    if (/^#[0-9a-f]{6}$/i.test(value)) commit(key, value);
    else input.value = colours[key];
}
</script>

<details class="custom" use:rememberSettingsCategory={{ key: 'appearance.custom' }}>
    <summary>{t('appearance.customEditor')}</summary>
    <p>{t('appearance.customEditorDescription')}</p>
    <div class="fields">
        {#each fields as key}
            <div class="field">
                <label for={'colour-' + key}>{t('appearance.' + key)}</label>
                <input id={'colour-' + key} type="color" value={colours[key]}
                    oninput={e => commit(key, e.currentTarget.value)} />
                <input class="hex al-input" type="text" value={colours[key]} maxlength="7"
                    aria-label={t('appearance.' + key) + ' HEX'} onchange={e => commitHex(key, e)} />
            </div>
        {/each}
    </div>
    <button class="al-btn al-btn-sm" onclick={startCustomAppearance}>{t('appearance.startFromScratch')}</button>
    <form class="save-form" onsubmit={saveCopy}>
        <label for="custom-appearance-name">{t('appearance.name')}</label>
        <input id="custom-appearance-name" class="al-input" maxlength="48" bind:value={name} />
        <button class="al-btn al-btn-sm" disabled={!name.trim()}>{t('appearance.saveCopy')}</button>
    </form>
    {#if settings.theme.savedAppearances.length}
        <div class="saved-list">
            <div class="al-setting-label">{t('appearance.savedAppearances')}</div>
            {#each settings.theme.savedAppearances as entry (entry.id)}
                <div class="saved-row">
                    <button class="al-btn al-btn-sm" onclick={() => useSavedAppearance(entry.id)}>
                        {entry.name} · {t(entry.mode === 'light' ? 'settings.general.modeLight' : 'settings.general.modeDark')}
                    </button>
                    <button class="al-btn al-btn-ghost al-btn-sm" aria-label={t('appearance.deleteCopy') + ' ' + entry.name}
                        onclick={() => deleteSavedAppearance(entry.id)}>{t('appearance.deleteCopy')}</button>
                </div>
            {/each}
        </div>
    {/if}
</details>

<style>
.custom { padding: var(--space-3) 0; border-bottom: 1px solid var(--color-border); }
summary { cursor: pointer; font-size: var(--font-size-sm); font-weight: 600; }
p { margin: var(--space-2) 0; color: var(--color-text-secondary); font-size: var(--font-size-sm); }
.fields { display: grid; gap: var(--space-2); margin: var(--space-3) 0; }
.field { display: flex; align-items: center; gap: var(--space-2); }
.field label { flex: 1; font-size: var(--font-size-sm); }
input[type="color"] { width: 34px; height: 30px; padding: 2px; border: 1px solid var(--color-border-bright); border-radius: var(--radius-sm); background: transparent; cursor: pointer; }
.hex { width: 92px; height: 30px; font-variant-numeric: tabular-nums; }
.save-form, .saved-list { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2); margin-top: var(--space-3); }
.saved-row { display: flex; gap: var(--space-2); flex-wrap: wrap; }
:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 3px; }
</style>
