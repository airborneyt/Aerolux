<!-- src/components/airbot/AirbotChatWindow.svelte -->
<script>
import { airbotView, airbot, airbotReady } from '../../stores/airbot/airbot.svelte.js';
import { buildThread } from '../../lib/aerolux/airbot/threadModel.js';
import { orbStatusFor } from '../../lib/aerolux/airbot/airbotOrbStatus.js';
import { minimiseAirbotWindow } from '../../stores/airbot/airbotWindow.svelte.js';
import { overrideWarning } from '../../lib/aerolux/airbot/airbotViewModel.js';
import AirbotOrb from './AirbotOrb.svelte';
import AirbotServerControls from './AirbotServerControls.svelte';
import AirbotCandidateRow from './AirbotCandidateRow.svelte';
import AirbotResultView from './AirbotResultView.svelte';
import AirbotChangeSummary from './AirbotChangeSummary.svelte';

// gated modes can be overridden here too
function pickMode(o) {
    if (o.enabled) return airbot().setMode(o.effort);
    if (!o.canOverride) return;
    if (!window.confirm(overrideWarning(o.effort))) return;
    airbot().setOverride(o.effort, true);
    airbot().setMode(o.effort);
}

const v = $derived(airbotView.value);
const ready = $derived(airbotReady());
let goal = $state('');
let sent = $state(null);
let scroller = $state(null);
let replayPaused = $state(false);
let showChanges = $state(false);

const thread = $derived(v ? buildThread(v, { goal: sent }) : []);
const orb = $derived(v ? orbStatusFor(v, { ready }) : 'offline');
const stateTone = $derived(v?.running ? 'busy' : ready ? 'ok' : 'offline');

$effect(() => {
    void thread.length;
    if (scroller) scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' });
});

function send() {
    const text = goal.trim();
    if (!text || v?.running || !ready) return;
    sent = text;
    goal = '';
    airbot().start(text, {});
}

function onKey(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        send();
    }
}
</script>

{#if v}
<div class="cw">
    <header class="cw-head">
        <div class="cw-top">
            <AirbotOrb status={orb} size={32} waiting={v.signal?.waiting ?? false} impulses={v.signal?.impulseCount ?? 0} />
            <div class="cw-title">
                <strong>Airbot</strong>
                <span class="cw-state"><span class="cw-state-dot tone-{stateTone}" aria-hidden="true"></span>{v.running ? 'Working…' : ready ? 'Ready' : 'Model offline'}</span>
            </div>
            <button class="al-icon-btn cw-icon" onclick={minimiseAirbotWindow} aria-label="Minimise to the orb" title="Minimise to the orb">–</button>
        </div>

        <div class="cw-modes" role="radiogroup" aria-label="Mode">
            {#each v.effortOptions as o (o.effort)}
                <button class="cw-mode {v.mode === o.effort ? 'on' : ''}" role="radio" aria-checked={v.mode === o.effort}
                    disabled={!o.enabled && !o.canOverride} title={o.enabled ? o.label : o.reason}
                    onclick={() => pickMode(o)}>{o.label}</button>
            {/each}
        </div>

        <AirbotServerControls compact />
    </header>

    <div class="cw-scroll" bind:this={scroller}>
        <div class="cw-thread">
            {#each thread as item, i (i)}
                {#if item.kind === 'goal'}
                    <div class="cw-msg me"><p>{item.text}</p></div>
                {:else if item.kind === 'thinking'}
                    <details class="cw-think" open={item.live}>
                        <summary>{item.live ? 'Thinking…' : 'Thought process'}</summary>
                        <pre>{item.text}</pre>
                    </details>
                {:else if item.kind === 'step'}
                    <div class="cw-step tone-{item.tone}">
                        <span class="cw-dot" aria-hidden="true">●</span>
                        <span class="cw-step-label">{item.label}</span>
                        {#if item.detail}<em>{item.detail}</em>{/if}
                        {#if item.text}<pre>{item.text}</pre>{/if}
                    </div>
                {:else if item.kind === 'candidates'}
                    <section class="cw-card">
                        <header class="cw-card-head">
                            <strong>{item.count} {item.count === 1 ? 'candidate' : 'candidates'}</strong>
                            <span class="cw-card-tools">
                                <button class="cw-link" onclick={() => (showChanges = !showChanges)}>{showChanges ? 'Hide changes' : 'Show changes'}</button>
                                <button class="cw-link" onclick={() => (replayPaused = !replayPaused)}>{replayPaused ? 'Play previews' : 'Pause previews'}</button>
                            </span>
                        </header>
                        <AirbotCandidateRow paused={replayPaused} />
                        {#if showChanges}
                            <div class="cw-changes"><AirbotChangeSummary summaries={v.summaries} /></div>
                        {/if}
                    </section>
                {:else if item.kind === 'result'}
                    <section class="cw-card cw-result"><AirbotResultView /></section>
                {/if}
            {/each}
            {#if !thread.length}
                <div class="cw-empty">
                    <h3>Start a conversation</h3>
                    <p>Describe what you want Airbot to do, and its work will appear here.</p>
                </div>
            {/if}
        </div>
    </div>

    <form class="cw-composer" onsubmit={e => { e.preventDefault(); send(); }}>
        <textarea rows="2" bind:value={goal} onkeydown={onKey}
            placeholder={v.running ? 'Airbot is working…' : ready ? 'Describe what you want' : 'Connect the model to start'}
            disabled={v.running || !ready}></textarea>
        <button class="cw-send" disabled={!goal.trim() || v.running || !ready} aria-label="Send">↑</button>
    </form>
</div>
{/if}

<style>
.cw { position: absolute; inset: 0; display: flex; flex-direction: column; background: var(--color-bg-solid); color: var(--color-text); font-size: 13px; overflow-wrap: anywhere; }
.cw-head { flex: none; display: flex; flex-direction: column; gap: 9px; padding: 12px 16px; border-bottom: 1px solid var(--color-border); background: var(--color-glass-header); min-width: 0; }
.cw-top { display: flex; align-items: center; gap: 10px; min-width: 0; }
.cw-title { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
.cw-title strong, .cw-title span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cw-title strong { font-size: 14px; font-weight: 600; letter-spacing: -0.01em; }
.cw-state { display: flex; align-items: center; gap: 5px; font-size: 11px; line-height: 1.2; color: var(--color-text-secondary); }
.cw-state-dot { width: 5px; height: 5px; flex: none; border-radius: 50%; background: var(--color-text-dim); }
.cw-state-dot.tone-ok { background: var(--color-success); }
.cw-state-dot.tone-busy { background: var(--color-accent); }
.cw-state-dot.tone-offline { background: var(--color-text-dim); }

.cw-modes {
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
    border: 1px solid var(--color-border);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.18);
    min-width: 0;
}
.cw-mode {
    flex: 1;
    min-width: 0;
    height: 24px;
    padding: 0 12px;
    border: 1px solid transparent;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.cw-mode:hover:not(:disabled):not(.on) { background: var(--color-surface-1); color: var(--color-text); }
.cw-mode.on { background: var(--color-surface-2); border-color: var(--color-border-bright); color: var(--color-text); font-weight: 600; box-shadow: var(--shadow-btn); }
.cw-mode:disabled { opacity: 0.35; cursor: default; }
.cw-icon { font-size: 13px; line-height: 1; }

.cw-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; }
.cw-thread { box-sizing: border-box; width: 100%; max-width: 760px; margin: 0 auto; padding: 18px 16px 12px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.cw-msg.me { align-self: flex-end; max-width: 85%; min-width: 0; }
.cw-msg.me p { margin: 0; padding: 9px 13px; border-radius: 15px 15px 4px 15px; background: var(--color-accent-subtle); border: 1px solid var(--color-accent-border); color: var(--color-accent-text); white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5; }
.cw-think { border-radius: var(--radius-md); border: 1px solid var(--color-border); background: var(--color-surface-0); padding: 8px 12px; font-size: 11px; color: var(--color-text-secondary); min-width: 0; }
.cw-think summary { cursor: pointer; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--color-text-secondary); }
.cw-think pre { margin: 6px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 11px/1.5 'Syne', monospace; color: var(--color-text-secondary); max-height: 240px; overflow: auto; }
.cw-step { display: flex; flex-wrap: wrap; gap: 4px 6px; align-items: baseline; font-size: 12px; color: var(--color-text-secondary); min-width: 0; }
.cw-step-label { min-width: 0; color: var(--color-text); }
.cw-step em { font-style: normal; font-size: 11px; color: var(--color-text-secondary); }
.cw-step pre { flex-basis: 100%; margin: 2px 0 0; padding: 7px 9px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--color-text-secondary); font: 11px/1.5 'Syne', monospace; border-radius: var(--radius-sm); border: 1px solid var(--color-border); background: var(--color-surface-0); }
.cw-step .cw-dot { font-size: 6px; color: var(--color-text-dim); }
.cw-step.tone-ok .cw-dot { color: var(--color-success); }
.cw-step.tone-warn .cw-dot { color: var(--color-warning); }
.cw-step.tone-error .cw-dot { color: var(--color-danger); }
.cw-card { min-width: 0; box-sizing: border-box; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface-1); padding: 12px; box-shadow: var(--shadow-card); overflow: hidden; }
.cw-card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; margin-bottom: 10px; min-width: 0; }
.cw-card-head strong { font-size: 12px; font-weight: 600; }
.cw-card-tools { display: flex; flex-wrap: wrap; gap: 6px 12px; }
.cw-link { background: none; border: 0; padding: 0; color: var(--color-text-secondary); font: inherit; font-size: 11px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.cw-link:hover { color: var(--color-text); }
.cw-changes { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--color-border); min-width: 0; }
.cw-result :global(.rv-run) { flex-direction: column; gap: 10px; }
.cw-result :global(.rv-main) { min-width: 0; width: 100%; max-width: none; }
.cw-result :global(.rv-actions) { flex-wrap: wrap; }
.cw-result :global(.rv-well) { max-width: 100%; box-sizing: border-box; }
.cw-result :global(.rv-diff) { white-space: pre; overflow-x: auto; }
.cw-result :global(.rv-alts li) { flex-wrap: wrap; }
.cw-empty { margin: 44px auto; max-width: 36ch; text-align: center; }
.cw-empty h3 { margin: 0 0 5px; font-size: 14px; font-weight: 600; color: var(--color-text); }
.cw-empty p { margin: 0; font-size: 11px; line-height: 1.55; color: var(--color-text-secondary); }
.cw-composer { flex: none; box-sizing: border-box; display: flex; gap: 10px; align-items: flex-end; width: calc(100% - 24px); max-width: 736px; margin: 0 auto 12px; padding: 8px 10px; border: 1px solid var(--color-border-bright); border-radius: var(--radius-xl); background: var(--color-surface-1); box-shadow: var(--shadow-card); transition: border-color var(--duration-fast) var(--ease-smooth), box-shadow var(--duration-fast) var(--ease-smooth); }
.cw-composer:focus-within { border-color: var(--color-accent-border); box-shadow: var(--shadow-card), 0 0 0 3px var(--color-accent-glow); }
.cw-composer textarea { flex: 1; min-width: 0; max-height: 140px; resize: none; border: 0; background: transparent; color: var(--color-text); font: inherit; font-size: 13px; line-height: 1.5; outline: none; }
.cw-composer textarea::placeholder { color: var(--color-text-secondary); }
.cw-send { flex: none; width: 32px; height: 32px; border-radius: 50%; border: 1px solid var(--color-accent-border); background: var(--color-accent); color: var(--color-text-inverse); font-size: 15px; cursor: pointer; transition: box-shadow var(--duration-fast) var(--ease-smooth), transform var(--duration-fast) var(--ease-smooth); }
.cw-send:hover:not(:disabled) { box-shadow: var(--glow-accent); }
.cw-send:active:not(:disabled) { transform: scale(0.94); }
.cw-send:disabled { opacity: 0.35; cursor: default; }
.cw-icon:focus-visible, .cw-mode:focus-visible, .cw-link:focus-visible, .cw-send:focus-visible, .cw-composer textarea:focus-visible, .cw-think summary:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}
</style>
