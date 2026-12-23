<!-- src/components/ambience/MappingPanel.svelte -->
<script>
import { onMount } from 'svelte';
import { save, open } from '@tauri-apps/plugin-dialog';
import { readTextFile, writeTextFile } from '@tauri-apps/plugin-fs';
import { showToast } from '../../lib/aerolux/toast.js';
import {
    mapping, ambienceUi, act, refreshMapping, setMappingEnabled,
    loadMappingPreset, saveMappingText, mappingText,
} from '../../stores/ambience.svelte.js';
import { t, formatNumber, formatPercent } from '../../stores/locale.svelte.js';

const SOURCES = [
    'warmth', 'brightness', 'softness', 'roughness', 'airiness',
    'harmonic_richness', 'sonic_thickness', 'punch', 'attack', 'decay',
    'rhythmic_complexity', 'spectral_complexity', 'layering',
    'perceived_density', 'dynamic_intensity', 'tension', 'spaciousness',
    'atmosphere_calm', 'atmosphere_energetic', 'atmosphere_tense', 'atmosphere_warm',
    'confidence',
];
const TARGETS = [
    'brightness', 'intensity', 'movement_speed', 'movement_direction',
    'spatial_spread', 'effect_density', 'repetition', 'transition_rate',
    'temporal_variation', 'palette_shift', 'palette_saturation',
];
const CURVES = ['linear', 'smoothstep', 'invert'];

let draft = $state(null);
let draftRev = -1;
let presetChoice = $state('');

onMount(async () => {
    try {
        await refreshMapping();
    } catch (e) {
        console.warn('Mapping status unavailable:', e);
    }
});

$effect(() => {
    if (mapping.profile && mapping.rev !== draftRev) {
        draftRev = mapping.rev;
        draft = JSON.parse(JSON.stringify(mapping.profile));
        presetChoice = mapping.presets.includes(mapping.profile.name) ? mapping.profile.name : '';
    }
});

const intention = $derived(mapping.intention);
const own = (v, digits = 2) => (v === null || v === undefined ? '—' : formatNumber(Number(v), { minimumFractionDigits: digits, maximumFractionDigits: digits }));
const pct = v => (v === null || v === undefined ? '—' : formatPercent(v));

function addRule() {
    if (!draft) return;
    draft.rules = [...draft.rules, {
        id: `rule-${Date.now()}`,
        enabled: true,
        source: 'warmth',
        target: 'brightness',
        in_min: 0,
        in_max: 1,
        out_min: 0.5,
        out_max: 1,
        curve: 'linear',
        weight: 1,
    }];
}

function removeRule(i) {
    draft.rules = draft.rules.filter((_, j) => j !== i);
}

function applyDraft() {
    if (!draft) return;
    act(() => saveMappingText(JSON.stringify(draft, null, 2)), t('toasts.ambience.mappingApplied'));
}

const PRESET_KEYS = {
    Balanced: 'ambience.catalog.preset.balanced',
    Impulse: 'ambience.catalog.preset.impulse',
    Atmospheric: 'ambience.catalog.preset.atmospheric',
};
function presetLabel(name) {
    const key = PRESET_KEYS[name];
    return key ? t(key) : name;
}
function modeIdLabel(id) {
    if (!id) return '—';
    const key = `ambience.catalog.mode.${id}`;
    const value = t(key);
    return value === key ? id : value;
}

function loadPreset() {
    if (!presetChoice) return;
    act(() => loadMappingPreset(presetChoice), t('toasts.ambience.presetLoaded', { name: presetLabel(presetChoice) }));
}

async function saveFile() {
    try {
        const text = await mappingText();
        const path = await save({
            defaultPath: 'mapping.ambience-mapping.json',
            filters: [{ name: t('ambience.mapping.mappingFilter'), extensions: ['json'] }],
        });
        if (!path) return;
        await writeTextFile(path, text);
        showToast(t('toasts.ambience.mappingSaved'), 'success', 1800);
    } catch (e) {
        ambienceUi.error = String(e);
    }
}

async function openFile() {
    try {
        const picked = await open({ multiple: false, filters: [{ name: t('ambience.mapping.mappingFilter'), extensions: ['json'] }] });
        const path = Array.isArray(picked) ? picked[0] : picked;
        if (!path) return;
        const text = await readTextFile(path);
        act(() => saveMappingText(text), t('toasts.ambience.mappingLoaded'));
    } catch (e) {
        ambienceUi.error = String(e);
    }
}
</script>

<div class="mapping-panel">
    <div class="toggle-row">
        <button
            class="switch {mapping.enabled ? 'on' : ''}"
            role="switch"
            aria-checked={mapping.enabled}
            aria-label={t('ambience.mapping.enabledLabel')}
            disabled={ambienceUi.busy}
            onclick={() => act(() => setMappingEnabled(!mapping.enabled))}
        ><span class="switch-knob"></span></button>
        <span class="toggle-label">{mapping.enabled ? t('ambience.mapping.on') : t('ambience.mapping.off')}</span>
        <span class="profile-name" title={t('ambience.mapping.activeProfile')}>{draft?.name ?? '—'}</span>
    </div>
    <p class="hint">
        {t('ambience.mapping.hintBefore')}<b>{t('ambience.mapping.hintEffectName')}</b>{t('ambience.mapping.hintAfter')}
    </p>

    <div class="insight-grid">
        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.mapping.currentDecision')}</h3>
            </header>
            <div class="card-body">
                {#if intention}
                    <dl class="stats">
                        <div class="stat"><dt>{t('ambience.mapping.stat.effect')}</dt><dd>{modeIdLabel(intention.selected_mode)}</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.brightness')}</dt><dd>{own(intention.brightness)}×</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.intensity')}</dt><dd>{own(intention.intensity)}×</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.speed')}</dt><dd>{own(intention.movement_speed)}×</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.direction')}</dt><dd>{intention.movement_direction > 0.05 ? '→' : intention.movement_direction < -0.05 ? '←' : '·'} {own(Math.abs(intention.movement_direction))}</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.spread')}</dt><dd>{own(intention.spatial_spread)}×</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.density')}</dt><dd>{own(intention.effect_density)}×</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.repetition')}</dt><dd>{pct(intention.repetition)}</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.transitions')}</dt><dd>{pct(intention.transition_rate)}</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.temporalVariation')}</dt><dd>{pct(intention.temporal_variation)}</dd></div>
                        <div class="stat"><dt>{t('ambience.mapping.stat.paletteShift')}</dt><dd>{own(intention.palette_shift, 0)}°</dd></div>
                    </dl>
                {:else}
                    <p class="caption">{t('ambience.mapping.noDecision')}</p>
                {/if}
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.mapping.presetsFiles')}</h3>
            </header>
            <div class="card-body">
                <div class="row">
                    <label class="sr-only" for="mapping-preset">{t('ambience.mapping.presetLabel')}</label>
                    <select id="mapping-preset" class="al-select" bind:value={presetChoice} disabled={ambienceUi.busy}>
                        <option value="">{t('ambience.mapping.customFile')}</option>
                        {#each mapping.presets as name (name)}<option value={name}>{presetLabel(name)}</option>{/each}
                    </select>
                    <button class="al-btn al-btn-sm" onclick={loadPreset} disabled={!presetChoice || ambienceUi.busy}>{t('ambience.action.load')}</button>
                </div>
                <div class="row">
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={openFile} disabled={ambienceUi.busy}>{t('common.open')}…</button>
                    <button class="al-btn al-btn-sm al-btn-ghost" onclick={saveFile} disabled={ambienceUi.busy}>{t('ambience.mapping.saveAs')}</button>
                </div>
            </div>
        </section>

        <section class="al-group insight-card rules-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.mapping.rules')}</h3>
            </header>
            <div class="card-body">
                <p class="caption">{t('ambience.mapping.rulesCaption')}</p>
                {#if draft}
                    <div class="rules">
                        {#each draft.rules as rule, i (rule.id)}
                            <div class="rule-row {rule.enabled ? '' : 'disabled'}">
                                <div class="rule-line">
                                    <input type="checkbox" bind:checked={rule.enabled} aria-label={t('ambience.mapping.enableRule', { id: rule.id })} />
                                    <select class="al-select" bind:value={rule.source} aria-label={t('ambience.mapping.ruleSource')}>
                                        {#each SOURCES as s (s)}<option value={s}>{t(`ambience.perceptionField.${s}`)}</option>{/each}
                                    </select>
                                    <span aria-hidden="true">→</span>
                                    <select class="al-select" bind:value={rule.target} aria-label={t('ambience.mapping.ruleTarget')}>
                                        {#each TARGETS as tg (tg)}<option value={tg}>{t(`ambience.mappingTarget.${tg}`)}</option>{/each}
                                    </select>
                                    <button class="al-icon-btn" aria-label={t('ambience.mapping.removeRule')} onclick={() => removeRule(i)}>×</button>
                                </div>
                                <div class="rule-line numbers">
                                    <label>{t('ambience.mapping.out')} <input type="number" step="0.05" bind:value={rule.out_min} aria-label={t('ambience.mapping.outputMin')} /></label>
                                    <label>{t('ambience.mapping.to')} <input type="number" step="0.05" bind:value={rule.out_max} aria-label={t('ambience.mapping.outputMax')} /></label>
                                    <select class="al-select curve" bind:value={rule.curve} aria-label={t('ambience.mapping.ruleCurve')}>
                                        {#each CURVES as c (c)}<option value={c}>{t(`ambience.mappingCurve.${c}`)}</option>{/each}
                                    </select>
                                </div>
                            </div>
                        {/each}
                        {#if !draft.rules.length}<p class="caption">{t('ambience.mapping.noRules')}</p>{/if}
                    </div>
                    <div class="row">
                        <button class="al-btn al-btn-sm al-btn-ghost" onclick={addRule}>{t('ambience.mapping.addRule')}</button>
                        <button class="al-btn al-btn-sm apply" onclick={applyDraft} disabled={ambienceUi.busy}>{t('ambience.mapping.applyPreview')}</button>
                    </div>
                    {#if draft.selection?.length}
                        <p class="caption">{t('ambience.mapping.effectCandidates', { candidates: draft.selection.map(s => s.mode).join(' · ') })}</p>
                    {/if}
                {:else}
                    <p class="caption">{t('ambience.mapping.loading')}</p>
                {/if}
            </div>
        </section>
    </div>
</div>

<style>
.mapping-panel {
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
@media (max-width: 1180px) {
    .insight-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .rules-card { grid-column: 1 / -1; }
}
@media (max-width: 760px) { .insight-grid { grid-template-columns: minmax(0, 1fr); } }

.toggle-row { display: flex; align-items: center; gap: var(--space-2); }
.switch { width: 38px; height: 22px; flex: none; border-radius: var(--radius-full); border: 1px solid var(--color-border-bright); background: var(--color-surface-0); position: relative; cursor: pointer; padding: 0; }
.switch-knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: var(--radius-full); background: var(--color-text-dim); transition: left 140ms ease, background 140ms ease; }
.switch.on { background: var(--color-accent-subtle); border-color: var(--color-accent-border); }
.switch.on .switch-knob { left: 18px; background: var(--color-accent); box-shadow: var(--glow-accent); }
.switch:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.toggle-label { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); }
.profile-name { margin-left: auto; font-size: var(--font-size-xs); color: var(--color-accent-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(128px, 1fr)); gap: var(--space-1) var(--space-3); }
.stat { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); min-width: 0; }
.stat dt { font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.stat dd { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); font-variant-numeric: tabular-nums; white-space: nowrap; }

.row { display: flex; gap: var(--space-2); align-items: center; }
.row .al-select { flex: 1; min-width: 0; height: 30px; font-size: var(--font-size-xs); }
.row .al-btn { height: 30px; font-size: var(--font-size-xs); }
.apply { margin-left: auto; }

.rules {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr));
    gap: var(--space-2);
    align-items: start;
}
.rule-row { border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-0); padding: var(--space-2); display: flex; flex-direction: column; gap: var(--space-1); }
.rule-row.disabled { opacity: 0.45; }
.rule-line { display: flex; align-items: center; gap: var(--space-1); }
.rule-line .al-select { flex: 1; min-width: 0; height: 26px; font-size: var(--font-size-2xs); padding: 0 4px; }
.rule-line input[type='checkbox'] { flex: none; accent-color: var(--color-accent); }
.rule-line.numbers label { display: inline-flex; align-items: center; gap: 4px; font-size: var(--font-size-2xs); color: var(--color-text-secondary); }
.rule-line.numbers input[type='number'] { width: 56px; height: 24px; font-size: var(--font-size-2xs); color: var(--color-text); background: var(--color-surface-1); border: 1px solid var(--color-border); border-radius: var(--radius-sm); padding: 0 4px; font-variant-numeric: tabular-nums; }
.rule-line .curve { flex: 0 1 92px; margin-left: auto; }
.al-icon-btn { flex: none; width: 24px; height: 24px; border-radius: var(--radius-sm); border: 1px solid transparent; background: transparent; color: var(--color-text-dim); cursor: pointer; font-size: var(--font-size-md); line-height: 1; }
.al-icon-btn:hover { color: var(--color-danger); border-color: var(--color-border); }

.caption { font-size: var(--font-size-2xs); color: var(--color-text-secondary); line-height: 1.5; }
.hint { max-width: 90ch; font-size: var(--font-size-xs); color: var(--color-text-secondary); line-height: var(--line-height-loose); }
.hint b { color: var(--color-text); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.al-select:focus-visible, .al-btn:focus-visible, .al-icon-btn:focus-visible, .rule-line input:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
