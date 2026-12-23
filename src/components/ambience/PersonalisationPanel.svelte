<!-- src/components/ambience/PersonalisationPanel.svelte -->
<script>
import { onMount } from 'svelte';
import { save, open } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { showToast } from '../../lib/aerolux/toast.js';
import {
    personalisation, ambienceUi, act, mapping,
    refreshPersonalisation, setLearningEnabled, addExample, removeExample,
    clearExamples, trainPersonalisation, revertPersonalisation,
    clearPersonalisationProfile, personalisationBundleText, importPersonalisationText,
    previewProfile, importProfile, exportProfile, setProfileEnabled,
    setProfileWeight, removeProfile,
} from '../../stores/ambience.svelte.js';
import { audio } from '../../stores/audio.svelte.js';
import { t } from '../../stores/locale.svelte.js';

const PERCEPTION_FIELDS = [
    'warmth', 'brightness', 'softness', 'roughness', 'airiness',
    'harmonic_richness', 'sonic_thickness', 'punch', 'attack', 'decay',
    'rhythmic_complexity', 'spectral_complexity', 'layering',
    'perceived_density', 'dynamic_intensity', 'tension', 'spaciousness',
    'atmosphere_calm', 'atmosphere_energetic', 'atmosphere_tense', 'atmosphere_warm',
    'confidence',
];
const TEACH_FIELDS = ['warmth', 'brightness', 'softness', 'punch', 'tension', 'atmosphere_energetic'];
const VISUAL_TEACH = [
    ['brightness', 'ambience.mapping.stat.brightness', 0, 1.5, 0.05],
    ['intensity', 'ambience.mapping.stat.intensity', 0.05, 1.5, 0.05],
    ['movement_speed', 'ambience.mapping.stat.speed', 0, 3, 0.05],
    ['effect_density', 'ambience.mapping.stat.density', 0, 1.5, 0.05],
    ['repetition', 'ambience.mapping.stat.repetition', 0, 1, 0.05],
    ['temporal_variation', 'ambience.mapping.stat.temporalVariation', 0, 1, 0.05],
    ['palette_shift', 'ambience.mapping.stat.paletteShift', -180, 180, 5],
];
const INTENTION_DEFAULTS = {
    brightness: 1, intensity: 1, movement_speed: 1, movement_direction: 0,
    spatial_spread: 1, effect_density: 1, repetition: 0, transition_rate: 0.4,
    temporal_variation: 0, palette_shift: 0, palette_saturation: 1,
};
const ANNOTATIONS = [
    ['ambience.annotation.warm', { warmth: 0.85, brightness: 0.3 }],
    ['ambience.annotation.bright', { brightness: 0.85, airiness: 0.7 }],
    ['ambience.annotation.tense', { tension: 0.85, atmosphere_tense: 0.8 }],
    ['ambience.annotation.calm', { atmosphere_calm: 0.85, softness: 0.7, tension: 0.1 }],
    ['ambience.annotation.energetic', { atmosphere_energetic: 0.85, dynamic_intensity: 0.8, punch: 0.7 }],
    ['ambience.annotation.spacious', { spaciousness: 0.85 }],
    ['ambience.annotation.smooth', { softness: 0.85, roughness: 0.1 }],
    ['ambience.annotation.rough', { roughness: 0.85 }],
];

let teach = $state(Object.fromEntries(TEACH_FIELDS.map(f => [f, 0.5])));
let visualTeach = $state({ brightness: 1, intensity: 1, movement_speed: 1, effect_density: 1, repetition: 0, temporal_variation: 0, palette_shift: 0 });
let snapshotA = $state(null);
let compareAxis = $state('warmth');
let compareAxes = ['warmth', 'brightness', 'tension', 'punch', 'spaciousness', 'softness', 'atmosphere_energetic'];

onMount(async () => {
    try { await refreshPersonalisation(); } catch (e) { console.warn('Personalisation unavailable:', e); }
});

function perceptionInputs() {
    const p = audio.perception;
    return Object.fromEntries(PERCEPTION_FIELDS.map(f => [f, p?.[f] ?? 0]));
}

function intentionInputs() {
    const i = mapping.intention ?? INTENTION_DEFAULTS;
    return Object.fromEntries(Object.keys(INTENTION_DEFAULTS).map(f => [`intention.${f}`, i[f] ?? INTENTION_DEFAULTS[f]]));
}

let taughtInit = false;
$effect(() => {
    if (!taughtInit && (audio.perception?.seq ?? 0) > 0) {
        taughtInit = true;
        startFromCurrent();
    }
});

function startFromCurrent() {
    for (const f of TEACH_FIELDS) teach[f] = audio.perception?.[f] ?? teach[f];
    const i = mapping.intention;
    if (i) for (const [f] of VISUAL_TEACH) visualTeach[f] = i[f] ?? visualTeach[f];
}

function saveCorrection() {
    act(() => addExample({
        domain: 'perception', kind: 'correction', source: 'manual',
        inputs: perceptionInputs(),
        targets: { ...teach },
        timestamp_s: audio.perception?.timestamp_s ?? 0,
    }), t('toasts.ambience.correctionSaved'));
}

function saveAnnotation(labelKey, targets) {
    const label = t(labelKey);
    act(() => addExample({
        domain: 'perception', kind: 'annotation', source: 'manual',
        inputs: perceptionInputs(), targets,
        note: label, timestamp_s: audio.perception?.timestamp_s ?? 0,
    }), t('toasts.ambience.annotationSaved', { name: label }));
}

function saveVisual() {
    act(() => addExample({
        domain: 'visual', kind: 'visual_adjustment', source: 'manual',
        inputs: { ...perceptionInputs(), ...intentionInputs() },
        targets: { ...visualTeach },
        timestamp_s: audio.perception?.timestamp_s ?? 0,
    }), t('toasts.ambience.visualPreferenceSaved'));
}

function captureA() {
    snapshotA = { inputs: perceptionInputs(), values: { ...audio.perception } };
}

function prefer(which) {
    const current = { inputs: perceptionInputs(), values: { ...audio.perception } };
    const preferred = which === 'a' ? snapshotA : current;
    const other = which === 'a' ? current : snapshotA;
    if (!preferred || !other) return;
    act(() => addExample({
        domain: 'perception', kind: 'preference_comparison', source: 'manual',
        inputs: other.inputs,
        targets: { [compareAxis]: preferred.values?.[compareAxis] ?? 0 },
        note: `Preferred ${which === 'a' ? 'A' : 'B'} on ${compareAxis}`,
        timestamp_s: audio.perception?.timestamp_s ?? 0,
    }), t('toasts.ambience.comparisonSaved'));
}

async function exportBundle() {
    try {
        const text = await personalisationBundleText();
        const path = await save({
            defaultPath: 'personalisation.ambience-personalisation.json',
            filters: [{ name: t('ambience.personalisation.personalisationFilter'), extensions: ['json'] }],
        });
        if (!path) return;
        await writeTextFile(path, text);
        showToast(t('toasts.ambience.personalisationExported'), 'success', 1800);
    } catch (e) {
        ambienceUi.error = String(e);
    }
}

async function importBundle() {
    try {
        const picked = await open({ multiple: false, filters: [{ name: t('ambience.personalisation.personalisationFilter'), extensions: ['json'] }] });
        const path = Array.isArray(picked) ? picked[0] : picked;
        if (!path) return;
        const text = await readTextFile(path);
        act(() => importPersonalisationText(text), t('toasts.ambience.personalisationImported'));
    } catch (e) {
        ambienceUi.error = String(e);
    }
}

function profileLine(summary) {
    const profiles = summary?.profiles ?? [];
    if (!profiles.length) return t('ambience.personalisation.noneInstalled');
    const enabled = profiles.filter(p => p.enabled);
    if (!enabled.length) return t('ambience.personalisation.installedNoneEnabled', { count: profiles.length });
    return enabled.map(p => `${p.name} v${p.version} ×${Number(p.weight).toFixed(2)}`).join(' + ');
}

function canRevert(summary) {
    const profiles = summary?.profiles ?? [];
    const idx = profiles.findIndex(p => p.is_primary);
    return idx > 0;
}

let pendingPreview = $state(null);
let pendingText = null;

async function previewImportFile() {
    try {
        const picked = await open({ multiple: false, filters: [{ name: t('ambience.personalisation.profileFilter'), extensions: ['json'] }] });
        const path = Array.isArray(picked) ? picked[0] : picked;
        if (!path) return;
        const text = await readTextFile(path);
        pendingText = text;
        pendingPreview = await previewProfile(text);
    } catch (e) {
        ambienceUi.error = String(e);
        pendingPreview = null;
    }
}

function confirmImport() {
    if (!pendingText) return;
    act(async () => {
        await importProfile(pendingText);
        pendingPreview = null;
        pendingText = null;
    }, t('toasts.ambience.profileImported'));
}

async function exportOne(domain, profile) {
    try {
        const text = await exportProfile(domain, profile.id);
        const path = await save({
            defaultPath: `${profile.id}.json`,
            filters: [{ name: t('ambience.personalisation.profileFilter'), extensions: ['json'] }],
        });
        if (!path) return;
        await writeTextFile(path, text);
        showToast(t('toasts.ambience.profileExported'), 'success', 1800);
    } catch (e) {
        ambienceUi.error = String(e);
    }
}
</script>

<div class="pers-panel">
    <div class="toggle-row">
        <button
            class="switch {personalisation.learning_enabled ? 'on' : ''}"
            role="switch"
            aria-checked={personalisation.learning_enabled}
            aria-label={t('ambience.personalisation.learningCaptureLabel')}
            disabled={ambienceUi.busy}
            onclick={() => act(() => setLearningEnabled(!personalisation.learning_enabled))}
        ><span class="switch-knob"></span></button>
        <span class="toggle-label">{personalisation.learning_enabled ? t('ambience.personalisation.learningOn') : t('ambience.personalisation.learningOff')}</span>
    </div>
    <p class="hint">{t('ambience.personalisation.hint')}</p>

    <div class="insight-grid">
        <section class="al-group insight-card span-2">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.personalisation.hearHeading')}</h3>
            </header>
            <div class="card-body">
                <div class="sliders">
                    {#each TEACH_FIELDS as f (f)}
                        <label class="slider-row">
                            <span>{t(`ambience.perceptionField.${f}`)}</span>
                            <input type="range" min="0" max="1" step="0.01" bind:value={teach[f]} />
                            <b>{Math.round(teach[f] * 100)}</b>
                        </label>
                    {/each}
                </div>
                <div class="row">
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={startFromCurrent}>{t('ambience.personalisation.startFromCurrent')}</button>
                    <button class="al-btn al-btn-sm" disabled={ambienceUi.busy} onclick={saveCorrection}>{t('ambience.personalisation.saveCorrection')}</button>
                </div>
                <p class="caption">{t('ambience.personalisation.quickAnnotations')}</p>
                <div class="chips">
                    {#each ANNOTATIONS as [labelKey, targets] (labelKey)}
                        <button class="chip-btn" disabled={ambienceUi.busy} onclick={() => saveAnnotation(labelKey, targets)}>{t(labelKey)}</button>
                    {/each}
                </div>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.personalisation.compareHeading')}</h3>
            </header>
            <div class="card-body">
                <p class="caption">{t('ambience.personalisation.compareCaption')}</p>
                <div class="row">
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={captureA}>{snapshotA ? t('ambience.personalisation.recaptureA') : t('ambience.personalisation.captureA')}</button>
                    <select class="al-select axis" bind:value={compareAxis} aria-label={t('ambience.personalisation.compareAxisLabel')}>
                        {#each compareAxes as f (f)}<option value={f}>{t(`ambience.perceptionField.${f}`)}</option>{/each}
                    </select>
                </div>
                <div class="row">
                    <button class="al-btn al-btn-sm al-btn-ghost" disabled={!snapshotA || ambienceUi.busy} onclick={() => prefer('a')}>{t('ambience.personalisation.preferA')}</button>
                    <button class="al-btn al-btn-sm al-btn-ghost" disabled={!snapshotA || ambienceUi.busy} onclick={() => prefer('b')}>{t('ambience.personalisation.preferB')}</button>
                </div>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.personalisation.visualHeading')}</h3>
            </header>
            <div class="card-body">
                <div class="sliders">
                    {#each VISUAL_TEACH as [f, labelKey, min, max, step] (f)}
                        <label class="slider-row">
                            <span>{t(labelKey)}</span>
                            <input type="range" {min} {max} {step} bind:value={visualTeach[f]} />
                            <b>{Number(visualTeach[f]).toFixed(step >= 1 ? 0 : 2)}</b>
                        </label>
                    {/each}
                </div>
                <div class="row">
                    <button class="al-btn al-btn-sm" disabled={ambienceUi.busy} onclick={saveVisual}>{t('ambience.personalisation.saveVisual')}</button>
                </div>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.personalisation.trainingData', { count: personalisation.examples_total ?? personalisation.examples.length })}</h3>
            </header>
            <div class="card-body">
                {#if (personalisation.examples_total ?? 0) > personalisation.examples.length}
                    <p class="caption">{t('ambience.personalisation.showingRecent', { count: personalisation.examples.length })}</p>
                {/if}
                {#if personalisation.examples.length}
                    <ul class="examples">
                        {#each personalisation.examples as ex (ex.id)}
                            <li>
                                <span class="ex-main">{ex.kind} · {ex.domain}{ex.source ? ` · ${ex.source}` : ''}</span>
                                <span class="ex-note">{ex.note || ex.id}</span>
                                <button class="al-icon-btn" aria-label={t('ambience.personalisation.removeExampleAria', { id: ex.id })} onclick={() => act(() => removeExample(ex.id))}>×</button>
                            </li>
                        {/each}
                    </ul>
                    <div class="row">
                        <button
                            class="al-btn al-btn-sm al-btn-ghost danger"
                            onclick={() => { if (window.confirm(t('ambience.personalisation.clearAllConfirm'))) act(() => clearExamples(), t('toasts.ambience.examplesCleared')); }}
                        >{t('ambience.personalisation.clearAllExamples')}</button>
                    </div>
                {:else}
                    <p class="caption">{t('ambience.personalisation.noExamples')}</p>
                {/if}
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.personalisation.trainingHeading')}</h3>
            </header>
            <div class="card-body">
                <p class="caption">{t('ambience.personalisation.perceptionLine', { line: profileLine(personalisation.perception) })}</p>
                <p class="caption">{t('ambience.personalisation.visualLine', { line: profileLine(personalisation.visual) })}</p>
                <p class="caption">{t('ambience.personalisation.trainingCaption')}</p>
                <div class="row">
                    <button class="al-btn al-btn-sm" disabled={personalisation.training || ambienceUi.busy} onclick={() => act(() => trainPersonalisation('perception'))}>
                        {personalisation.training ? t('ambience.personalisation.trainingState') : t('ambience.personalisation.trainPerception')}
                    </button>
                    <button class="al-btn al-btn-sm" disabled={personalisation.training || ambienceUi.busy} onclick={() => act(() => trainPersonalisation('visual'))}>{t('ambience.personalisation.trainVisual')}</button>
                </div>
                <div class="row">
                    <button class="al-btn al-btn-sm al-btn-ghost" disabled={!canRevert(personalisation.perception)} onclick={() => act(() => revertPersonalisation('perception'), t('toasts.ambience.perceptionReverted'))}>{t('ambience.personalisation.revertPerception')}</button>
                    <button class="al-btn al-btn-sm al-btn-ghost" disabled={!canRevert(personalisation.visual)} onclick={() => act(() => revertPersonalisation('visual'), t('toasts.ambience.visualReverted'))}>{t('ambience.personalisation.revertVisual')}</button>
                    <button class="al-btn al-btn-sm al-btn-ghost danger" disabled={!personalisation.perception?.profiles?.length} onclick={() => { if (window.confirm(t('ambience.personalisation.removeAllPerceptionConfirm'))) act(() => clearPersonalisationProfile('perception'), t('toasts.ambience.perceptionDefaultsRestored')); }}>{t('ambience.personalisation.restorePerceptionDefaults')}</button>
                    <button class="al-btn al-btn-sm al-btn-ghost danger" disabled={!personalisation.visual?.profiles?.length} onclick={() => { if (window.confirm(t('ambience.personalisation.removeAllVisualConfirm'))) act(() => clearPersonalisationProfile('visual'), t('toasts.ambience.visualDefaultsRestored')); }}>{t('ambience.personalisation.restoreVisualDefaults')}</button>
                </div>
                <div class="row">
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={exportBundle}>{t('ambience.personalisation.exportProfiles')}</button>
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={importBundle}>{t('ambience.personalisation.importProfiles')}</button>
                </div>
            </div>
        </section>

        <section class="al-group insight-card wide">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.personalisation.librariesHeading')}</h3>
            </header>
            <div class="card-body">
                <p class="caption">{t('ambience.personalisation.librariesCaption')}</p>
                {#each [['perception', t('ambience.personalisation.perceptionProfiles'), t('ambience.personalisation.nonePerception'), personalisation.perception], ['visual', t('ambience.personalisation.visualProfiles'), t('ambience.personalisation.noneVisual'), personalisation.visual]] as [domain, title, empty, summary] (domain)}
                    <p class="lib-title">{title}</p>
                    {#if summary?.profiles?.length}
                        <ul class="profile-list">
                            {#each summary.profiles as prof (prof.id)}
                                <li class="profile-row">
                                    <div class="profile-main">
                                        <span class="profile-name">{prof.name} <span class="dim">{prof.is_primary ? t('ambience.personalisation.profileMetaPrimary', { version: prof.version, author: prof.author, licence: prof.licence }) : t('ambience.personalisation.profileMeta', { version: prof.version, author: prof.author, licence: prof.licence })}</span></span>
                                        <span class="dim">{prof.outputs?.join(', ')}</span>
                                    </div>
                                    <div class="profile-controls">
                                        <label class="enable-label">
                                            <input
                                                type="checkbox"
                                                checked={prof.enabled}
                                                onchange={e => act(() => setProfileEnabled(domain, prof.id, e.currentTarget.checked))}
                                            /> {t('ambience.personalisation.onLabel')}
                                        </label>
                                        <label class="weight-label">
                                            ×<input
                                                type="range" min="0" max="2" step="0.05" value={prof.weight}
                                                onchange={e => act(() => setProfileWeight(domain, prof.id, parseFloat(e.currentTarget.value)))}
                                            /><b>{Number(prof.weight).toFixed(2)}</b>
                                        </label>
                                        <button class="al-btn al-btn-sm al-btn-ghost" onclick={() => exportOne(domain, prof)}>{t('ambience.personalisation.exportEllipsis')}</button>
                                        <button class="al-icon-btn" aria-label={t('ambience.personalisation.removeProfileAria', { name: prof.name })} onclick={() => act(() => removeProfile(domain, prof.id), t('toasts.ambience.profileRemoved'))}>×</button>
                                    </div>
                                </li>
                            {/each}
                        </ul>
                    {:else}
                        <p class="caption">{empty}</p>
                    {/if}
                {/each}
                <div class="row">
                    <button class="al-btn al-btn-sm" onclick={previewImportFile}>{t('ambience.personalisation.importProfileEllipsis')}</button>
                    <span class="caption">{t('ambience.personalisation.previewCaption')}</span>
                </div>
                {#if pendingPreview}
                    <div class="preview-card">
                        <p class="preview-title">{pendingPreview.meta.name} <span class="dim">({pendingPreview.kind})</span></p>
                        <p class="caption">
                            {t('ambience.personalisation.previewBy', { author: pendingPreview.meta.author, licence: pendingPreview.meta.licence })}{#if pendingPreview.meta.attribution}{t('ambience.personalisation.previewAttribution', { attribution: pendingPreview.meta.attribution })}{/if}
                        </p>
                        <p class="caption">
                            {t('ambience.personalisation.previewSchema', { version: pendingPreview.meta.perception_schema_version, arch: pendingPreview.meta.model_arch, deps: pendingPreview.meta.dependencies?.join(', '), outputs: pendingPreview.summary.outputs?.join(', ') })}
                        </p>
                        <p class="caption ok">{t('ambience.personalisation.previewCompatible')}</p>
                        <div class="row">
                            <button class="al-btn al-btn-sm" disabled={ambienceUi.busy} onclick={confirmImport}>{t('ambience.personalisation.importProfile')}</button>
                            <button class="al-btn al-btn-sm al-btn-ghost" onclick={() => { pendingPreview = null; pendingText = null; }}>{t('common.cancel')}</button>
                        </div>
                    </div>
                {/if}
            </div>
        </section>
    </div>

    <p class="caption">{t('ambience.personalisation.pathCaption')}</p>
</div>

<style>
.pers-panel {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    width: 100%;
    max-width: 1320px;
    margin-inline: auto;
}

.insight-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--space-2);
}
.insight-card { min-width: 0; }
.card-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3) var(--space-3);
}
.span-2 { grid-column: span 2; }
.wide { grid-column: 1 / -1; }
@media (max-width: 1180px) { .insight-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 760px) {
    .insight-grid { grid-template-columns: minmax(0, 1fr); }
    .span-2, .wide { grid-column: 1 / -1; }
}

.toggle-row { display: flex; align-items: center; gap: var(--space-2); }
.switch { width: 38px; height: 22px; flex: none; border-radius: var(--radius-full); border: 1px solid var(--color-border-bright); background: var(--color-surface-0); position: relative; cursor: pointer; padding: 0; }
.switch-knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: var(--radius-full); background: var(--color-text-dim); transition: left 140ms ease, background 140ms ease; }
.switch.on { background: var(--color-accent-subtle); border-color: var(--color-accent-border); }
.switch.on .switch-knob { left: 18px; background: var(--color-accent); box-shadow: var(--glow-accent); }
.switch:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.toggle-label { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); }

.hint { max-width: 90ch; font-size: var(--font-size-xs); color: var(--color-text-secondary); line-height: var(--line-height-loose); }
.caption { font-size: var(--font-size-2xs); color: var(--color-text-secondary); line-height: 1.5; }

.sliders {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 2px var(--space-4);
    align-items: center;
}
.slider-row { display: grid; grid-template-columns: 118px minmax(0, 1fr) 36px; align-items: center; gap: var(--space-2); font-size: var(--font-size-xs); color: var(--color-text-secondary); text-transform: capitalize; }
.slider-row b { text-align: right; font-variant-numeric: tabular-nums; color: var(--color-text); font-size: var(--font-size-2xs); }
.slider-row input[type='range'] { width: 100%; accent-color: var(--color-accent); }

.row { display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; }
.row .al-btn { height: 30px; font-size: var(--font-size-xs); }
.row .axis { flex: 1; min-width: 0; height: 30px; font-size: var(--font-size-xs); }
.al-btn.danger { color: var(--color-danger); }

.chips { display: flex; flex-wrap: wrap; gap: var(--space-1); }
.chip-btn { height: 24px; padding: 0 var(--space-2); border-radius: var(--radius-full); border: 1px solid var(--color-border); background: var(--color-surface-0); color: var(--color-text-secondary); font-size: var(--font-size-2xs); cursor: pointer; }
.chip-btn:hover { color: var(--color-accent-text); border-color: var(--color-accent-border); }
.chip-btn:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

.examples { list-style: none; display: flex; flex-direction: column; gap: 2px; max-height: 180px; overflow-y: auto; }
.examples li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: var(--space-2); padding: 3px var(--space-2); border: 1px solid var(--color-border); border-radius: var(--radius-sm); background: var(--color-surface-0); }
.ex-main { font-size: var(--font-size-2xs); font-weight: var(--font-weight-semibold); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ex-note { font-size: var(--font-size-2xs); color: var(--color-text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 110px; }
.al-icon-btn { width: 22px; height: 22px; border-radius: var(--radius-sm); border: 1px solid transparent; background: transparent; color: var(--color-text-dim); cursor: pointer; font-size: var(--font-size-md); line-height: 1; }
.al-icon-btn:hover { color: var(--color-danger); border-color: var(--color-border); }
.al-select:focus-visible, .al-btn:focus-visible, .al-icon-btn:focus-visible, .slider-row input:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

.lib-title { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); text-transform: capitalize; }
.profile-list { list-style: none; display: flex; flex-direction: column; gap: var(--space-1); }
.profile-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); padding: var(--space-2); border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-0); }
.profile-main { flex: 1 1 220px; display: flex; flex-direction: column; min-width: 0; }
.profile-controls { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); margin-left: auto; }
.profile-name { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.profile-main .dim, .dim { color: var(--color-text-dim); font-weight: var(--font-weight-regular, 400); font-size: var(--font-size-2xs); }
.enable-label, .weight-label { display: inline-flex; align-items: center; gap: 4px; font-size: var(--font-size-2xs); color: var(--color-text-secondary); }
.enable-label input { accent-color: var(--color-accent); }
.weight-label input[type='range'] { width: 72px; accent-color: var(--color-accent); }
.weight-label b { font-variant-numeric: tabular-nums; min-width: 30px; }
.preview-card { border: 1px solid var(--color-accent-border); border-radius: var(--radius-md); background: var(--color-accent-subtle); padding: var(--space-2); display: flex; flex-direction: column; gap: var(--space-1); }
.preview-title { font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); }
.caption.ok { color: var(--color-success); }
</style>
