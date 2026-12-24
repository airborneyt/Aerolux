<!-- src/components/home/FieldNote.svelte -->
<script>
  import { onMount } from 'svelte';
  import { TUTORIALS } from '../../lib/aerolux/home/tips.js';
  import { navigate } from '../../stores/router.svelte.js';
  import { settings } from '../../stores/settings.svelte.js';
  import { getResolvedMode } from '../../stores/theme.svelte.js';
  import TutorialStage from './TutorialStage.svelte';
  import AirbotOrb from '../airbot/AirbotOrb.svelte';
  import { t } from '../../stores/locale.svelte.js';

  function shuffledIndices() {
    const arr = TUTORIALS.map((_, i) => i);
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  let bag = $state(shuffledIndices());
  let pos = $state(0);
  let stepIdx = $state(0);
  let playing = $state(true);
  let hovering = $state(false);
  let focused = $state(false);
  let visible = $state(true);
  let mediaReduced = $state(false);

  const reduced = $derived(settings.motion.tier !== 'motion-full' || mediaReduced);
  const current = $derived(TUTORIALS[bag[pos]]);
  const step = $derived(current.steps[stepIdx]);
  const paused = $derived(!playing || hovering || focused || !visible);
  const zoom = $derived(step.zoom ?? [0.5, 0.5, 1]);
  function stepText(s) {
    const caption = t(s.captionKey);
    return s.verdict === 'fault' ? t('home.faultCaption', { caption })
      : s.verdict === 'done' ? t('home.doneCaption', { caption })
      : caption;
  }
  const captionText = $derived(stepText(step));

  onMount(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    mediaReduced = !!media?.matches;
    const onMedia = () => { mediaReduced = !!media?.matches; };
    media?.addEventListener?.('change', onMedia);
    const onVis = () => { visible = document.visibilityState === 'visible'; };
    document.addEventListener('visibilitychange', onVis);
    onVis();
    return () => {
      media?.removeEventListener?.('change', onMedia);
      document.removeEventListener('visibilitychange', onVis);
      clearTimeout(swapTimer);
    };
  });

  function nextNote(dir = 1) {
    let next = pos + dir;
    if (next >= bag.length) {
      const last = bag[bag.length - 1];
      bag = shuffledIndices();
      if (bag[0] === last && bag.length > 1) [bag[0], bag[1]] = [bag[1], bag[0]];
      next = 0;
    }
    if (next < 0) next = bag.length - 1;
    pos = next;
    stepIdx = 0;
  }

  let phase = $state('in');
  let enterDir = $state(1);
  let transitioning = $state(false);
  let swapTimer = 0;
  function goToNote(dir = 1) {
    if (transitioning) return;
    transitioning = true;
    const swap = () => {
      nextNote(dir);
      enterDir = dir;
      phase = 'in';
      transitioning = false;
    };
    if (reduced) { swap(); return; }
    phase = 'out';
    swapTimer = setTimeout(swap, 230);
  }

  function advance() {
    if (stepIdx < current.steps.length - 1) stepIdx++;
    else goToNote(1);
  }

  $effect(() => {
    if (reduced && stepIdx !== current.steps.length - 1) {
      stepIdx = current.steps.length - 1;
    }
  });

  function dwellFor(s) {
    return Math.min(5000, Math.max(2800, Math.round((s.dur ?? 1500) * 1.6)));
  }

  let remaining = 0;
  let lastStepKey = '';
  $effect(() => {
    const key = `${current.id}:${stepIdx}`;
    if (key !== lastStepKey) {
      lastStepKey = key;
      remaining = dwellFor(step);
    }
    if (reduced || paused || transitioning) return;
    const startedAt = performance.now();
    const t = setTimeout(advance, remaining);
    return () => {
      clearTimeout(t);
      remaining = Math.max(0, remaining - (performance.now() - startedAt));
    };
  });

  const zoomStyle = $derived.by(() => {
    const [fx, fy, s] = zoom;
    const tx = fx * (1 - s) * 100;
    const ty = fy * (1 - s) * 100;
    return `transform: translate(${tx}%, ${ty}%) scale(${s});`;
  });

  const editorLabel = $derived({ velocity: 'Velocity', kinetic: 'Kinetic', general: t('home.fieldNoteLabel') });

  const orbStatus = $derived(
    step.state?.mode === 'work' ? 'working' : step.state?.mode === 'done' ? 'done' : 'idle'
  );
  const isLight = $derived(getResolvedMode() === 'light');
</script>

<section
  class="ed-note"
  class:is-paused={paused}
  aria-label={t('home.fieldNotesAria')}
  onmouseenter={() => { hovering = true; }}
  onmouseleave={() => { hovering = false; }}
  onfocusin={(e) => { if (e.target?.matches?.(':focus-visible')) focused = true; }}
  onfocusout={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) focused = false; }}
>
  <header class="ed-note-head">
    {#key bag[pos]}
      <div class="ed-note-titles">
        <span class="ed-note-kicker">{editorLabel[current.editor] ?? t('home.fieldNoteLabel')} · {t('home.tutorialWord')}</span>
        <h2 class="ed-note-title">{t(current.titleKey)}</h2>
      </div>
    {/key}
    <div class="ed-note-controls">
      <button class="al-btn al-btn-ghost al-btn-sm ed-note-ctl" type="button"
        onclick={() => goToNote(-1)} aria-label={t('home.previousNote')}>‹</button>
      <button class="al-btn al-btn-ghost al-btn-sm ed-note-ctl" type="button"
        onclick={() => { playing = !playing; }}
        aria-label={playing ? t('home.pauseTutorial') : t('home.playTutorial')} aria-pressed={playing}>
        {playing ? '❚❚' : '▶'}
      </button>
      <button class="al-btn al-btn-ghost al-btn-sm ed-note-ctl" type="button"
        onclick={() => goToNote(1)} aria-label={t('home.nextNote')}>›</button>
    </div>
  </header>

  {#key bag[pos]}
    <div class="ed-note-swap" class:is-out={phase === 'out'} class:is-back={enterDir < 0}>
      <div class="ed-note-stage" aria-hidden="true">
        <div class="ed-note-zoom" style={zoomStyle}>
          {#if current.visual === 'orb'}
            <div class="ed-note-orbwrap">
              <AirbotOrb status={orbStatus} size={168} waiting={false} impulses={0} light={isLight} />
            </div>
          {:else}
            <TutorialStage visual={current.visual ?? 'velocity'} demoState={step.state ?? {}} />
          {/if}
        </div>
        {#if step.cursor}
          <div class="ed-note-cursor" style="left:{step.cursor[0] * 100}%; top:{step.cursor[1] * 100}%;">
            {#key stepIdx}
              <span class="ed-note-cursor-tap" aria-hidden="true"></span>
            {/key}
            <svg width="15" height="18" viewBox="0 0 15 18" aria-hidden="true">
              <path d="M1 1 L13 9 L8 10.4 L10.5 16 L8 17 L5.6 11.4 L2 14 Z" class="ed-note-cursor-path" />
            </svg>
          </div>
        {/if}
        {#if step.keys?.length}
          {#key stepIdx}
            <div class="ed-note-keys">
              {#each step.keys as keyName, i}
                <kbd class="ed-note-keychip" style="animation-delay:{i * 50}ms">{keyName}</kbd>
              {/each}
            </div>
          {/key}
        {/if}
        {#if step.verdict}
          {#key stepIdx}
            <div class="ed-note-verdict ed-note-verdict-{step.verdict}" aria-hidden="true">
              <span class="ed-note-verdict-glyph">{step.verdict === 'fault' ? '✗' : '✓'}</span>
              <span class="ed-note-verdict-word">{step.verdict === 'fault' ? t('home.faultWord') : t('common.done')}</span>
            </div>
          {/key}
        {/if}
      </div>

      <p class="ed-note-caption" aria-live="polite" aria-atomic="true">
        {#key stepIdx}
          <span class="ed-note-caption-text">{captionText}</span>
        {/key}
      </p>
    </div>
  {/key}

  <footer class="ed-note-foot">
    <div class="ed-note-dots" role="group" aria-label={t('home.tutorialStepsAria')}>
      {#each current.steps as s, i}
        <button
          class="ed-note-dot"
          class:is-on={i === stepIdx}
          class:is-fault={s.verdict === 'fault'}
          type="button"
          onclick={() => { stepIdx = i; }}
          aria-label={t('home.stepAria', { step: i + 1, caption: t(s.captionKey) })}
          aria-current={i === stepIdx ? 'step' : undefined}
        >
          {#if i === stepIdx}
            {#key stepIdx}
              <span class="ed-note-dot-fill" style="animation-duration:{dwellFor(s)}ms"></span>
            {/key}
          {/if}
        </button>
      {/each}
    </div>
    <span class="ed-note-foot-spacer"></span>
    {#if current.action}
      <button class="al-btn al-btn-sm" type="button" onclick={() => navigate(current.action.page)}>
        {t(current.action.labelKey)} <span class="ed-note-action-arrow" aria-hidden="true">↗</span>
      </button>
    {/if}
    <details class="ed-note-transcript">
      <summary>{t('home.allSteps')}</summary>
      <ol>
        {#each current.steps as s}
          <li>{stepText(s)}</li>
        {/each}
      </ol>
    </details>
  </footer>
</section>

<style>
  .ed-note {
    --tip-enter: cubic-bezier(0.16, 1, 0.3, 1);
    --tip-glide: cubic-bezier(0.22, 1, 0.36, 1);
    --tip-soft: cubic-bezier(0.33, 1, 0.68, 1);
    --tip-settle: cubic-bezier(0.34, 1.42, 0.64, 1);
    --tip-exit: cubic-bezier(0.55, 0, 0.85, 0.36);

    width: 100%;
    max-width: 680px;
    margin-inline: auto;
    display: flex;
    flex-direction: column;
    gap: 10px;
    animation: ed-note-enter 360ms var(--tip-enter) 110ms both;
  }
  @keyframes ed-note-enter {
    from { opacity: 0; transform: translateY(10px) scale(0.994); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  .ed-note-swap {
    display: flex;
    flex-direction: column;
    gap: 10px;
    animation: ed-note-swap-in 520ms var(--tip-enter) both;
  }
  .ed-note-swap.is-back { animation-name: ed-note-swap-in-back; }
  .ed-note-swap.is-out {
    animation: none;
    opacity: 0;
    transform: translateY(-8px) scale(0.994);
    transition: opacity 220ms var(--tip-exit), transform 220ms var(--tip-exit);
  }
  .ed-note-swap.is-out.is-back { transform: translateY(8px) scale(0.994); }
  @keyframes ed-note-swap-in {
    from { opacity: 0; transform: translateY(12px) scale(0.992); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }
  @keyframes ed-note-swap-in-back {
    from { opacity: 0; transform: translateY(-12px) scale(0.992); }
    to { opacity: 1; transform: translateY(0) scale(1); }
  }

  .ed-note-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 14px;
  }
  .ed-note-titles {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    animation: ed-note-title-in 520ms var(--tip-enter) both;
  }
  @keyframes ed-note-title-in {
    from { opacity: 0; transform: translateY(5px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .ed-note-kicker {
    font-family: 'Syne', monospace;
    font-size: 9px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--color-text-dim);
  }
  .ed-note-title {
    margin: 0;
    font-size: 17px;
    font-weight: var(--font-weight-semibold);
    letter-spacing: -0.02em;
    line-height: 1.15;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ed-note-controls { display: inline-flex; gap: 2px; flex-shrink: 0; }
  .ed-note-ctl { min-width: 26px; padding: 0 6px; font-size: 13px; }

  .ed-note-stage {
    position: relative;
    aspect-ratio: 16 / 9;
    overflow: hidden;
    background: var(--color-surface-0);
  }
  .ed-note-zoom {
    position: absolute;
    inset: 0;
    transform-origin: 0 0;
    transition: transform 720ms var(--tip-glide);
    will-change: transform;
  }
  .ed-note-cursor {
    position: absolute;
    width: 15px;
    height: 18px;
    margin: -2px 0 0 -2px;
    pointer-events: none;
    transition: left 700ms var(--tip-glide), top 700ms var(--tip-glide), opacity var(--duration-fast) var(--ease-smooth);
    filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35));
  }
  .ed-note-cursor svg { animation: ed-note-cursor-arrive 380ms var(--tip-settle) both; display: block; }
  .ed-note-cursor-tap {
    position: absolute;
    left: -3px;
    top: -3px;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    border: 1.5px solid color-mix(in srgb, var(--color-accent) 65%, transparent);
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
    opacity: 0;
    transform: scale(0.35);
    animation: ed-note-cursor-tap 720ms var(--tip-enter) 420ms both;
    pointer-events: none;
  }
  .ed-note-orbwrap { position: absolute; inset: 0; display: grid; place-items: center; }
  @keyframes ed-note-cursor-arrive {
    0% { transform: scale(0.76) translateY(2px); opacity: 0; }
    100% { transform: scale(1) translateY(0); opacity: 1; }
  }
  @keyframes ed-note-cursor-tap {
    0% { opacity: 0; transform: scale(0.35); }
    18% { opacity: 0.8; }
    100% { opacity: 0; transform: scale(2.2); }
  }
  .ed-note-cursor-path { fill: var(--color-text); stroke: var(--color-bg-solid); stroke-width: 1.2; }

  .ed-note-keys {
    position: absolute;
    top: 10px;
    right: 10px;
    display: flex;
    gap: 6px;
    pointer-events: none;
  }
  .ed-note-keychip {
    font-family: 'Syne', monospace;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.06em;
    padding: 4px 9px 5px;
    border-radius: 6px;
    border: 1px solid var(--color-border-bright);
    border-bottom-width: 2.5px;
    background: var(--color-surface-3);
    color: var(--color-text);
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.25);
    animation: ed-note-keypress 620ms var(--tip-settle) both;
  }

  @keyframes ed-note-keypress {
    0% { opacity: 0; transform: translateY(-6px) scale(0.88); box-shadow: 0 8px 16px rgba(0, 0, 0, 0.32); }
    38% { opacity: 1; transform: translateY(0) scale(1.06); }
    60% { transform: translateY(2px) scale(1); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); }
    100% { opacity: 1; transform: translateY(2px) scale(1); box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3); }
  }

  .ed-note-verdict {
    position: absolute;
    right: 14px;
    bottom: 12px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 5px 12px 6px;
    border-radius: 999px;
    font-family: 'Syne', monospace;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    pointer-events: none;
    animation: ed-note-verdict 540ms var(--tip-settle) both;
  }
  .ed-note-verdict-glyph {
    display: inline-block;
    font-size: 13px;
    line-height: 1;
    animation: ed-note-verdict-glyph 540ms var(--tip-settle) 60ms both;
  }
  @keyframes ed-note-verdict {
    0% { opacity: 0; transform: scale(0.7) rotate(-12deg); }
    55% { opacity: 1; transform: scale(1.08) rotate(-2deg); }
    78% { transform: scale(0.98) rotate(-4.5deg); }
    100% { opacity: 1; transform: scale(1) rotate(-4deg); }
  }
  @keyframes ed-note-verdict-glyph {
    0% { opacity: 0; transform: scale(0.45) rotate(-18deg); }
    100% { opacity: 1; transform: scale(1) rotate(0deg); }
  }
  .ed-note-verdict-fault {
    color: var(--color-danger);
    border: 1.5px solid var(--color-danger-border);
    background: color-mix(in srgb, var(--color-danger) 10%, transparent);
  }
  .ed-note-verdict-done {
    color: var(--color-success);
    border: 1.5px solid var(--color-success-border);
    background: color-mix(in srgb, var(--color-success) 10%, transparent);
  }

  .ed-note-caption {
    margin: 0;
    min-height: 2.7em;
    font-size: var(--font-size-sm);
    line-height: 1.55;
    color: var(--color-text-secondary);
  }
  .ed-note-caption-text {
    display: block;
    animation: ed-note-caption-in 440ms var(--tip-soft) both;
  }
  @keyframes ed-note-caption-in {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .ed-note-foot {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .ed-note-dots { display: inline-flex; gap: 6px; align-items: center; }
  .ed-note-dot {
    position: relative;
    width: 8px;
    height: 8px;
    padding: 0;
    border: none;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-text-dim) 45%, transparent);
    cursor: pointer;
    overflow: hidden;
    transition: width 340ms var(--tip-settle), background var(--duration-fast) var(--ease-smooth), transform 200ms var(--tip-soft);
  }
  .ed-note-dot.is-on { width: 30px; background: color-mix(in srgb, var(--color-text-dim) 30%, transparent); }
  .ed-note-dot:active { transform: scale(0.86); }
  .ed-note-dot.is-on:active { transform: scale(0.96); }
  .ed-note-dot:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
  @media (hover: hover) and (pointer: fine) {
    .ed-note-dot:not(.is-on):hover {
      transform: scale(1.4);
      background: color-mix(in srgb, var(--color-text) 50%, transparent);
    }
  }
  .ed-note-dot-fill {
    position: absolute;
    inset: 0;
    transform: scaleX(0);
    transform-origin: left center;
    border-radius: inherit;
    background: var(--color-text);
    animation: ed-note-pill linear both;
  }
  .ed-note-dot.is-fault .ed-note-dot-fill { background: var(--color-danger); }
  .ed-note.is-paused .ed-note-dot-fill { animation-play-state: paused; }
  @keyframes ed-note-pill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  .ed-note-foot-spacer { flex: 1; }
  .ed-note-action-arrow {
    display: inline-block;
    transition: transform var(--duration-fast) var(--ease-smooth);
  }
  @media (hover: hover) and (pointer: fine) {
    .ed-note-foot .al-btn:hover .ed-note-action-arrow { transform: translate(2px, -2px); }
  }
  :global(body.motion-reduced) .ed-note-foot .al-btn:hover .ed-note-action-arrow,
  :global(body.motion-none) .ed-note-foot .al-btn:hover .ed-note-action-arrow { transform: none; }

  .ed-note-transcript { font-size: var(--font-size-xs); color: var(--color-text-dim); }
  .ed-note-transcript summary {
    cursor: pointer;
    font-family: 'Syne', monospace;
    font-size: 9.5px;
    letter-spacing: 0.10em;
    text-transform: uppercase;
    padding: 4px 2px;
  }
  .ed-note-transcript summary:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
  .ed-note-transcript ol { margin: 6px 0 0; padding-left: 20px; line-height: 1.7; max-width: 48ch; }

  @keyframes ed-note-fade {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  /* reduced motion level */
  :global(body.motion-reduced) .ed-note,
  :global(body.motion-reduced) .ed-note-swap,
  :global(body.motion-reduced) .ed-note-titles,
  :global(body.motion-reduced) .ed-note-caption-text {
    animation-name: ed-note-fade;
    animation-duration: 180ms;
    animation-delay: 0ms;
    animation-timing-function: linear;
  }
  :global(body.motion-reduced) .ed-note-keychip,
  :global(body.motion-reduced) .ed-note-verdict,
  :global(body.motion-reduced) .ed-note-verdict-glyph,
  :global(body.motion-reduced) .ed-note-cursor svg { animation: none; }
  :global(body.motion-reduced) .ed-note-cursor { transition: opacity var(--duration-fast) var(--ease-smooth); }
  :global(body.motion-reduced) .ed-note-zoom,
  :global(body.motion-none) .ed-note-zoom { transition: none; }
  :global(body.motion-reduced) .ed-note-cursor-tap { display: none; }
  :global(body.motion-reduced) .ed-note-dot {
    transition: background var(--duration-fast) var(--ease-smooth);
  }
  :global(body.motion-reduced) .ed-note-dot:hover,
  :global(body.motion-reduced) .ed-note-dot:active,
  :global(body.motion-reduced) .ed-note-dot.is-on:active { transform: none; }
  :global(body.motion-reduced) .ed-note-dot-fill,
  :global(body.motion-none) .ed-note-dot-fill { animation: none; transform: scaleX(1); }
  :global(body.motion-none) .ed-note-dot { transition: none; }
  :global(body.motion-none) .ed-note-dot:hover,
  :global(body.motion-none) .ed-note-dot:active,
  :global(body.motion-none) .ed-note-dot.is-on:active { transform: none; }
  @media (prefers-reduced-motion: reduce) {
    .ed-note, .ed-note-swap, .ed-note-titles, .ed-note-caption-text,
    .ed-note-keychip, .ed-note-verdict, .ed-note-verdict-glyph,
    .ed-note-cursor svg, .ed-note-cursor-tap { animation: none; }
    .ed-note-zoom, .ed-note-cursor { transition: none; }
    .ed-note-dot { transition: none; }
    .ed-note-dot-fill { animation: none; transform: scaleX(1); }
    .ed-note-dot:hover,
    .ed-note-dot:active,
    .ed-note-dot.is-on:active { transform: none; }
    .ed-note-swap, .ed-note-swap.is-out { transition: none; }
    .ed-note-cursor-tap { display: none; }
    .ed-note-action-arrow { transition: none; }
    .ed-note-foot .al-btn:hover .ed-note-action-arrow { transform: none; }
  }
</style>
