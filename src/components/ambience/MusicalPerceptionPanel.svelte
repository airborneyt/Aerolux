<!-- src/components/ambience/MusicalPerceptionPanel.svelte -->
<script>
import { onMount, untrack } from 'svelte';
import { audio, subscribeAudio } from '../../stores/audio.svelte.js';
import { t, formatPercent } from '../../stores/locale.svelte.js';

const CHARACTERISTICS = [
    'warmth', 'brightness', 'softness', 'roughness', 'airiness',
    'harmonic_richness', 'sonic_thickness', 'punch', 'attack', 'decay',
    'rhythmic_complexity', 'spectral_complexity', 'layering',
    'perceived_density', 'dynamic_intensity', 'tension', 'spaciousness',
].map(key => ({ key, labelKey: `ambience.perceptionField.${key}` }));
const ATMOSPHERE = [
    'atmosphere_calm', 'atmosphere_energetic', 'atmosphere_tense', 'atmosphere_warm',
].map(key => ({ key, labelKey: `ambience.perceptionField.${key}` }));
const HISTORY_KEYS = [...CHARACTERISTICS, ...ATMOSPHERE];
const HISTORY_POINTS = 140;

let metricKey = $state('warmth');
let history = $state([]);
let lastSeq = -1;
let release = null;

onMount(() => {
    release = subscribeAudio();
    return () => release?.();
});

$effect(() => {
    const p = audio.perception;
    if (!p || p.seq === lastSeq || p.seq === 0) return;
    if (p.seq < lastSeq) untrack(() => { history = []; });
    lastSeq = p.seq;
    const point = { seq: p.seq };
    for (const c of HISTORY_KEYS) point[c.key] = p[c.key] ?? 0;
    untrack(() => { history = [...history.slice(-(HISTORY_POINTS - 1)), point]; });
});

const p = $derived(audio.perception);
const running = $derived(audio.status.running);
const pct = v => formatPercent(Math.max(0, Math.min(1, v ?? 0)));
const trace = $derived.by(() => {
    const n = history.length;
    if (n < 2) return { line: '', latest: null };
    const line = history
        .map((pt, i) => {
            const x = (i / (n - 1)) * 280;
            const y = 60 - Math.max(0, Math.min(1, pt[metricKey] ?? 0)) * 56;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return { line, latest: history[n - 1][metricKey] };
});
const metricLabel = $derived.by(() => { const k = HISTORY_KEYS.find(c => c.key === metricKey)?.labelKey; return k ? t(k) : metricKey; });
</script>

<div class="panel">
    <p class="encoder-line">
        <span class="dot {running && p.active ? 'ok' : ''}" aria-hidden="true"></span>
        <span>
            {running ? (p.active ? t('ambience.perception.interpreting') : t('ambience.perception.waitingSignal')) : t('ambience.analysis.noInput')}
        </span>
        <span class="encoder-id" title={t('ambience.perception.encoderTitle')}>
            {p.encoder_id ? t('ambience.perception.encoderId', { id: p.encoder_id }) : t('ambience.perception.encoderIdle')}
        </span>
    </p>

    <div class="insight-grid">
        <section class="al-group insight-card wide">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.perception.characterEstimates')}</h3>
                <span class="card-note">{t('ambience.perception.dspContext')}</span>
            </header>
            <div class="card-body">
                <p class="caption">
                    {t('ambience.perception.keyEstimated')}<b>{p.key_name ?? t('ambience.perception.unknown')}</b>
                    {#if (p.key_confidence ?? 0) > 0}{t('ambience.perception.keyConfidence', { value: pct(p.key_confidence) })}{/if}
                </p>
                <div class="bars" aria-label={t('ambience.perception.characteristicsLabel')}>
                    {#each CHARACTERISTICS as c (c.key)}
                        {@const v = p[c.key] ?? 0}
                        <div class="bar-row">
                            <span class="bar-label">{t(c.labelKey)}</span>
                            <span class="track" role="meter" aria-label={t('ambience.perception.estimateAria', { label: t(c.labelKey) })} aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(v * 100)}>
                                <span class="fill" style="transform: scaleX({v})"></span>
                            </span>
                            <span class="bar-value">{pct(v)}</span>
                        </div>
                    {/each}
                </div>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.perception.atmosphere')}</h3>
                <span class="card-note">{t('ambience.perception.secondOrder')}</span>
            </header>
            <div class="card-body">
                <div class="atmosphere">
                    {#each ATMOSPHERE as a (a.key)}
                        <span class="chip"><span class="chip-label">{t(a.labelKey)}</span><b>{pct(p[a.key])}</b></span>
                    {/each}
                </div>
                <p class="caption">{t('ambience.perception.atmosphereCaption')}</p>
            </div>
        </section>

        <section class="al-group insight-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.perception.confidence')}</h3>
            </header>
            <div class="card-body">
                <dl class="stats">
                    <div class="stat"><dt>{t('ambience.perception.confOverall')}</dt><dd>{pct(p.confidence)}</dd></div>
                    <div class="stat"><dt>{t('ambience.perception.confTemporal')}</dt><dd>{pct(p.temporal_confidence)}</dd></div>
                    <div class="stat"><dt>{t('ambience.perception.confAtmosphere')}</dt><dd>{pct(p.atmosphere_confidence)}</dd></div>
                </dl>
                <p class="caption">{t('ambience.perception.confidenceCaption')}</p>
            </div>
        </section>

        <section class="al-group insight-card timeline-card">
            <header class="al-group-head">
                <h3 class="al-group-title">{t('ambience.perception.timeline')}</h3>
            </header>
            <div class="card-body">
                <div class="history-head">
                    <label class="sr-only" for="perception-metric">{t('ambience.perception.timelineLabel')}</label>
                    <select id="perception-metric" class="al-select" bind:value={metricKey}>
                        {#each HISTORY_KEYS as c (c.key)}<option value={c.key}>{t(c.labelKey)}</option>{/each}
                    </select>
                    <span class="history-now">{trace.latest === null ? '—' : pct(trace.latest)}</span>
                </div>
                <svg class="trace" viewBox="0 0 280 64" preserveAspectRatio="none" role="img" aria-label={t('ambience.perception.historyOf', { label: metricLabel })}>
                    <polyline points={trace.line} fill="none" stroke="var(--color-accent)" stroke-width="1.5" vector-effect="non-scaling-stroke" />
                </svg>
            </div>
        </section>
    </div>

    <p class="hint">{t('ambience.perception.hint')}</p>
</div>

<style>
.panel {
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
.card-note {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--font-size-2xs);
    font-weight: var(--font-weight-regular, 400);
    letter-spacing: 0;
    text-transform: none;
    color: var(--color-text-dim);
    white-space: nowrap;
}
.wide { grid-column: 1 / -1; }
@media (max-width: 1180px) {
    .insight-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .timeline-card { grid-column: 1 / -1; }
}
@media (max-width: 760px) {
    .insight-grid { grid-template-columns: minmax(0, 1fr); }
    .wide, .timeline-card { grid-column: 1 / -1; }
}

.encoder-line { display: flex; align-items: center; gap: var(--space-2); font-size: var(--font-size-xs); color: var(--color-text-secondary); line-height: 1.4; }
.encoder-line > span:nth-child(2) { flex: 1; min-width: 0; }
.encoder-id { font-size: var(--font-size-2xs); color: var(--color-text-dim); white-space: nowrap; }
.dot { width: 7px; height: 7px; flex: none; border-radius: var(--radius-full); background: var(--color-text-dim); }
.dot.ok { background: var(--color-success); box-shadow: var(--glow-success); }

.bars {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 3px var(--space-4);
    margin-top: var(--space-1);
}
.bar-row { display: grid; grid-template-columns: 104px minmax(0, 1fr) 34px; align-items: center; gap: var(--space-2); }
.bar-label { font-size: var(--font-size-xs); color: var(--color-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bar-value { font-size: var(--font-size-2xs); color: var(--color-text-secondary); text-align: right; font-variant-numeric: tabular-nums; }
.track { height: 6px; border-radius: var(--radius-full); background: var(--color-surface-0); border: 1px solid var(--color-border); overflow: hidden; }
.fill { display: block; height: 100%; width: 100%; border-radius: var(--radius-full); background: linear-gradient(to right, var(--color-accent), var(--color-success)); transform: scaleX(0); transform-origin: left; transition: transform 160ms linear; }

.atmosphere { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-1); }
.chip { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); height: 22px; padding: 0 var(--space-2); border: 1px solid var(--color-border); border-radius: var(--radius-full); background: var(--color-surface-0); font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.chip b { color: var(--color-text); font-variant-numeric: tabular-nums; }

.stats { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: var(--space-1); }
.stat { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.stat dt { font-size: var(--font-size-2xs); color: var(--color-text-secondary); text-transform: uppercase; letter-spacing: 0.04em; }
.stat dd { font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); font-variant-numeric: tabular-nums; }
.caption { font-size: var(--font-size-2xs); color: var(--color-text-secondary); line-height: 1.5; }

.history-head { display: flex; align-items: center; gap: var(--space-2); }
.history-head .al-select { flex: 1; min-width: 0; height: 28px; font-size: var(--font-size-xs); }
.history-now { font-size: var(--font-size-xs); font-weight: var(--font-weight-semibold); font-variant-numeric: tabular-nums; white-space: nowrap; }
.trace { width: 100%; height: 52px; display: block; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-0); }
.hint { max-width: 90ch; font-size: var(--font-size-2xs); color: var(--color-text-dim); line-height: var(--line-height-loose); margin-top: var(--space-1); }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.al-select:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>
