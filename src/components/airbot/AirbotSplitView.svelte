<script>
import { airbotView, airbot } from '../../stores/airbot.svelte.js';
import { splitRatioFor, clampSplit, activityCollapsedFor, hasResultFor } from '../../lib/aerolux/airbot/layoutPlan.js';
import AirbotCandidateRow from './AirbotCandidateRow.svelte';
import AirbotResultView from './AirbotResultView.svelte';
import AirbotChangeSummary from './AirbotChangeSummary.svelte';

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
const hasSummary = $derived((v.summaries?.length ?? 0) > 0);

// A run starting or finishing returns the splitter to its default and reopens the activity log.
$effect(() => { void v.running; userRatio = null; });
$effect(() => { if (v.running) reopened = false; });
$effect(() => { void v.activity?.length; void v.liveThinking; if (logEl) logEl.scrollTop = logEl.scrollHeight; });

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
</script>

<div class="sv" bind:this={root}>
    <div class="sv-left" style="flex: {collapsed ? 1 : ratio} 1 0">
        {#if v.mode === 'ideate'}
            {#if v.candidates.length}
                <div class="sv-bar"><button class="sv-link" onclick={() => (replayPaused = !replayPaused)}>{replayPaused ? 'Play previews' : 'Pause previews'}</button></div>
            {/if}
            <AirbotCandidateRow paused={replayPaused} />
        {:else}
            <AirbotResultView />
        {/if}
    </div>

    {#if !collapsed}
        <div class="sv-split" role="separator" aria-orientation="vertical" onpointerdown={startSplit}></div>
    {/if}

    <aside class="sv-right" class:sv-strip={collapsed}>
        {#if collapsed}
            <button class="sv-reopen" onclick={() => (reopened = true)} aria-label="Show the activity log">Activity ▸</button>
        {:else}
            <div class="sv-tabs" role="tablist">
                <button class="sv-tab {tab === 'activity' ? 'on' : ''}" role="tab" onclick={() => (tab = 'activity')}>
                    Activity <span class="sv-count">{v.activity.length}</span>
                </button>
                <button class="sv-tab {tab === 'summary' ? 'on' : ''}" role="tab" disabled={!hasSummary} onclick={() => (tab = 'summary')}>Summary</button>
                {#if !v.running && hasResult}
                    <button class="sv-collapse" onclick={() => (reopened = false)} aria-label="Collapse the activity log">▾</button>
                {/if}
            </div>

            {#if tab === 'activity' || !hasSummary}
                <div class="sv-log" bind:this={logEl}>
                    {#if v.liveThinking}
                        <div class="sv-think">
                            <span class="sv-think-label">Thinking{v.running ? '…' : ''}</span>
                            <pre>{v.liveThinking}</pre>
                        </div>
                    {/if}
                    <ol>
                        {#each v.activity as a (a.id)}
                            <li>
                                <span class="sv-dot tone-{a.tone}" aria-hidden="true">●</span>
                                <span class="sv-time">{a.time}</span>
                                <span>{a.label}</span>
                                {#if a.detail}<em>{a.detail}</em>{/if}
                                {#if a.text}<pre class="sv-text">{a.text}</pre>{/if}
                            </li>
                        {/each}
                    </ol>
                </div>
            {:else}
                <div class="sv-summary"><AirbotChangeSummary summaries={v.summaries} /></div>
            {/if}
        {/if}
    </aside>
</div>

<style>
.sv { display: flex; height: 100%; min-height: 0; min-width: 0; }
.sv-left { min-width: 0; min-height: 0; overflow: auto; padding-right: 4px; }
.sv-bar { margin-bottom: 4px; }
.sv-link { background: none; border: 0; padding: 0; color: var(--color-text-dim); font: inherit; font-size: 11px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.sv-split { flex: 0 0 6px; margin: 0 4px; cursor: col-resize; position: relative; }
.sv-split::after { content: ''; position: absolute; top: 0; bottom: 0; left: 2px; width: 2px; border-radius: 2px; background: var(--color-border-bright); }
.sv-split:hover::after { background: var(--color-accent-border); }
.sv-right { flex: 0 0 42%; min-width: 180px; min-height: 0; display: flex; flex-direction: column; border-left: 1px solid var(--color-border); padding-left: 10px; }
.sv-right.sv-strip { flex: 0 0 34px; min-width: 34px; padding: 0; border-left: 0; align-items: center; }
.sv-reopen { writing-mode: vertical-rl; height: 100%; background: none; border: 0; color: var(--color-text-dim); font: inherit; font-size: 11px; cursor: pointer; }
.sv-reopen:hover { color: var(--color-text); }
.sv-tabs { display: flex; align-items: center; gap: 4px; margin-bottom: 6px; }
.sv-tab { height: 24px; padding: 0 10px; border-radius: var(--radius-full); border: 1px solid var(--color-border); background: var(--color-surface-1); color: var(--color-text-secondary); font: inherit; font-size: 11px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.sv-tab.on { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); }
.sv-tab:disabled { opacity: 0.4; cursor: default; }
.sv-count { font-family: 'Syne', monospace; color: var(--color-text-dim); }
.sv-collapse { margin-left: auto; width: 24px; height: 24px; border-radius: 50%; border: 1px solid var(--color-border); background: transparent; color: var(--color-text-dim); cursor: pointer; }
.sv-log, .sv-summary { flex: 1; min-height: 0; overflow: auto; font-size: 11px; color: var(--color-text-dim); }
.sv-log ol { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 4px; }
.sv-log li { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
.sv-log em { color: var(--color-text-secondary); font-style: normal; }
.sv-time { font-family: 'Syne', monospace; color: var(--color-text-dim); }
.sv-dot { color: var(--color-text-dim); }
.sv-dot.tone-ok { color: var(--color-success); }
.sv-dot.tone-warn { color: var(--color-warning); }
.sv-dot.tone-error { color: var(--color-danger); }
.sv-text { width: 100%; margin: 0; white-space: pre-wrap; color: var(--color-text-secondary); }
.sv-think { margin-bottom: 8px; padding: 8px 10px; border-radius: var(--radius-md); border: 1px dashed var(--color-border-bright); background: var(--color-surface-0); }
.sv-think-label { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-text-dim); margin-bottom: 4px; }
.sv-think pre { margin: 0; white-space: pre-wrap; font: 11px/1.5 'Syne', monospace; color: var(--color-text-secondary); max-height: 160px; overflow: auto; }
</style>