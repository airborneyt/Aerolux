<!-- src/components/ambience/LayerInspector.svelte -->
<script>
import { act, setLayer, ambience } from '../../stores/ambience.svelte.js';
import ParamField from './ParamField.svelte';
import AmbienceLocation from './AmbienceLocation.svelte';
import PaletteEditor from './PaletteEditor.svelte';
import { t } from '../../stores/locale.svelte.js';

let { layer } = $props();

const LOCATION_KEYS = ['latitude', 'longitude'];

// declared groups per mode. keys not listed fall into "settings" at the end
const GROUPS = {
    solar: [
        { titleKey: 'ambience.group.night', keys: ['night_threshold', 'night_mode', 'night_colour', 'night_zenith', 'night_horizon'] },
        { titleKey: 'ambience.group.season', keys: ['seasonal_strength', 'seasonal_warmth', 'seasonal_saturation', 'seasonal_brightness'], grid: true },
        { titleKey: 'ambience.group.timingOutput', keys: ['offset_hours', 'compressed_minutes', 'brightness'] },
    ],
    solid: [
        { titleKey: 'ambience.group.colour', keys: ['shape', 'colour_a', 'colour_b'] },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    flowing: [
        { titleKey: 'ambience.group.colours', keys: ['colour_a', 'colour_b', 'colour_c'] },
        { titleKey: 'ambience.group.motion', keys: ['variant', 'speed', 'detail', 'angle', 'warp'], grid: true },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    aurora: [
        { titleKey: 'ambience.group.curtains', keys: ['colour_a', 'colour_b', 'colour_c'] },
        { titleKey: 'ambience.group.motion', keys: ['speed', 'bands', 'width'], grid: true },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    breathing: [
        { titleKey: 'ambience.group.breath', keys: ['period_s', 'min_brightness', 'max_brightness'], grid: true },
        { titleKey: 'ambience.group.colour', keys: ['colour'] },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    starfield: [
        { titleKey: 'ambience.group.stars', keys: ['colour', 'density', 'speed', 'seed'], grid: true },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    ripples: [
        { titleKey: 'ambience.group.ripples', keys: ['colour', 'speed', 'interval_s', 'ring_width', 'count', 'decay'], grid: true },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    rainfall: [
        { titleKey: 'ambience.group.rain', keys: ['colour', 'speed', 'density', 'length', 'angle_deg', 'seed'], grid: true },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    spiral: [
        { titleKey: 'ambience.group.colours', keys: ['colour_a', 'colour_b'] },
        { titleKey: 'ambience.group.shape', keys: ['tightness', 'arm_width', 'speed', 'arms'], grid: true },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    life: [
        { titleKey: 'ambience.group.simulation', keys: ['steps_per_second', 'density', 'seed', 'wrap'], grid: true },
        { titleKey: 'ambience.group.colour', keys: ['colour'] },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    'reaction-diffusion': [
        { titleKey: 'ambience.group.medium', keys: ['feed', 'kill', 'diffusion_a', 'diffusion_b', 'steps_per_second', 'seed'], grid: true },
        { titleKey: 'ambience.group.colours', keys: ['colour_a', 'colour_b'] },
        { titleKey: 'ambience.group.output', keys: ['brightness'] },
    ],
    song: [
        { titleKey: 'ambience.group.effect', keys: ['variant'] },
        { titleKey: 'ambience.group.palette', keys: ['colour_low', 'colour_mid', 'colour_high'] },
        { titleKey: 'ambience.group.movement', keys: ['colour_speed', 'drift', 'flow_speed', 'turbulence'], grid: true },
        { titleKey: 'ambience.group.response', keys: ['sensitivity', 'beat_power', 'band_width', 'drum_response', 'vocal_response', 'pan_spread'], grid: true },
        { titleKey: 'ambience.group.depth', keys: ['trail'] },
        { titleKey: 'ambience.group.output', keys: ['idle_glow', 'brightness'], grid: true },
    ],
};

const param = $derived(key => layer.params.find(p => p.key === key));
const valueOf = $derived(key => param(key)?.value);

function visible(key) {
    if (key === 'night_colour') return valueOf('night_mode') === 'dim';
    if (key === 'night_zenith' || key === 'night_horizon') return valueOf('night_mode') === 'custom';
    if (key === 'colour_b') return valueOf('shape') !== 'solid';
    return true;
}

const groups = $derived.by(() => {
    const declared = GROUPS[layer.mode] ?? [];
    const claimed = new Set([...LOCATION_KEYS, ...declared.flatMap(g => g.keys)]);
    const rest = layer.params.map(p => p.key).filter(k => !claimed.has(k));
    return [
        ...declared,
        ...(rest.length ? [{ titleKey: 'ambience.group.settings', keys: rest }] : []),
    ].map(g => ({ ...g, params: g.keys.map(param).filter(Boolean).filter(p => visible(p.key)) }))
        .filter(g => g.params.length);
});

const opacity = $derived({ key: 'opacity', label: t('ambience.param.opacity'), type: 'number', min: 0, max: 1, step: 0.01, value: layer.opacity, hint: '' });
const blend = $derived({
    key: 'blend', label: t('ambience.param.blend'), type: 'choice', value: layer.blend,
    options: ['normal', 'add', 'multiply', 'screen', 'max'],
    hint: t('ambience.blend.hint'),
});

const isSolar = $derived(layer.mode === 'solar');
const modeInfo = $derived(ambience.modes.find(m => m.id === layer.mode) ?? null);
const modeLabel = $derived.by(() => {
    if (!modeInfo) return layer.mode;
    const key = `ambience.catalog.mode.${modeInfo.id}`;
    const value = t(key);
    return value === key ? modeInfo.label : value;
});
const isAudio = $derived(modeInfo?.kind === 'audio');

function setLocation(lat, lon) {
    act(async () => {
        await setLayer(layer.id, 'param', lat, 'latitude');
        await setLayer(layer.id, 'param', lon, 'longitude');
    }, t('toasts.ambience.locationUpdated'));
}
</script>

<section class="inspector al-pane" aria-labelledby="insp-title">
    <header class="al-pane-head">
        <h2 id="insp-title" class="al-pane-title inspector-title" title={layer.label}>{layer.label}</h2>
        <span class="al-pane-meta inspector-meta">
            {#if isAudio}<span class="al-status-dot ok" aria-hidden="true"></span>{/if}
            {isAudio ? t('ambience.kind.audioReactive') : modeLabel}
        </span>
    </header>

    <div class="al-pane-body inspector-body">
        {#if layer.error}<p class="al-warning" role="status">{layer.error}</p>{/if}

        <div class="group">
            <h3 class="group-title">{t('ambience.group.output')}</h3>
            <div class="stack">
                <ParamField layerId={layer.id} field="opacity" param={opacity} />
                <ParamField layerId={layer.id} field="blend" param={blend} />
            </div>
        </div>

        {#if isSolar}
            <div class="group">
                <h3 class="group-title">{t('ambience.location.title')}</h3>
                <AmbienceLocation
                    latitude={valueOf('latitude') ?? 0}
                    longitude={valueOf('longitude') ?? 0}
                    onchange={setLocation}
                />
            </div>

            <div class="group">
                <details class="disclosure">
                    <summary>
                        <span class="group-title">{t('ambience.palette.skyPalette')}</span>
                        <span class="summary-hint">{t('ambience.palette.skyHint')}</span>
                    </summary>
                    <div class="disclosure-body">
                        {#key layer.id}
                            <PaletteEditor
                                layerId={layer.id}
                                latitude={valueOf('latitude') ?? 0}
                                longitude={valueOf('longitude') ?? 0}
                            />
                        {/key}
                    </div>
                </details>
            </div>
        {/if}

        {#each groups as group (group.titleKey)}
            <div class="group">
                <h3 class="group-title">{t(group.titleKey)}</h3>
                <div class={group.grid ? 'grid' : 'stack'}>
                    {#each group.params as p (p.key)}
                        <ParamField layerId={layer.id} param={p} />
                    {/each}
                </div>
            </div>
        {/each}
    </div>
</section>

<style>
.inspector { min-height: 0; container-type: inline-size; }
.inspector-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.inspector-meta { display: inline-flex; align-items: center; gap: var(--space-2); flex: none; }
.inspector-meta .al-status-dot { width: 5px; height: 5px; }

.inspector-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-4) var(--space-4) var(--space-5);
}

.group { display: flex; flex-direction: column; gap: var(--space-3); padding-top: var(--space-4); border-top: 1px solid var(--color-border); }
.group:first-child { border-top: none; padding-top: 0; }
.group-title { font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); color: var(--color-text); margin: 0; letter-spacing: 0; }

.stack { display: flex; flex-direction: column; gap: var(--space-4); }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-4) var(--space-3); }

@container (max-width: 380px) {
    .grid { grid-template-columns: minmax(0, 1fr); }
}

.disclosure summary {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--space-2);
    align-items: center;
    cursor: pointer;
    list-style: none;
    border-radius: var(--radius-sm);
}
.disclosure summary::-webkit-details-marker { display: none; }
.disclosure summary > :first-child { grid-column: 1; }
.disclosure summary > .summary-hint { grid-column: 1; grid-row: 2; }
.disclosure summary::after {
    content: '+';
    grid-column: 2;
    grid-row: 1 / span 2;
    font-size: var(--font-size-lg);
    color: var(--color-text-secondary);
}
.disclosure[open] summary::after { content: '−'; }
.summary-hint { font-size: var(--font-size-xs); color: var(--color-text-secondary); font-weight: var(--font-weight-regular); }
.disclosure-body { margin-top: var(--space-4); }

.disclosure summary:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
