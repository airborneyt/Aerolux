<!-- src/components/airbot/AirbotWindow.svelte -->
<script>
import AirbotChatWindow from './AirbotChatWindow.svelte';
import AirbotOrb from './AirbotOrb.svelte';
import { airbotView, airbotReady } from '../../stores/airbot/airbot.svelte.js';
import { windowMode, restoreAirbotWindow, fitMinimisedWindow, dragAirbotWindow } from '../../stores/airbot/airbotWindow.svelte.js';
import { orbStatusFor } from '../../lib/aerolux/airbot/airbotOrbStatus.js';
import { pillHeadline } from '../../lib/aerolux/airbot/airbotViewModel.js';

const v = $derived(airbotView.value);
const ready = $derived(airbotReady());
const orb = $derived(v ? orbStatusFor(v, { ready }) : 'offline');
const headline = $derived(pillHeadline(v));
const waiting = $derived(v?.signal?.waiting ?? false);
const impulses = $derived(v?.signal?.impulseCount ?? 0);
let isLight = $state(false);

function startPillDrag(e) {
    if (e.button !== 0 || e.target.closest('.fp-chevron')) return;
    dragAirbotWindow();
}
let pillEl = $state(null);

$effect(() => {
    const sync = () => { isLight = document.body.classList.contains('light'); };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
});

$effect(() => {
    if (!windowMode.minimised || !pillEl) return;
    const fit = () => fitMinimisedWindow(Math.ceil(pillEl.offsetWidth), Math.ceil(pillEl.offsetHeight));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(pillEl);
    return () => observer.disconnect();
});
</script>

<div class="aw">
    {#if windowMode.minimised}
        <div class="fp" onpointerdown={startPillDrag}>
            <div class="fp-pill" bind:this={pillEl}>
                <AirbotOrb status={orb} size={56} {waiting} {impulses} light={isLight} />
                <span class="fp-text"><strong>Airbot</strong><span class="fp-state">· {headline}</span></span>
                <button class="fp-chevron" onclick={restoreAirbotWindow} aria-label="Restore Airbot" title="Restore Airbot">▲</button>
            </div>
        </div>
    {:else}
        <AirbotChatWindow />
    {/if}
</div>

<style>
.aw { position: fixed; inset: 0; }
.fp { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; cursor: grab; user-select: none; -webkit-user-select: none; }
.fp:active { cursor: grabbing; }
.fp-pill {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 4px 16px 4px 4px;
    border-radius: var(--radius-full);
    background: var(--color-glass-modal);
    border: 1px solid var(--color-border-bright);
    backdrop-filter: blur(22px) saturate(1.5);
    -webkit-backdrop-filter: blur(22px) saturate(1.5);
    overflow: hidden;
    color: var(--color-text);
}
.fp-pill::before { content: ''; position: absolute; top: 0; left: 0; right: 0; height: 46%; background: var(--catchlight); pointer-events: none; }
.fp-pill > * { position: relative; }
.fp-text { display: flex; align-items: baseline; gap: 5px; font-size: 13px; min-width: 0; }
.fp-text strong { font-weight: 600; white-space: nowrap; }
.fp-state { color: var(--color-text-secondary); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fp-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    flex: none;
    padding: 0;
    border: 0;
    border-radius: var(--radius-full);
    background: transparent;
    font: inherit;
    font-size: 10px;
    color: var(--color-text-secondary);
    cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth), color var(--duration-fast) var(--ease-smooth);
}
.fp-chevron:hover { background: var(--color-surface-2); color: var(--color-text); }
.fp-chevron:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
/* The detached window must paint nothing behind the pill, so every page-level background is cleared. */
:global(html.airbot-window),
:global(html.airbot-window body),
:global(html.airbot-window #app) {
    background: transparent !important;
}
</style>