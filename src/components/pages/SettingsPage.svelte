<script>
import { onMount } from 'svelte';
import { setDiscordContext } from '../../lib/aerolux/discord.js';
import { open, save } from '@tauri-apps/plugin-dialog';
import { writeTextFile, readTextFile } from '@tauri-apps/plugin-fs';
import { showToast } from '../../lib/aerolux/toast.js';
import { clearAllPresets, exportPresetsJSON, importPresetsJSON } from '../../lib/aerolux/velocity/presets.js';
import { settings, saveSetting, resetSettings } from '../../stores/settings.svelte.js';
import { router } from '../../stores/router.svelte.js';
import { setMode, getResolvedAccentH, setAccentH, resetAccent, applyTheme } from '../../stores/theme.svelte.js';
import { audio, audioState } from '../../lib/aerolux/audio/index.js';
import { setMotionTier, applyMotion, MOTION_TIERS } from '../../stores/motion.svelte.js';
import { locale, t, SORTED_LOCALES, setLocalePreference, localeEndonym, formatNumber, formatPercent } from '../../stores/locale.svelte.js';
import PaletteImportModal from '../modals/PaletteImportModal.svelte';
import { listOstPacks, downloadOstPack, deleteOstPack } from '../../lib/aerolux/audio/ost/packs.js';
import { editor, invalidatePaletteCache } from '../../stores/velocity.svelte.js';
import { DEFAULT_PALETTE } from '../../lib/aerolux/velocity/palette.js';
import { updater, checkForUpdate } from '../../stores/updater.svelte.js';
import { setDiscordActivityEnabled } from '../../lib/aerolux/discord.js'
import { hapticTick } from '../../lib/aerolux/haptics.js';

import AiSettingsSection from '../settings/AiSettingsSection.svelte';
import LaunchpadSettings from '../settings/LaunchpadSettings.svelte';

const VALID_SECTIONS = ['general', 'editor', 'airbot', 'sound', 'storage', 'about'];
let activeSection = $state(VALID_SECTIONS.includes(router.subPath) ? router.subPath : 'general');

const sections = $derived([
    { id: 'general',     icon: '◐', label: t('settings.section.general')           },
    { id: 'editor',      icon: '◈', label: t('settings.section.editor')            },
    { id: 'airbot',      icon: '⚛', label: t('settings.section.airbot')            },
    { id: 'sound',       icon: '♪', label: t('settings.section.sound')             },
    { id: 'storage',     icon: '⛁', label: t('settings.section.storage')           },
    { id: 'about',       icon: 'ℹ', label: t('settings.section.about')             },
]);

$effect(() => {
    if (router.page === 'settings' && VALID_SECTIONS.includes(router.subPath)) activeSection = router.subPath;
});


let draftH = $state(getResolvedAccentH());
$effect(() => { draftH = getResolvedAccentH(); });

function onHueInput(e) {
    draftH = parseInt(e.target.value);
    document.documentElement.style.setProperty('--accent-h', String(draftH));
}
async function onHueCommit(e) { await setAccentH(parseInt(e.target.value)); }

// Escape while dragging the hue slider restores the saved hue, so the
// preview and the stored value can't silently diverge.
function revertHue() {
    draftH = getResolvedAccentH();
    document.documentElement.style.setProperty('--accent-h', String(draftH));
}

function radioNav(e, values, current, pick) {
    const forward = e.key === 'ArrowRight' || e.key === 'ArrowDown';
    const backward = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
    if (!forward && !backward) return;
    e.preventDefault();
    const i = values.indexOf(current);
    const next = (i + (forward ? 1 : -1) + values.length) % values.length;
    pick(values[next]);
    e.currentTarget.querySelectorAll('[role="radio"]')[next]?.focus();
}

function commitNumeric(e, path, { min, max = Infinity, fallback, integer = false }) {
    let n = Number(e.currentTarget.value);
    if (!Number.isFinite(n)) n = fallback;
    if (integer) n = Math.round(n);
    n = Math.min(max, Math.max(min, n));
    e.currentTarget.value = String(n);
    saveSetting(path, n);
}

async function toggleTransparency(event) {
    const enabled = event.currentTarget.checked;
    await saveSetting('theme.transparency', enabled);
}


const VOLUME_BUSES = [
    { id: 'master',         labelKey: 'settings.sound.masterVolume' },
    { id: 'ost',            labelKey: 'settings.sound.soundtrackVolume' },
    { id: 'sfx',            labelKey: 'settings.sound.sfxVolume' },
];
 
let volumeDrafts = $state({ ...settings.sound });
$effect(() => { volumeDrafts = { ...settings.sound }; });
 
function onVolumeInput(bus, e) {
    const value = parseFloat(e.target.value);
    volumeDrafts[bus] = value;
    audio.previewVolume(bus, value);
}
function onVolumeCommit(bus, e) {
    audio.setVolume(bus, parseFloat(e.target.value));
}

async function chooseProjectDirectory() {
    const path = await open({ directory: true, multiple: false });
    if (!path) return;
    await saveSetting('paths.lastProjectDir', path);
    showToast(t('toasts.settings.defaultProjectFolderSaved'), 'success', 2000);
}

async function exportPresetBackup() {
    const path = await save({ defaultPath: 'aerolux-presets.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!path) return;
    const json = await exportPresetsJSON();
    await writeTextFile(path, json);
    showToast(t('toasts.settings.presetBackupExported'), 'success', 2000);
}

async function importPresetBackup() {
    const path = await open({ directory: false, multiple: false });
    if (!path) return;
    const result = await importPresetsJSON(await readTextFile(path), path.split('/').pop() ?? t('toasts.settings.importedPresetName'));
    showToast(t('toasts.settings.presetsImported', { count: result.imported ?? 0 }), 'success', 2500);
}

async function handleClearPresets() {
    const confirmed = window.confirm(t('toasts.settings.clearPresetsConfirm'));
    if (!confirmed) return;

    try {
        const result = await clearAllPresets();
        if (!result.ok) {
            showToast(result.reason || t('toasts.settings.couldNotClearPresets'), 'error');
            return;
        }
        showToast(t('toasts.settings.allPresetsCleared'), 'success', 3000);
    } catch (e) {
        showToast(t('toasts.settings.failed', { error: e.message }), 'error');
    }
}

let paletteOpen = $state(false);

let ostPacks = $state([]);
let ostError = $state('');
let ostBusyId = $state(null);
let ostProgress = $state(0);

function formatMB(bytes) {
    return `${formatNumber(bytes / 1024 / 1024, { minimumFractionDigits: 0, maximumFractionDigits: bytes > 100 * 1024 * 1024 ? 0 : 1 })} MB`;
}

async function refreshOstPacks() {
    try {
        ostPacks = await listOstPacks();
        ostError = '';
    } catch (e) {
        ostError = e.message;
    }
}

async function fetchOstPack(pack, verb) {
    ostBusyId = pack.id;
    ostProgress = 0;
    try {
        await downloadOstPack(pack.id, pct => { ostProgress = pct; });
        showToast(t(verb === 'redownload' ? 'toasts.settings.packRedownloaded' : 'toasts.settings.packDownloaded', { name: pack.name }), 'success');
    } catch (e) {
        showToast(t('toasts.settings.downloadFailed', { error: e.message }), 'error');
    } finally {
        ostBusyId = null;
        await refreshOstPacks();
    }
}

async function removeOstPack(pack) {
    if (!window.confirm(t('toasts.settings.deletePackConfirm', { name: pack.name }))) return;
    ostBusyId = pack.id;
    try {
        await deleteOstPack(pack.id);
        showToast(t('toasts.settings.packDeleted', { name: pack.name }), 'success');
    } catch (e) {
        showToast(t('toasts.settings.couldNotDelete', { error: e.message }), 'error');
    } finally {
        ostBusyId = null;
        await refreshOstPacks();
    }
}

onMount(() => { refreshOstPacks(); });

function applyImportedPalette(palette, persist = true) {
    const nextPalette = Array.isArray(palette) ? palette : [];
    editor.palette.length = 0;
    editor.palette.push(...nextPalette.map((c, index) => ({
        i: index,
        r: Array.isArray(c) ? c[0] : c?.r ?? 0,
        g: Array.isArray(c) ? c[1] : c?.g ?? 0,
        b: Array.isArray(c) ? c[2] : c?.b ?? 0,
    })));
    invalidatePaletteCache();
    if (persist) {
        saveSetting('editor.customPalette', nextPalette.map(c => [
            Array.isArray(c) ? c[0] : c?.r ?? 0,
            Array.isArray(c) ? c[1] : c?.g ?? 0,
            Array.isArray(c) ? c[2] : c?.b ?? 0,
        ]));
    }
}

let checkingManually = $state(false);
async function handleManualCheck() {
    checkingManually = true;
    try {
        const found = await checkForUpdate({ promptIfNew: false });
        showToast(found ? t('toasts.settings.updateAvailable', { version: updater.version }) : t('toasts.settings.upToDate'), found ? 'info' : 'success', 3000);
    } finally {
        checkingManually = false;
    }
}

onMount(() => {
    setDiscordContext('settings');
    const saved = settings?.editor?.customPalette;
    if (Array.isArray(saved) && saved.length) {
        applyImportedPalette(saved.map(entry => Array.isArray(entry) ? entry : [entry?.r ?? 0, entry?.g ?? 0, entry?.b ?? 0]), false);
    }
});

async function resetAllSettings() {
    const confirmed = window.confirm(t('toasts.settings.resetAllConfirm'));
    if (!confirmed) return;
    try {
        await resetSettings();
        applyImportedPalette(DEFAULT_PALETTE, false);
        applyTheme();
        applyMotion();
        await setDiscordActivityEnabled(true);

        showToast(t('toasts.settings.allSettingsReset'), 'success', 2000);
    } catch (e) {
        showToast(t('toasts.settings.failed', { error: e.message }), 'error');
    }
}

</script>

<div class="al-settings-page">

    <nav class="al-settings-nav">
        {#each sections as s}
            <button
                class="al-settings-nav-item {activeSection === s.id ? 'active' : ''}"
                aria-current={activeSection === s.id ? 'page' : undefined}
                onclick={() => activeSection = s.id}
            >
                <span class="al-settings-nav-icon">{s.icon}</span>
                {s.label}
            </button>
        {/each}
    </nav>

    <div class="al-settings-content">

        {#if activeSection === 'general'}
            <div class="al-settings-group">
                <div class="al-settings-group-title">{t('settings.section.general')}</div>

                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label" id="language-label">{t('settings.general.language')}</div>
                            <div class="al-setting-desc">
                                {t('settings.general.languageDescription')}
                            </div>
                        </div>
                        <select class="al-select" aria-labelledby="language-label"
                            value={locale.preference}
                            onchange={e => setLocalePreference(e.target.value)}>
                            <option value="system">{t('settings.general.languageSystemNamed', { name: localeEndonym(locale.detected) })}</option>
                            {#each SORTED_LOCALES as lang}
                                <option value={lang}>{localeEndonym(lang)}</option>
                            {/each}
                        </select>
                    </div>
                </div>

                <div class="al-settings-subgroup-title">{t('settings.general.themeAppearance')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label" id="colour-mode-label">{t('settings.general.colourMode')}</div>
                            <div class="al-setting-desc">
                                {t('settings.general.colourModeDescription')}
                            </div>
                        </div>
                        <div class="al-setting-control" role="radiogroup" tabindex="-1" aria-labelledby="colour-mode-label"
                            onkeydown={e => radioNav(e, ['dark','light','system'], settings.theme.mode, setMode)}>
                            {#each ['dark','light','system'] as m}
                                <button
                                    class="al-btn al-btn-sm {settings.theme.mode === m ? 'al-btn-blue' : ''}"
                                    role="radio"
                                    aria-checked={settings.theme.mode === m}
                                    tabindex={settings.theme.mode === m ? 0 : -1}
                                    onclick={() => setMode(m)}
                                >{m === 'dark' ? t('settings.general.modeDark') : m === 'light' ? t('settings.general.modeLight') : t('settings.general.modeSystem')}</button>
                            {/each}
                        </div>
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('shared.accentColour')}</div>
                            <div class="al-setting-desc">
                                {t('settings.general.accentDescription')}
                            </div>
                        </div>
                        <div class="al-setting-control set-stack">
                            <div class="set-accent-row">
                                <div class="al-accent-preview"
                                    style="background:hsl({draftH},88%,58%);
                                           box-shadow:0 0 10px hsl({draftH},80%,55%,0.5)">
                                </div>
                                <span class="al-mono set-accent-value">
                                    {draftH}°
                                </span>
                                {#if settings.theme.accentH !== null}
                                    <button class="al-btn al-btn-ghost al-btn-sm" onclick={resetAccent}>
                                        {t('shared.resetToDefault')}
                                    </button>
                                {/if}
                            </div>
                            <input type="range" min="0" max="359" step="1"
                                value={draftH}
                                class="al-hue-slider set-hue"
                                aria-label={t('settings.general.accentHue')}
                                aria-valuetext={t('settings.general.accentHueValue', { degrees: draftH })}
                                oninput={onHueInput}
                                onchange={onHueCommit}
                                onkeydown={e => { if (e.key === 'Escape') revertHue(); }}
                            />
                        </div>
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label" id="transparency-label">{t('settings.general.windowTransparency')}</div>
                            <div class="al-setting-desc">
                                {t('settings.general.windowTransparencyDescription1')}<br>
                                {t('settings.general.windowTransparencyDescription2')}
                            </div>
                        </div>
                        <label class="al-toggle-wrap">
                            <input
                                type="checkbox"
                                aria-labelledby="transparency-label"
                                checked={settings.theme.transparency !== false}
                                onchange={toggleTransparency}
                            />
                            <span class="al-dim">{settings.theme.transparency !== false ? t('shared.enabled') : t('shared.disabled')}</span>
                        </label>
                    </div>
                </div>
                <div class="al-settings-subgroup-title">{t('settings.general.motionAnimation')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label" id="motion-label">{t('settings.general.animationLevel')}</div>
                            <div class="al-setting-desc">
                                {t('settings.general.animationLevelDescription')}
                            </div>
                        </div>
                        <div class="al-setting-control" role="radiogroup" tabindex="-1" aria-labelledby="motion-label"
                            onkeydown={e => radioNav(e, MOTION_TIERS.map(t => t.tier), settings.motion.tier, setMotionTier)}>
                            {#each MOTION_TIERS as tierItem}
                                <button
                                    class="al-btn al-btn-sm {settings.motion.tier === tierItem.tier ? 'al-btn-blue' : ''}"
                                    role="radio"
                                    aria-checked={settings.motion.tier === tierItem.tier}
                                    tabindex={settings.motion.tier === tierItem.tier ? 0 : -1}
                                    onclick={() => setMotionTier(tierItem.tier)}
                                >{t(tierItem.labelKey)}</button>
                            {/each}
                        </div>
                    </div>
                </div>
                <div class="al-settings-subgroup-title">{t('settings.general.activity')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label" id="discord-label">{t('settings.general.discordRichPresence')}</div>
                            <div class="al-setting-desc">
                                {t('settings.general.discordDescription')}
                            </div>
                        </div>
                        <label class="al-toggle-wrap">
                            <input
                            type="checkbox"
                            aria-labelledby="discord-label"
                            checked={settings.activity.enabled}
                            onchange={e => { hapticTick(); setDiscordActivityEnabled(e.currentTarget.checked); }} />
                            <span class="al-dim">{settings.activity.enabled ? t('shared.enabled') : t('shared.disabled')}</span>
                        </label>
                    </div>
                </div>

                <LaunchpadSettings />

            </div>
        {/if}

        {#if activeSection === 'editor'}
            <div class="al-settings-group">
                <div class="al-settings-group-title">{t('settings.section.editor')}</div>

                <div class="al-settings-subgroup-title">{t('settings.editor.global')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.defaultEditor')}</div>
                            <div class="al-setting-desc">{t('settings.editor.defaultEditorDescription')}</div>
                        </div>
                        <select class="al-select" value={settings.constants.defaultEditor ?? ''}
                            onchange={e => saveSetting('constants.defaultEditor', e.target.value || null)}>
                            <option value="">{t('settings.editor.askEveryTime')}</option>
                            <option value="velocity">{t('nav.velocity')}</option>
                            <option value="kinetic">{t('nav.kinetic')}</option>
                        </select>
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.defaultPalette')}</div>
                            <div class="al-setting-desc">
                                {t('settings.editor.defaultPaletteDescription')}
                            </div>
                        </div>
                        <div class="al-setting-control">
                            <button class="al-btn" onclick={() => paletteOpen = true}>{t('settings.editor.uploadPalette')}</button>
                        </div>
                    </div>
                </div>

                <div class="al-settings-subgroup-title">{t('nav.velocity')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.defaultGradientSteps')}</div>
                            <div class="al-setting-desc">{t('settings.editor.defaultGradientStepsDescription')}</div>
                        </div>
                        <input class="al-num-input" type="number" min="2" max="32" step="1"
                            aria-label={t('settings.editor.defaultGradientSteps')}
                            value={settings.editor.velocitySteps ?? 16}
                            onchange={e => commitNumeric(e, 'editor.velocitySteps', { min: 2, max: 32, fallback: 16, integer: true })} />
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.defaultAlgorithm')}</div>
                            <div class="al-setting-desc">{t('settings.editor.defaultAlgorithmDescription')}</div>
                        </div>
                        <select class="al-select" value={settings.editor.velocityAlgorithm}
                            onchange={e => saveSetting('editor.velocityAlgorithm', e.target.value)}>
                            <option value="rgb">RGB</option>
                            <option value="lab">LAB</option>
                            <option value="hsl">HSL</option>
                            <option value="vivid">{t('settings.editor.algorithmVivid')}</option>
                            <option value="stepped">{t('settings.editor.algorithmStepped')}</option>
                        </select>
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.defaultEasing')}</div>
                            <div class="al-setting-desc">{t('settings.editor.defaultEasingDescription')}</div>
                        </div>
                        <select class="al-select" value={settings.editor.velocityEasing}
                            onchange={e => saveSetting('editor.velocityEasing', e.target.value)}>
                            <option value="linear">{t('settings.editor.easingLinear')}</option>
                            <option value="easeIn">{t('settings.editor.easingEaseIn')}</option>
                            <option value="easeOut">{t('settings.editor.easingEaseOut')}</option>
                            <option value="easeInOut">{t('settings.editor.easingEaseInOut')}</option>
                        </select>
                    </div>
                </div>

                <div class="al-settings-subgroup-title">{t('nav.kinetic')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.defaultBpm')}</div>
                            <div class="al-setting-desc">{t('settings.editor.defaultBpmDescription')}</div>
                        </div>
                        <input class="al-num-input" type="number" min="1" max="999" step="1"
                            aria-label={t('settings.editor.defaultBpm')}
                            value={settings.editor.kineticBpm ?? 120}
                            onchange={e => commitNumeric(e, 'editor.kineticBpm', { min: 1, max: 999, fallback: 120, integer: true })} />
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.defaultTimeDivision')}</div>
                            <div class="al-setting-desc">{t('settings.editor.defaultTimeDivisionDescription')}</div>
                        </div>
                        <input class="al-num-input" type="number" min="1" max="960" step="1"
                            aria-label={t('settings.editor.defaultTimeDivision')}
                            value={settings.editor.kineticTimeDiv ?? 96}
                            onchange={e => commitNumeric(e, 'editor.kineticTimeDiv', { min: 1, max: 960, fallback: 96, integer: true })} />
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.defaultDuration')}</div>
                            <div class="al-setting-desc">{t('settings.editor.defaultDurationDescription')}</div>
                        </div>
                        <input class="al-num-input" type="number" min="16" step="1"
                            aria-label={t('settings.editor.defaultDurationTicks')}
                            value={settings.editor.kineticDuration ?? 768}
                            onchange={e => commitNumeric(e, 'editor.kineticDuration', { min: 16, fallback: 768, integer: true })} />
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.editor.addOutputNode')}</div>
                            <div class="al-setting-desc">{t('settings.editor.addOutputNodeDescription')}</div>
                        </div>
                        <label class="al-toggle-wrap">
                            <input type="checkbox" checked={settings.editor.kineticDefaultOutput}
                                onchange={e => saveSetting('editor.kineticDefaultOutput', e.currentTarget.checked)} />
                            <span class="al-dim">{settings.editor.kineticDefaultOutput ? t('shared.enabled') : t('shared.disabled')}</span>
                        </label>
                    </div>
                </div>
            </div>
        {/if}


        {#if activeSection === 'airbot'}
            <AiSettingsSection />
        {/if}

    
         
        {#if activeSection === 'sound'}
            <div class="al-settings-group">
                <div class="al-settings-group-title">{t('settings.section.sound')}</div>

                <div class="al-settings-subgroup-title">{t('settings.sound.title')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.sound.globalToggle')}</div>
                            <div class="al-setting-desc">
                                {t('settings.sound.globalToggleDescription')}
                            </div>
                        </div>
                        <label class="al-toggle-wrap">
                            <input type="checkbox" checked={settings.sound.enabled}
                                onchange={e => audio.setEnabled(e.target.checked)} />
                            <span class="al-dim">{settings.sound.enabled ? t('shared.enabled') : t('shared.disabled')}</span>
                        </label>
                    </div>
 
                    {#each VOLUME_BUSES as b}
                        <div class="al-setting-row">
                            <div>
                                <div class="al-setting-label">{t(b.labelKey)}</div>
                            </div>
                            <div class="al-setting-control set-volume">
                                <input type="range" min="0" max="1" step="0.01"
                                    value={volumeDrafts[b.id] ?? 1}
                                    oninput={e => onVolumeInput(b.id, e)}
                                    onchange={e => onVolumeCommit(b.id, e)}
                                />
                                <span class="al-val">{formatPercent(volumeDrafts[b.id] ?? 1)}</span>
                            </div>
                        </div>
                    {/each}
                </div>
 
                <div class="al-card set-card-gap">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.sound.soundtrack')}</div>
                            <div class="al-setting-desc">
                                {t('settings.sound.soundtrackDescription')}
                                {#if audioState.ost.track}
                                    {t('settings.sound.currentlyPlaying')} <span class="al-mono">{audioState.ost.track}</span>
                                {/if}
                            </div>
                        </div>
                        <label class="al-toggle-wrap">
                            <input type="checkbox" checked={settings.ost.enabled}
                                onchange={e => e.target.checked ? audio.ost.enable() : audio.ost.disable()} />
                            <span class="al-dim">{settings.ost.enabled ? t('shared.enabled') : t('shared.disabled')}</span>
                        </label>
                    </div>
                </div>

                <div class="al-settings-subgroup-title">{t('settings.sound.soundPacks')}</div>
                <div class="al-card">
                    {#if ostError}
                        <div class="al-warning" role="status">
                            <span>{t('settings.sound.soundPacksUnavailable', { error: ostError })}</span>
                        </div>
                    {:else if !ostPacks.length}
                        <div class="al-setting-row">
                            <div class="al-setting-desc">{t('settings.sound.noSoundPacks')}</div>
                        </div>
                    {/if}
                    {#each ostPacks as pack (pack.id)}
                        <div class="al-setting-row">
                            <div>
                                <div class="al-setting-label" id="pack-{pack.id}-label">{pack.name}</div>
                                <div class="al-setting-desc">
                                    {#if pack.bundled}
                                        {t('settings.sound.packBuiltIn')}
                                    {:else if pack.installed}
                                        {pack.sizeBytes ? t('settings.sound.packDownloadedSize', { size: formatMB(pack.sizeBytes) }) : t('settings.sound.packDownloaded')}
                                    {:else if pack.partial}
                                        {t('settings.sound.packPartlyDownloaded')}
                                    {:else}
                                        {t('settings.sound.packNotDownloaded')}
                                    {/if}
                                </div>
                            </div>
                            <div class="al-setting-control">
                                {#if ostBusyId === pack.id}
                                    <span class="al-dim" role="status" aria-live="polite">{t('settings.sound.packWorking', { percent: formatPercent((ostProgress ?? 0) / 100) })}</span>
                                {/if}
                                {#if pack.downloadable}
                                    {#if pack.installed}
                                        <button class="al-btn al-btn-sm"
                                            onclick={() => fetchOstPack(pack, 'redownload')}
                                            disabled={ostBusyId !== null}
                                            aria-labelledby="pack-{pack.id}-label pack-redl-{pack.id}">
                                            <span id="pack-redl-{pack.id}">{t('settings.sound.packRedownload')}</span>
                                        </button>
                                    {:else}
                                        <button class="al-btn al-btn-sm al-btn-blue"
                                            onclick={() => fetchOstPack(pack, 'download')}
                                            disabled={ostBusyId !== null}
                                            aria-labelledby="pack-{pack.id}-label pack-dl-{pack.id}">
                                            <span id="pack-dl-{pack.id}">{pack.partial ? t('settings.sound.packFinishDownload') : t('settings.sound.packDownload')}</span>
                                        </button>
                                    {/if}
                                    {#if pack.deletable}
                                        <button class="al-btn al-btn-sm al-btn-danger"
                                            onclick={() => removeOstPack(pack)}
                                            disabled={ostBusyId !== null}
                                            aria-labelledby="pack-{pack.id}-label pack-del-{pack.id}">
                                            <span id="pack-del-{pack.id}">{t('common.delete')}</span>
                                        </button>
                                    {/if}
                                {/if}
                            </div>
                        </div>
                    {/each}
                </div>

                <div class="al-settings-subgroup-title">{t('settings.sound.haptics')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.sound.haptics')}</div>
                            <div class="al-setting-desc">
                                {t('settings.sound.hapticsDescription')}<br>
                                {t('settings.sound.hapticsRequiresPrefix')} <strong>{t('settings.sound.hapticsMac')}</strong> {t('settings.sound.hapticsWithPrefix')} <strong>{t('settings.sound.hapticsForceTouchTrackpad')}</strong>.
                            </div>
                        </div>
                        <label class="al-toggle-wrap">
                            <input type="checkbox" checked={settings.haptics.enabled}
                                onchange={e => saveSetting('haptics.enabled', e.currentTarget.checked)} />
                            <span class="al-dim">{settings.haptics.enabled ? t('shared.enabled') : t('shared.disabled')}</span>
                        </label>
                    </div>
                </div>
            </div>
        {/if}


        {#if activeSection === 'storage'}
            <div class="al-settings-group">
                <div class="al-settings-group-title">{t('settings.section.storage')}</div>
                <div class="al-card">

                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.storage.defaultProjectLocation')}</div>
                            <div class="al-setting-desc">
                                {t('settings.storage.defaultProjectLocationDescription')}
                            </div>
                        </div>
                        <div class="al-setting-control">
                            <input type="text" class="al-input al-input--w-md"
                                value={settings.paths.lastProjectDir ?? ''}
                                placeholder={t('settings.storage.noFolderSelected')} readonly />
                            <button class="al-btn al-btn-sm" onclick={chooseProjectDirectory}>{t('settings.storage.browse')}</button>
                        </div>
                    </div>

                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.storage.exportPresets')}</div>
                            <div class="al-setting-desc">
                                {t('settings.storage.exportPresetsDescription')}
                            </div>
                        </div>
                        <div class="al-setting-control">
                            <button class="al-btn al-btn-sm" onclick={exportPresetBackup}>⬇ {t('settings.storage.exportJson')}</button>
                        </div>
                    </div>

                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.storage.importPresets')}</div>
                            <div class="al-setting-desc">
                                {t('settings.storage.importPresetsDescription')}
                            </div>
                        </div>
                        <div class="al-setting-control">
                            <button class="al-btn al-btn-sm" onclick={importPresetBackup}>⬆ {t('settings.storage.importJson')}</button>
                        </div>
                    </div>

                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.storage.clearAllPresets')}</div>
                            <div class="al-setting-desc">
                                {t('settings.storage.clearAllPresetsDescription')}
                            </div>
                        </div>
                        <div class="al-setting-control">
                            <button class="al-btn al-btn-sm al-btn-danger" onclick={handleClearPresets}>{t('settings.storage.clearPresets')}</button>
                        </div>
                    </div>

                </div>
            </div>
        {/if}

        {#if activeSection === 'about'}
            <div class="al-settings-group">
                <div class="al-settings-group-title">{t('settings.section.about')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label">{t('settings.about.version')}</div>
                        </div>
                        <span class="al-mono">2.0.0-alpha.7</span>
                    </div>
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label" id="update-label">{t('settings.about.checkForUpdates')}</div>
                        </div>
                        <button class="al-btn al-btn-sm" onclick={handleManualCheck}
                            disabled={checkingManually} aria-busy={checkingManually}
                            aria-labelledby="update-label">
                            {checkingManually ? t('settings.about.checking') : t('settings.about.checkNow')}
                        </button>
                    </div>
                </div>

                <div class="al-settings-subgroup-title">{t('settings.about.dangerZone')}</div>
                <div class="al-card">
                    <div class="al-setting-row">
                        <div>
                            <div class="al-setting-label" id="reset-label">{t('settings.about.resetAllSettings')}</div>
                            <div class="al-setting-desc" id="reset-desc">
                                {t('settings.about.resetAllSettingsDescription')}
                            </div>
                        </div>
                        <button class="al-btn al-btn-sm al-btn-danger" onclick={resetAllSettings}
                            aria-labelledby="reset-label reset-desc">{t('settings.about.resetEllipsis')}</button>
                    </div>
                </div>

                <div class="set-footer">
                    <p class="al-dim">
                        {t('settings.about.thankYou')}
                    </p>
                    <p class="al-dim">&copy; 2026 airborneyt</p>
                </div>
            </div>
        {/if}
    </div>
</div>

<PaletteImportModal bind:open={paletteOpen} onImport={applyImportedPalette} />

<style>
.al-settings-page {
    --set-h-md: 32px;
    --set-h-sm: 26px;
    --set-w-num: 72px;
    --set-w-field: 180px;
    --set-w-field-lg: 280px;
    --set-w-range: 160px;
    --set-hair: var(--color-border);
    max-width: 820px;
}
.al-settings-page .al-settings-content { gap: var(--space-8); }
.al-settings-page .al-settings-group { margin-bottom: 0; }
.al-settings-page .al-settings-nav-item { margin-bottom: 4px; }
.al-settings-page .al-settings-nav-item[aria-current="page"] { font-weight: var(--font-weight-semibold); }
.al-settings-page .al-settings-group-title {
    font-size: var(--font-size-xl);
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.02em;
    text-transform: none;
    color: var(--color-accent-text);
    margin-bottom: var(--space-4);
}
.al-settings-page .al-settings-subgroup-title {
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-text-secondary);
    padding: var(--space-5) 0 var(--space-2);
}
.al-settings-page .al-settings-subgroup-title:first-child { padding-top: 0; }
.al-settings-page .set-card-gap { margin-top: var(--space-3); }

.al-settings-page .al-card {
    padding: var(--space-1) var(--space-4);
    border-radius: var(--radius-lg);
}
.al-settings-page .al-setting-row {
    min-height: 56px;
    padding: var(--space-3) 0;
    gap: var(--space-5);
    border-bottom: 1px solid var(--set-hair);
}
.al-settings-page .al-card > .al-setting-row:last-child,
.al-settings-page .al-card > details:last-child {
    border-bottom: none;
}

.al-settings-page .al-setting-label {
    font-size: var(--font-size-md);
    font-weight: var(--font-weight-medium);
    line-height: 1.3;
    color: var(--color-text);
}
.al-settings-page .al-setting-desc {
    font-size: var(--font-size-sm);
    line-height: 1.45;
    margin-top: 2px;
    max-width: 56ch;
    color: var(--color-text-secondary);
    color: color-mix(in srgb, var(--color-text) 66%, transparent);
}
.al-settings-page .al-setting-control {
    flex-shrink: 0;
    gap: var(--space-2);
    justify-content: flex-end;
}
.al-settings-page .set-stack {
    flex-direction: column;
    align-items: flex-end;
    gap: var(--space-2);
    min-width: var(--set-w-field);
}

.al-settings-page .al-btn { height: var(--set-h-md); padding: 0 var(--space-4); }
.al-settings-page .al-btn-sm { height: var(--set-h-sm); padding: 0 var(--space-3); }
.al-settings-page .al-btn[role="radio"] { min-width: 76px; }
.al-settings-page .al-btn:disabled { opacity: 0.4; }

.al-settings-page .al-input,
.al-settings-page .al-select,
.al-settings-page .al-num-input { height: var(--set-h-md); }
.al-settings-page .al-num-input { width: var(--set-w-num); }
.al-settings-page .al-select { width: var(--set-w-field); }
.al-settings-page .al-input--w-md { width: var(--set-w-field); }
.al-settings-page .al-input--w-lg { width: var(--set-w-field-lg); max-width: 100%; }
.al-settings-page input[type="range"] { width: var(--set-w-range); flex: none; }
.al-settings-page .set-accent-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
}
.al-settings-page .set-accent-value { min-width: 40px; text-align: right; }
.al-settings-page .set-hue { width: 100%; }
.al-settings-page .set-volume { width: 280px; gap: var(--space-3); }
.al-settings-page .set-volume input[type="range"] { flex: 1; width: auto; }
.al-settings-page .al-val { min-width: 40px; text-align: right; }

.al-settings-page .al-settings-nav-item {
    height: var(--set-h-md);
    padding: 0 var(--space-3);
}

.al-settings-page .al-warning { justify-content: space-between; align-items: center; gap: var(--space-3); }
.al-settings-page :is(button, summary):focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}

.al-settings-page .set-footer {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-1);
    text-align: center;
    margin-top: var(--space-8);
    padding-top: var(--space-6);
    border-top: 1px solid var(--set-hair);
}
</style>