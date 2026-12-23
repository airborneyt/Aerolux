<!-- src/components/ambience/AnalysisInspector.svelte -->
<script>
import { onMount, untrack } from 'svelte';
import { audio, subscribeAudio, refreshFeatureSchema } from '../../stores/audio.svelte.js';
import { t, formatNumber, formatPercent } from '../../stores/locale.svelte.js';

const METRICS = [
    { key: 'rms_dbfs', labelKey: 'ambience.metric.rms', min: -80, max: 0, unit: 'dBFS' },
    { key: 'perceived_loudness_dbfs', labelKey: 'ambience.metric.perceivedLoudness', min: -80, max: 0, unit: 'dBFS' },
    { key: 'peak_dbfs', labelKey: 'ambience.metric.peak', min: -80, max: 0, unit: 'dBFS' },
    { key: 'crest_factor_db', labelKey: 'ambience.metric.crestFactor', min: 0, max: 40, unit: 'dB' },
    { key: 'transient_strength', labelKey: 'ambience.metric.transients', min: 0, max: 1, unit: '' },
    { key: 'spectral_flux', labelKey: 'ambience.metric.spectralFlux', min: 0, max: 1, unit: '' },
    { key: 'spectral_centroid', labelKey: 'ambience.metric.centroid', min: 0, max: 1, unit: '' },
    { key: 'spectral_rolloff', labelKey: 'ambience.metric.rolloff', min: 0, max: 1, unit: '' },
    { key: 'dynamic_range_db', labelKey: 'ambience.metric.dynamicRange', min: 0, max: 60, unit: 'dB' },
];
const HISTORY_POINTS = 140;

let metricKey = $state('rms_dbfs');
let history = $state([]);
let lastSeq = -1;
let release = null;

onMount(() => {
    release = subscribeAudio();
    refreshFeatureSchema().catch(() => {});
    return () => release?.();
});

// untrack(): the effect's trigger is the measured snapshot alone
$effect(() => {
    const m = audio.measured;
    if (!m || m.seq === lastSeq || m.seq === 0) return;
    if (m.seq < lastSeq) untrack(() => { history = []; });
    lastSeq = m.seq;
    const point = { seq: m.seq };
    for (const mt of METRICS) point[mt.key] = m[mt.key] ?? mt.min;
    untrack(() => { history = [...history.slice(-(HISTORY_POINTS - 1)), point]; });
});

const m = $derived(audio.measured);
const f = $derived(audio.features);
const running = $derived(audio.status.running);
const metric = $derived(METRICS.find(x => x.key === metricKey) ?? METRICS[0]);
const specFor = id => audio.featureSchema.find(s => s.id === id);

const FEATURE_KEYS = {
    'measured.rms_dbfs.description': 'ambience.catalog.feature.rmsDbfsDescription',
    'measured.perceived_loudness_dbfs.interpretation': 'ambience.catalog.feature.perceivedLoudnessInterpretation',
    'measured.peak_dbfs.description': 'ambience.catalog.feature.peakDbfsDescription',
    'measured.crest_factor_db.description': 'ambience.catalog.feature.crestFactorDescription',
    'measured.dynamic_range_db.interpretation': 'ambience.catalog.feature.dynamicRangeInterpretation',
    'measured.energy_variation.interpretation': 'ambience.catalog.feature.energyVariationInterpretation',
};
function specText(id, field) {
    const text = specFor(id)?.[field] ?? '';
    const key = FEATURE_KEYS[`${id}.${field}`];
    return key ? t(key) : text;
}

const trace = $derived.by(() => {
    const { min, max } = metric;
    const n = history.length;
    if (n < 2) return { line: '', latest: null, lo: null, hi: null };
    const pts = history.map((p, i) => {
        const x = (i / (n - 1)) * 280;
        const v = Math.min(max, Math.max(min, p[metric.key] ?? min));
        const y = 60 - ((v - min) / Math.max(1e-6, max - min)) * 56;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const values = history.map(p => p[metric.key]);
    return {
        line: pts.join(' '),
        latest: values[values.length - 1],
        lo: Math.min(...values),
        hi: Math.max(...values),
    };
});

const hz = v => t('ambience.analysis.hzValue', { value: v >= 1000 ? formatNumber(v / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : formatNumber(Math.round(v)), unit: v >= 1000 ? 'kHz' : 'Hz' });
const db = v => t('ambience.analysis.dbValue', { value: v <= -79.9 ? '−80' : formatNumber(Math.round(v)) });
const pct = v => formatPercent(Math.max(0, Math.min(1, v ?? 0)));
const sharePct = pct;
const trendWord = $derived(!running || !f.active ? '—' : f.range > 0.6 ? t('ambience.context.building') : f.range < 0.4 ? t('ambience.context.settling') : t('ambience.context.steady'));
const balanceWord = $derived(!running ? '—' : m.stereo_balance < 0.42 ? t('ambience.pan.left') : m.stereo_balance > 0.58 ? t('ambience.pan.right') : t('ambience.pan.centre'));
</script>

<div class="inspector">
    <p class="status" aria-live="polite">
        {#if running}
            <span class="dot ok" aria-hidden="true"></span>
            <span class="status-text" title={audio.status.device ?? ''}>{t('ambience.analysis.inputLine', { device: audio.status.device ?? t('ambience.audio.inputFallback'), sampleRate: formatNumber(audio.status.sample_rate), channels: formatNumber(audio.status.channels) })}</span>
        {:else}
            <span class="dot" aria-hidden="true"></span>
            <span class="status-text">{t('ambience.analysis.noInput')}</span>
        {/if}
    </p>

    <div class="insight-grid">
        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.analysis.energy')}</h3>
            </header>
            <div class="card-body">
                <dl class="stats">
                    <div class="stat" title={specText('measured.rms_dbfs', 'description')}>
                        <dt>RMS</dt><dd>{running ? db(m.rms_dbfs) : '—'}</dd>
                    </div>
                    <div class="stat" title={specText('measured.perceived_loudness_dbfs', 'interpretation')}>
                        <dt>{t('ambience.metric.perceivedLoudness')}</dt><dd class={running && m.signal_confidence < 0.3 ? 'dim' : ''}>{running ? db(m.perceived_loudness_dbfs) : '—'}</dd>
                    </div>
                    <div class="stat" title={specText('measured.peak_dbfs', 'description')}>
                        <dt>{t('ambience.metric.peak')}</dt><dd class={running && m.peak_dbfs > -3 ? 'hot' : ''}>{running ? db(m.peak_dbfs) : '—'}</dd>
                    </div>
                    <div class="stat" title={specText('measured.crest_factor_db', 'description')}>
                        <dt>{t('ambience.analysis.crest')}</dt><dd>{running ? t('ambience.analysis.dbDecimal', { value: formatNumber(m.crest_factor_db, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) }) : '—'}</dd>
                    </div>
                </dl>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.analysis.spectrum')}</h3>
            </header>
            <div class="card-body">
                <div class="spectrum" role="img" aria-label={t('ambience.analysis.bandDistribution')}>
                    {#each f.bands ?? [] as v, i (i)}
                        <span class="bin" style="transform: scaleY({Math.max(0.04, v ?? 0)})"></span>
                    {/each}
                </div>
                <p class="caption">
                    {t('ambience.analysis.spectrumCaption', { centroid: running ? hz(m.spectral_centroid_hz) : '—', rolloff: running ? hz(m.spectral_rolloff_hz) : '—', flatness: running ? formatNumber(m.spectral_flatness, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—' })}
                </p>
                <div class="shares" role="img" aria-label={t('ambience.analysis.bandShares')}>
                    <span class="share low" style="width: {sharePct(m.low_energy_share)}"></span>
                    <span class="share mid" style="width: {sharePct(m.mid_energy_share)}"></span>
                    <span class="share high" style="width: {sharePct(m.high_energy_share)}"></span>
                </div>
                <p class="caption">{t('ambience.analysis.powerCaption', { low: sharePct(m.low_energy_share), mid: sharePct(m.mid_energy_share), high: sharePct(m.high_energy_share) })}</p>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.analysis.transientsRhythm')}</h3>
            </header>
            <div class="card-body">
                <div class="meters">
                    <div class="meter">
                        <span class="meter-label">{t('ambience.analysis.transient')}</span>
                        <span class="track" role="meter" aria-label={t('ambience.analysis.transientStrength')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(m.transient_strength * 100)}>
                            <span class="fill transient" style="transform: scaleX({m.transient_strength})"></span>
                        </span>
                        <span class="meter-value">{pct(m.transient_strength)}</span>
                    </div>
                    <div class="meter">
                        <span class="meter-label">{t('ambience.analysis.flux')}</span>
                        <span class="track" role="meter" aria-label={t('ambience.metric.spectralFlux')} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(m.spectral_flux * 100)}>
                            <span class="fill flux" style="transform: scaleX({m.spectral_flux})"></span>
                        </span>
                        <span class="meter-value">{pct(m.spectral_flux)}</span>
                    </div>
                </div>
                <p class="caption">
                    {t('ambience.analysis.tempoEst', { tempo: running && m.tempo_bpm > 0 ? t('ambience.analysis.bpmValue', { value: formatNumber(Math.round(m.tempo_bpm)) }) : '—' })}
                    {#if running && m.tempo_bpm > 0}{t('ambience.analysis.confidenceShort', { value: pct(m.tempo_confidence) })}{/if}
                    {t('ambience.analysis.pulseValue', { value: running ? pct(m.pulse_regularity) : '—' })}
                </p>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.analysis.dynamics')}</h3>
            </header>
            <div class="card-body">
                <dl class="stats">
                    <div class="stat" title={specText('measured.dynamic_range_db', 'interpretation')}>
                        <dt>{t('ambience.analysis.dynRange')}</dt><dd>{running ? t('ambience.analysis.dbValue', { value: formatNumber(Math.round(m.dynamic_range_db)) }) : '—'}</dd>
                    </div>
                    <div class="stat" title={specText('measured.energy_variation', 'interpretation')}>
                        <dt>{t('ambience.analysis.variation')}</dt><dd>{running ? pct(m.energy_variation) : '—'}</dd>
                    </div>
                </dl>
                <p class="caption">{t('ambience.analysis.trendCaption', { trend: trendWord, confidence: running ? pct(m.signal_confidence) : '—' })}</p>
                <p class="caption">
                    {t('ambience.analysis.stereoCaption', { balance: balanceWord, correlation: running ? formatNumber(m.stereo_correlation, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—', left: running ? db(m.left_rms_dbfs) : '—', right: running ? db(m.right_rms_dbfs) : '—' })}
                </p>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.analysis.pitchChroma')}</h3>
            </header>
            <div class="card-body">
                <p class="caption">
                    {t('ambience.analysis.pitchCaption', { pitch: running && m.pitch_hz > 0 ? hz(m.pitch_hz) : '—', clarity: running ? pct(m.pitch_clarity) : '—', tonal: running ? pct(m.chroma_strength) : '—' })}
                </p>
                <div class="spectrum chroma" role="img" aria-label={t('ambience.analysis.chromaLabel')}>
                    {#each m.chroma ?? [] as v, i (i)}
                        <span class="bin" style="transform: scaleY({Math.max(0.04, v ?? 0)})"></span>
                    {/each}
                </div>
                <p class="caption">{t('ambience.analysis.pitchClasses')}</p>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.analysis.history')}</h3>
            </header>
            <div class="card-body">
                <div class="history-head">
                    <label class="sr-only" for="history-metric">{t('ambience.analysis.historyMeasurement')}</label>
                    <select id="history-metric" class="al-select" bind:value={metricKey}>
                        {#each METRICS as mt (mt.key)}<option value={mt.key}>{t(mt.labelKey)}</option>{/each}
                    </select>
                    <span class="history-now">{trace.latest === null ? '—' : `${trace.latest.toFixed(metric.max <= 1 ? 2 : 0)} ${metric.unit}`}</span>
                </div>
                <svg class="trace" viewBox="0 0 280 64" preserveAspectRatio="none" role="img"
                    aria-label={t('ambience.analysis.historyOf', { label: t(metric.labelKey), min: trace.lo ?? '—', max: trace.hi ?? '—' })}>
                    <polyline points={trace.line} fill="none" stroke="var(--color-accent)" stroke-width="1.5" vector-effect="non-scaling-stroke" />
                </svg>
                <p class="caption">
                    {#if trace.lo !== null}{t('ambience.analysis.minMax', { min: formatNumber(trace.lo, { minimumFractionDigits: metric.max <= 1 ? 2 : 0, maximumFractionDigits: metric.max <= 1 ? 2 : 0 }), max: formatNumber(trace.hi, { minimumFractionDigits: metric.max <= 1 ? 2 : 0, maximumFractionDigits: metric.max <= 1 ? 2 : 0 }), unit: metric.unit })}{:else}{t('ambience.analysis.listenToBuild')}{/if}
                </p>
            </div>
        </section>
    </div>

    <p class="hint">{t('ambience.analysis.hint')}</p>
</div>

<style>
.inspector {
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
@media (max-width: 1180px) { .insight-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 760px) { .insight-grid { grid-template-columns: minmax(0, 1fr); } }

.status { display: flex; align-items: center; gap: var(--space-2); min-height: 16px; font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.status-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dot { width: 7px; height: 7px; flex: none; border-radius: var(--radius-full); background: var(--color-text-dim); }
.dot.ok { background: var(--color-success); box-shadow: var(--glow-success); }

.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(136px, 1fr)); gap: var(--space-1) var(--space-3); }
.stat { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); min-width: 0; }
.stat dt { font-size: var(--font-size-xs); color: var(--color-text-secondary); white-space: nowrap; }
.stat dd { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); font-variant-numeric: tabular-nums; white-space: nowrap; }
.stat dd.dim { color: var(--color-text-dim); font-weight: var(--font-weight-regular, 400); }
.stat dd.hot { color: var(--color-danger); }

.spectrum {
    display: flex; align-items: stretch; gap: 2px; height: 26px; padding: 2px;
    border: 1px solid var(--color-border); border-radius: var(--radius-md);
    background: var(--color-surface-0); overflow: hidden;
}
.bin { flex: 1; height: 100%; border-radius: 1px; background: linear-gradient(to top, var(--color-accent), var(--color-success)); transform-origin: bottom; transition: transform 90ms linear; }
.caption { font-size: var(--font-size-2xs); color: var(--color-text-secondary); font-variant-numeric: tabular-nums; line-height: 1.5; }

.shares { display: flex; height: 7px; border: 1px solid var(--color-border); border-radius: var(--radius-full); background: var(--color-surface-0); overflow: hidden; }
.share { height: 100%; transition: width 120ms linear; }
.share.low { background: var(--color-accent); }
.share.mid { background: var(--color-success); }
.share.high { background: var(--color-danger); }

.meters { display: flex; flex-direction: column; gap: var(--space-1); }
.meter { display: grid; grid-template-columns: 58px minmax(0, 1fr) 34px; align-items: center; gap: var(--space-2); }
.meter-label { font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.meter-value { font-size: var(--font-size-2xs); color: var(--color-text-secondary); text-align: right; font-variant-numeric: tabular-nums; }
.track { height: 7px; border-radius: var(--radius-full); background: var(--color-surface-0); border: 1px solid var(--color-border); overflow: hidden; }
.fill { display: block; height: 100%; width: 100%; border-radius: var(--radius-full); transform: scaleX(0); transform-origin: left; transition: transform 90ms linear; }
.fill.transient { background: var(--color-danger); }
.fill.flux { background: var(--color-accent); }

.history-head { display: flex; align-items: center; gap: var(--space-2); }
.history-head .al-select { flex: 1; min-width: 0; height: 28px; font-size: var(--font-size-xs); }
.history-now { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); font-variant-numeric: tabular-nums; white-space: nowrap; }
.trace {
    width: 100%; height: 56px; display: block;
    border: 1px solid var(--color-border); border-radius: var(--radius-md);
    background: var(--color-surface-0);
}
.hint { max-width: 90ch; font-size: var(--font-size-2xs); color: var(--color-text-dim); line-height: var(--line-height-loose); margin-top: var(--space-1); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.al-select:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
