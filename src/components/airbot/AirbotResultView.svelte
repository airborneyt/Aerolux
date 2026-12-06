<!-- src/components/airbot/AirbotResultView.svelte -->
<script>
import { airbotView, airbot } from '../../stores/airbot/airbot.svelte.js';
import { fixPreviewModel, completionModel, adviseView, alternativesModel } from '../../lib/aerolux/airbot/airbotViewModel.js';
import AirbotLoopPreview from './AirbotLoopPreview.svelte';

const v = $derived(airbotView.value);
const fix = $derived(fixPreviewModel(v.fix));
const run = $derived(completionModel(v.autonomous));
const adv = $derived(adviseView(v.advise));
const alts = $derived(alternativesModel(v.autonomous));
const previewFrames = $derived(v.autonomousPreview?.ok ? v.autonomousPreview.frames.map(f => f.pixels) : []);
</script>

{#if v.mode === 'fix'}
    {#if v.fix}
        <div class="rv">
            <h4 class="rv-title">{fix.headline}</h4>
            {#if fix.modelSummary}<p class="rv-note">{fix.modelSummary}</p>{/if}
            <ul class="rv-list">{#each fix.repairs as r}<li>{r}</li>{/each}</ul>
            <pre class="rv-well rv-diff">{fix.diffLines.join('\n')}</pre>
            <p class="rv-note">{fix.validationLine}</p>
            {#each fix.errors as e}<p class="rv-error">{e}</p>{/each}
            {#if !fix.canApply}
                <p class="rv-note">Fix could not resolve every error, so Apply is disabled. Correct the remaining error in the graph, then run Fix again.</p>
            {/if}
            <div class="rv-actions">
                <button class="rv-primary" disabled={!fix.canApply} title={fix.applyReason ?? ''} onclick={() => airbot().applyCurrentFix()}>Apply fix</button>
                <button class="rv-ghost" onclick={() => airbot().dismissFix()}>Dismiss</button>
            </div>
        </div>
    {:else}
        <p class="rv-note">Use Fix to check the graph for problems and propose repairs.</p>
    {/if}
{:else if v.mode === 'autonomous'}
    {#if run}
        <div class="rv rv-run">
            {#if previewFrames.length}
                <div class="rv-preview"><AirbotLoopPreview frames={previewFrames} size={132} /></div>
            {/if}
            <div class="rv-main">
                <h4 class="rv-title">{run.headline}</h4>
                <ul class="rv-list">{#each run.lines as l}<li>{l}</li>{/each}</ul>
                {#each run.blocking as b}<p class="rv-error">{b}</p>{/each}
                {#if alts.length}
                    <p class="rv-note">Explored alternatives</p>
                    <ul class="rv-alts">
                        {#each alts as a (a.forkIndex + ':' + a.branchIndex)}
                            <li>
                                <span>{a.label}{a.isWinner ? ' · best' : ''} · {a.scoreText}</span>
                                <button class="rv-ghost" disabled={!a.canLoad} title={a.loadReason ?? ''} onclick={() => airbot().loadAlternative(a.forkIndex, a.branchIndex)}>Load</button>
                            </li>
                        {/each}
                    </ul>
                {/if}
                <div class="rv-actions">
                    <button class="rv-primary" disabled={!run.canLoad} title={run.loadReason ?? ''} onclick={() => airbot().loadRun()}>{run.loadLabel}</button>
                    <button class="rv-ghost" onclick={() => airbot().dismissRun()}>{run.dismissLabel}</button>
                </div>
            </div>
        </div>
    {:else}
        <p class="rv-note">Give Autonomous a goal. It will work on a copy and present the result(s) when it's done.</p>
    {/if}
{:else}
    {#if adv}
        <div class="rv">
            <p class="rv-answer">{adv.answer ?? 'The model returned no answer.'}</p>
            {#if adv.findings.length}
                <p class="rv-note">Validator findings</p>
                {#each adv.findings as f}<p class="rv-note">{f}</p>{/each}
            {/if}
        </div>
    {:else}
        <p class="rv-note">Ask a question about the graph.</p>
    {/if}
{/if}

<style>
.rv { display: flex; flex-direction: column; gap: 8px; max-width: 74ch; font-size: 13px; }
.rv-run { flex-direction: row; gap: 14px; align-items: flex-start; max-width: none; }
.rv-main { display: flex; flex-direction: column; gap: 8px; min-width: 0; flex: 1; max-width: 74ch; }
.rv-preview { flex: none; }
.rv-title { margin: 0; font-size: 14px; font-weight: 600; letter-spacing: -0.01em; }
.rv-note { margin: 0; font-size: 11px; line-height: 1.55; color: var(--color-text-secondary); }
.rv-answer { margin: 0; white-space: pre-wrap; line-height: 1.65; color: var(--color-text); }
.rv-list { margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.55; color: var(--color-text-secondary); }
.rv-well {
    margin: 0;
    padding: 9px 11px;
    max-height: 180px;
    overflow: auto;
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    border: 1px solid var(--color-border);
    box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.15);
}
.rv-diff { font-family: 'Syne', monospace; font-size: 11px; line-height: 1.5; }
.rv-error { margin: 0; color: var(--color-danger); font-size: 11px; line-height: 1.5; }
.rv-actions { display: flex; gap: 8px; padding-top: 2px; }
.rv-primary, .rv-ghost {
    height: 32px;
    padding: 0 16px;
    border-radius: var(--radius-full);
    font: inherit;
    font-size: 12px;
    cursor: pointer;
    border: 1px solid var(--color-border-bright);
    background: var(--color-surface-2);
    color: var(--color-text-secondary);
    transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth), box-shadow var(--duration-fast) var(--ease-smooth);
}
.rv-primary { background: var(--color-accent-subtle); border-color: var(--color-accent-border); color: var(--color-accent-text); font-weight: 600; }
.rv-primary:hover:not(:disabled) { box-shadow: var(--glow-accent); }
.rv-primary:disabled { opacity: 0.4; cursor: not-allowed; }
.rv-ghost:hover { background: var(--color-surface-3); color: var(--color-text); }
.rv-alts { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; font-size: 11px; color: var(--color-text-secondary); }
.rv-alts li { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rv-alts .rv-ghost { height: 26px; padding: 0 12px; font-size: 11px; }
.rv-primary:focus-visible, .rv-ghost:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
</style>