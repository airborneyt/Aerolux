<!-- src/components/home/RecentRow.svelte -->
<script module>
  import { t, formatDate } from '../../stores/locale.svelte.js';

  export function relativeTime(ts) {
    if (!ts) return '';
    const diff = Date.now() - ts;
    const min = Math.floor(diff / 60000);
    if (min < 1) return t('home.justNow');
    if (min < 60) return t('home.minutesAgo', { count: min });
    const hr = Math.floor(min / 60);
    if (hr < 24) return t('home.hoursAgo', { count: hr });
    const day = Math.floor(hr / 24);
    if (day < 7) return t('home.daysAgo', { count: day });
    return formatDate(new Date(ts), { month: 'short', day: 'numeric' });
  }
</script>

<script>
  let {
    recent,
    index = 0,
    active = false,
    missing = false,
    altHeld = false,
    interactive = true,
    onclick = () => {},
    onmouseenter = () => {},
    onmouseleave = () => {},
    onfocus = () => {},
    onblur = () => {},
  } = $props();

  const typeMark = { velocity: 'V', kinetic: 'K' };
  const pad2 = n => String(n).padStart(2, '0');
  const timeLabel = $derived(relativeTime(altHeld ? recent?.modifiedAt : recent?.lastOpenedAt));
</script>

{#snippet rowInner()}
  <span class="edrec-row-index">{pad2(index + 1)}</span>
  <span class="edrec-row-name">{recent?.name}</span>
  {#if recent?.pinned}<span class="edrec-row-pin" aria-label={t('home.pinned')}>✦</span>{/if}
  {#if missing}<span class="edrec-row-missing">{t('home.missingWord')}</span>{/if}
  <span class="edrec-row-type">{typeMark[recent?.activeEditor] ?? '·'}</span>
  <span class="edrec-row-time">{timeLabel}</span>
{/snippet}

{#if interactive}
  <button
    class="edrec-row"
    class:is-active={active}
    class:is-missing={missing}
    type="button"
    role="listitem"
    style="animation-delay:{Math.min(index, 8) * 35}ms"
    {onclick}
    {onmouseenter}
    {onmouseleave}
    {onfocus}
    {onblur}
    aria-current={active ? 'true' : undefined}
    title={missing ? t('home.fileNotFoundPath', { path: recent?.path }) : recent?.path}
  >
    {@render rowInner()}
  </button>
{:else}
  <div class="edrec-row" class:is-active={active} class:is-missing={missing} aria-hidden="true"
    style="animation-delay:{Math.min(index, 8) * 35}ms">
    {@render rowInner()}
  </div>
{/if}

<style>
  .edrec-row {
      display: flex;
      align-items: baseline;
      gap: 12px;
      width: 100%;
      padding: 9px 4px;
      border: none;
      border-bottom: 1px solid var(--color-border);
      background: transparent;
      color: var(--color-text-dim);
      font: inherit;
      text-align: left;
      cursor: pointer;
      animation: edrec-row-in 320ms var(--ease-out) backwards;
      transition:
          color var(--duration-fast) var(--ease-smooth),
          transform var(--duration-fast) var(--ease-smooth);
  }
  @keyframes edrec-row-in {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
  }
  @media (hover: hover) and (pointer: fine) {
      .edrec-row:hover {
          color: var(--color-text);
          transform: translateX(4px);
      }
  }
  .edrec-row:focus-visible {
      outline: 2px solid var(--color-accent);
      outline-offset: -2px;
  }
  .edrec-row.is-active { color: var(--color-text); }
  .edrec-row.is-active .edrec-row-index { color: var(--color-text); }
  .edrec-row.is-missing { opacity: 0.45; cursor: not-allowed; }
  .edrec-row-index {
      font-family: 'Syne', monospace;
      font-size: 9.5px;
      letter-spacing: 0.06em;
      color: var(--color-text-dim);
      width: 22px;
      flex-shrink: 0;
  }
  .edrec-row-name {
      flex: 1;
      min-width: 0;
      font-size: var(--font-size-sm);
      font-weight: var(--font-weight-medium);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
  }
  .edrec-row-pin {
      font-size: 8px;
      flex-shrink: 0;
      animation: edrec-pin-in 300ms var(--ease-spring) both;
  }
  @keyframes edrec-pin-in {
      from { opacity: 0; transform: scale(0.5) rotate(-25deg); }
      to { opacity: 1; transform: scale(1) rotate(0deg); }
  }
  .edrec-row-missing {
      font-family: 'Syne', monospace;
      font-size: 8.5px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--color-text-dim);
      flex-shrink: 0;
  }
  .edrec-row-type {
      font-family: 'Syne', monospace;
      font-size: 9.5px;
      flex-shrink: 0;
  }
  .edrec-row-time {
      font-family: 'Syne', monospace;
      font-size: 9.5px;
      letter-spacing: 0.03em;
      min-width: 52px;
      text-align: right;
      flex-shrink: 0;
  }
  @media (max-width: 720px) {
      .edrec-row-time { display: none; }
  }
  :global(body.motion-none) .edrec-row,
  :global(body.motion-none) .edrec-row-pin,
  :global(body.motion-reduced) .edrec-row,
  :global(body.motion-reduced) .edrec-row-pin { animation: none; }
  :global(body.motion-reduced) .edrec-row:hover,
  :global(body.motion-none) .edrec-row:hover { transform: none; }
  @media (prefers-reduced-motion: reduce) {
      .edrec-row, .edrec-row-pin { animation: none; transition: none; }
      .edrec-row:hover { transform: none; }
  }
</style>
