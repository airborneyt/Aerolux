<script>
import { airbotView, airbot } from '../../stores/airbot/airbot.svelte.js';
import { splitRatioFor, clampSplit, activityCollapsedFor, hasResultFor } from '../../lib/aerolux/airbot/layoutPlan.js';
import AirbotCandidateRow from './AirbotCandidateRow.svelte';
import AirbotResultView from './AirbotResultView.svelte';
import AirbotChangeSummary from './AirbotChangeSummary.svelte';
import { t, formatTime } from '../../stores/locale.svelte.js';

const v = $derived(airbotView.value);
let root = $state(null);
let logEl = $state(null);
let userRatio = $state(null);
let reopened = $state(false);
let tab = $state('activity');
let replayPaused = $state(false);

const ratio = $derived(clampSplit(userRatio ?? splitRatioFor(v)));
const collapsed = $derived(activityCollapsedFor(v, reopened));
const hasResult = $derived(hasResultFor(v));
const hasSummary = $derived((v?.summaries?.length ?? 0) > 0);
const hasActivity = $derived(!!v && (v.running || (v.activity?.length ?? 0) > 0 || !!v.liveThinking));
const hasWork = $derived(hasActivity || hasResult);
const leftStyle = $derived(collapsed ? 'flex: 1 1 0' : `flex: 0 0 ${ratio * 100}%`);

const EMPTY_KEYS = {
    advise: { title: 'airbot.split.empty.adviseTitle', hint: 'airbot.split.empty.adviseHint' },
    ideate: { title: 'airbot.split.empty.ideateTitle', hint: 'airbot.split.empty.ideateHint' },
    fix: { title: 'airbot.split.empty.fixTitle', hint: 'airbot.split.empty.fixHint' },
    autonomous: { title: 'airbot.split.empty.autonomousTitle', hint: 'airbot.split.empty.autonomousHint' },
};
const empty = $derived(EMPTY_KEYS[v?.mode] ?? EMPTY_KEYS.advise);
const leftTitle = $derived(t(v?.mode === 'ideate' ? 'airbot.candidates' : v?.mode === 'fix' ? 'airbot.effort.fix' : v?.mode === 'autonomous' ? 'airbot.split.titleRun' : 'airbot.split.titleAnswer'));
const leftMeta = $derived(v?.mode === 'ideate' ? `${v.candidates?.length ?? 0}` : '');
const activeTab = $derived(tab === 'summary' && hasSummary ? 'summary' : 'activity');

$effect(() => { void v?.running; userRatio = null; });
$effect(() => { if (v?.running) reopened = false; });
$effect(() => { void v?.activity?.length; void v?.liveThinking; if (logEl) logEl.scrollTop = logEl.scrollHeight; });

function startSplit(e) {
    if (!root) return;
    e.preventDefault();
    const rect = root.getBoundingClientRect();
    const move = ev => { userRatio = clampSplit((ev.clientX - rect.left) / rect.width); };
    const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
}
function nudgeSplit(e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.shiftKey ? 0.1 : 0.04;
    userRatio = clampSplit((userRatio ?? ratio) + (e.key === 'ArrowRight' ? step : -step));
}
</script>

{#if !hasWork}
    <div class="sv-empty">
        <h4>{t(empty.title)}</h4>
        <p>{t(empty.hint)}</p>
    </div>
{:else}
<div class="sv" bind:this={root}>
    <section class="sv-pane sv-left" style={leftStyle} aria-label={leftTitle}>
        <header class="sv-head">
            <span class="sv-title">{leftTitle}</span>
            {#if v.mode === 'ideate'}
                {#if v.candidates.length}<span class="sv-count">{leftMeta}</span>{/if}
                {#if v.candidates.length}
                    <button class="sv-action" onclick={() => (replayPaused = !replayPaused)}>{replayPaused ? t('airbot.chat.playPreviews') : t('airbot.chat.pausePreviews')}</button>
                {/if}
            {/if}
        </header>
        <div class="sv-body">
            {#if v.mode === 'ideate'}
                <AirbotCandidateRow paused={replayPaused} compact />
            {:else}
                <AirbotResultView />
            {/if}
        </div>
    </section>

    {#if collapsed}
        <aside class="sv-strip">
            <button class="sv-reopen" onclick={() => (reopened = true)} aria-label={t('airbot.split.showActivityLog')}>{t('airbot.split.activity')} ▶</button>
        </aside>
    {:else}
        <div class="sv-split" role="separator" aria-orientation="vertical" aria-label={t('airbot.split.resizeAria')}
            aria-valuenow={Math.round(ratio * 100)} aria-valuemin={25} aria-valuemax={75} tabindex="0"
            onpointerdown={startSplit} onkeydown={nudgeSplit}></div>

        <aside class="sv-right" aria-label={t('airbot.split.activitySummaryAria')}>
            <div class="sv-head sv-head-tabs">
                <div class="sv-tabs" role="tablist" aria-label={t('airbot.split.runDetailsAria')}>
                    <button class="sv-tab {activeTab === 'activity' ? 'on' : ''}" role="tab" aria-selected={activeTab === 'activity'} onclick={() => (tab = 'activity')}>
                        {t('airbot.split.activity')} <span class="sv-count">{v.activity.length}</span>
                    </button>
                    <button class="sv-tab {activeTab === 'summary' ? 'on' : ''}" role="tab" aria-selected={activeTab === 'summary'}
                        disabled={!hasSummary} title={hasSummary ? t('airbot.split.summaryTitleHas') : t('airbot.split.summaryTitleNone')} onclick={() => (tab = 'summary')}>{t('airbot.split.summary')}</button>
                </div>
                {#if !v.running && hasResult}
                    <button class="sv-collapse" onclick={() => (reopened = false)} aria-label={t('airbot.split.hideActivityLog')} title={t('airbot.split.hideActivity')}>›</button>
                {/if}
            </div>

            {#if activeTab === 'activity'}
                <div class="sv-log" bind:this={logEl}>
                    {#if v.liveThinking}
                        <div class="sv-think">
                            <span class="sv-think-label">{v.running ? t('airbot.split.thinkingEllipsis') : t('airbot.split.thinking')}</span>
                            <pre>{v.liveThinking}</pre>
                        </div>
                    {/if}
                    {#if v.activity.length}
                        <ol>
                            {#each v.activity as a (a.id)}
                                <li>
                                    <span class="sv-dot tone-{a.tone}" aria-hidden="true">●</span>
                                    <span class="sv-time">{a.timestamp ? formatTime(a.timestamp) : a.time}</span>
                                    <span>{a.labelKey ? t(a.labelKey, a.labelParams) : a.label}</span>
                                    {#if a.detail}<em>{a.detail}</em>{/if}
                                    {#if a.text}<pre class="sv-text">{a.text}</pre>{/if}
                                </li>
                            {/each}
                        </ol>
                    {:else if !v.liveThinking}
                        <p class="sv-empty-line">{t('airbot.split.noActivityYet')}</p>
                    {/if}
                </div>
            {:else}
                <div class="sv-summary"><AirbotChangeSummary summaries={v.summaries} /></div>
            {/if}
        </aside>
    {/if}
</div>
{/if}

<style>
.sv-empty {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 20px;
    text-align: center;
}
.sv-empty h4 { margin: 0; font-size: 13px; font-weight: 600; color: var(--color-text); letter-spacing: -0.005em; }
.sv-empty p { margin: 0; max-width: 46ch; font-size: 11px; line-height: 1.55; color: var(--color-text-secondary); }

.sv { display: flex; height: 100%; min-height: 0; min-width: 0; }
.sv-pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.sv-left { padding-right: 2px; }
.sv-body { flex: 1; min-height: 0; overflow: auto; }

.sv-head {
    flex: none;
    display: flex;
    align-items: center;
    gap: 7px;
    min-height: 30px;
    padding: 0 2px 6px;
    margin-bottom: 6px;
    border-bottom: 1px solid var(--color-border);
}
.sv-title {
    font-size: 10px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--color-text-secondary);
}
.sv-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 16px;
    height: 16px;
    padding: 0 5px;
    border-radius: var(--radius-full);
    background: var(--color-surface-2);
    color: var(--color-text-secondary);
    font-size: 10px;
    font-variant-numeric: tabular-nums;
}
.sv-action {
    margin-left: auto;
    background: none;
    border: 0;
    padding: 0;
    font: inherit;
    font-size: 10px;
    color: var(--color-text-secondary);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
}
.sv-action:hover { color: var(--color-text); }

.sv-split { flex: 0 0 9px; position: relative; cursor: col-resize; touch-action: none; }
.sv-split::after {
    content: '';
    position: absolute;
    top: 0; bottom: 0; left: 4px;
    width: 1px;
    background: var(--color-border-bright);
    transition: background var(--duration-fast) var(--ease-smooth), box-shadow var(--duration-fast) var(--ease-smooth);
}
.sv-split:hover::after, .sv-split:focus-visible::after { background: var(--color-accent); box-shadow: 0 0 0 1px var(--color-accent-glow); }
.sv-split:focus-visible { outline: none; }

.sv-right { flex: 1 1 0; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.sv-head-tabs { gap: 6px; }
.sv-tabs {
    display: flex;
    gap: 2px;
    padding: 2px;
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
    border: 1px solid var(--color-border);
}
.sv-tab {
    height: 22px;
    padding: 0 9px;
    border: 1px solid transparent;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
    transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.sv-tab:hover:not(:disabled):not(.on) { background: var(--color-surface-1); color: var(--color-text); }
.sv-tab.on { background: var(--color-surface-2); border-color: var(--color-border-bright); color: var(--color-text); box-shadow: var(--shadow-btn); }
.sv-tab:disabled { opacity: 0.35; cursor: default; }
.sv-collapse {
    margin-left: auto;
    width: 24px; height: 24px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: var(--radius-full);
    border: 1px solid transparent;
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 15px;
    line-height: 1;
    cursor: pointer;
}
.sv-collapse:hover { background: var(--color-surface-2); border-color: var(--color-border); color: var(--color-text); }

.sv-strip { flex: 0 0 30px; display: flex; align-items: stretch; justify-content: center; }
.sv-reopen {
    writing-mode: vertical-rl;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    width: 100%;
    padding: 8px 0;
    border: 0;
    border-left: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    cursor: pointer;
}
.sv-reopen:hover { background: var(--color-surface-1); color: var(--color-text); }

.sv-log, .sv-summary { flex: 1; min-height: 0; overflow: auto; padding-right: 2px; }
.sv-log { font-size: 11px; color: var(--color-text-secondary); }
.sv-log ol { list-style: none; padding: 0; margin: 0; }
.sv-log li {
    display: grid;
    grid-template-columns: 7px auto minmax(0, 1fr);
    gap: 2px 7px;
    align-items: baseline;
    padding: 6px 0;
    border-top: 1px solid var(--color-border);
}
.sv-log li:first-child { border-top: 0; padding-top: 0; }
.sv-log em { grid-column: 3; color: var(--color-text-secondary); font-style: normal; }
.sv-time { font-family: 'Syne', monospace; font-size: 10px; color: var(--color-text-secondary); font-variant-numeric: tabular-nums; }
.sv-dot { font-size: 6px; color: var(--color-text-dim); }
.sv-dot.tone-ok { color: var(--color-success); }
.sv-dot.tone-warn { color: var(--color-warning); }
.sv-dot.tone-error { color: var(--color-danger); }
.sv-text {
    grid-column: 1 / -1;
    width: 100%;
    margin: 4px 0 0;
    padding: 7px 9px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: var(--color-surface-0);
    color: var(--color-text-secondary);
    font: 11px/1.5 'Syne', monospace;
}
.sv-empty-line { margin: 8px 0; font-size: 11px; line-height: 1.5; color: var(--color-text-secondary); }
.sv-think {
    margin-bottom: 8px;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    border: 1px dashed var(--color-border-bright);
    background: var(--color-surface-0);
}
.sv-think-label {
    display: block;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-text-secondary);
    margin-bottom: 4px;
}
.sv-think pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 11px/1.5 'Syne', monospace; color: var(--color-text-secondary); max-height: 160px; overflow: auto; }

.sv-tab:focus-visible, .sv-action:focus-visible, .sv-collapse:focus-visible, .sv-reopen:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 1px;
}
</style>
