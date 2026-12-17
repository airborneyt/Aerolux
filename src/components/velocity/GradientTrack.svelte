<!-- src/components/velocity/GradientTrack.svelte -->
<script>
  import { toHex } from '../../lib/aerolux/velocity/palette.js';
  import { t } from '../../stores/locale.svelte.js';

  let {
    gradResult: gr = [],
    palette = [],
    stops = [],
    selStop = null,
    repeats = [],
    antiRepeat = false,
    interactive = true,
    showStopInfo = true,
    onTrackMousedown = null,
    onStopPosChange = null,
    onStopDelete = null,
  } = $props();

  function hexFor(ci) {
    const c = palette[ci] ?? palette[0];
    return c ? toHex(c.r, c.g, c.b) : 'transparent';
  }

  const gradBarCss = $derived.by(() => {
    if (!gr.length) return 'transparent';
    const parts = gr.map(g => hexFor(g.velocity));
    return `linear-gradient(to right, ${
      parts.map((h, i) =>
        `${h} ${(i / parts.length * 100).toFixed(1)}%,` +
        `${h} ${((i + 1) / parts.length * 100).toFixed(1)}%`
      ).join(',')
    })`;
  });

  const selectedStop = $derived.by(() => {
    const stop = stops.find(s => s.id === selStop);
    return stop ? { ...stop } : null;
  });
</script>

<div class="gt-wrap" class:gt-static={!interactive}>
  <div id="grad-bar">
    <div id="grad-bar-inner" style="background:{gradBarCss}"></div>
    <div id="grad-bar-repeats">
      {#if antiRepeat && gr.length}
        {#each repeats as i}
          <div class="al-repeat-tick"
               style="left:{(i / gr.length * 100)}%"
               title={t('velocity.repeatStepsTitle', { from: i, to: i + 1 })}>
          </div>
        {/each}
      {/if}
    </div>
  </div>

  <div id="stops-track" onmousedown={e => onTrackMousedown?.(e)}>
    {#each stops as stop (stop.id)}
      <div
        class="al-stop-mk {stop.id === selStop ? 'selected' : ''}"
        data-id={stop.id}
        style="left:{stop.pos * 100}%; --tc:{hexFor(stop.ci)}"
        title={t('velocity.stopTitle', { index: stop.ci, percent: Math.round(stop.pos * 100) })}
      >
        <div class="al-tri"></div>
        <div class="al-body"></div>
      </div>
    {/each}
  </div>

  {#if showStopInfo && selectedStop}
    <div class="al-stop-info">
      <div class="al-stop-dot" style="background:{hexFor(selectedStop.ci)}"></div>
      <span class="al-dim">{t('velocity.stop')}</span>
      {#if interactive && onStopPosChange}
        <input
          class="al-num-input"
          type="number" min="0" max="100" step="1"
          value={Math.round(selectedStop.pos * 100)}
          onchange={onStopPosChange}
          title={t('velocity.stopPositionTitle')}
        />
        <span class="al-dim">%</span>
        {#if onStopDelete}
          <button class="al-btn al-btn-danger" onclick={onStopDelete}>{t('common.delete')}</button>
        {/if}
      {:else}
        <span class="al-val">{Math.round(selectedStop.pos * 100)}%</span>
      {/if}
      <span class="al-dim" style="margin-left:auto;font-size:11px">
        {t('velocity.paletteIndex', { index: selectedStop.ci })}
      </span>
    </div>
  {/if}
</div>

<style>
  .gt-static { pointer-events: none; }
  .gt-static :global(.al-stop-mk) {
    transition: left 620ms cubic-bezier(0.22, 1, 0.36, 1), filter var(--duration-fast) var(--ease-smooth);
  }
</style>
