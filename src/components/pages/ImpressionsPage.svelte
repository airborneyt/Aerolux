<!-- src/components/pages/ImpressionsPage.svelte -->
<script>
  import { onMount, tick } from 'svelte';
  import { impressionsPresentation, closeImpressions } from '../../lib/aerolux/impressions/presentation.svelte.js';
  import { storySections } from '../../lib/aerolux/impressions/monthly.js';
  import { t, formatDate, formatNumber } from '../../stores/locale.svelte.js';
  import { settings } from '../../stores/settings.svelte.js';

  let index = $state(0);
  let heading = $state(null);
  const summary = $derived(impressionsPresentation.summary);
  const sections = $derived(summary ? storySections(summary) : []);
  const section = $derived(sections[index]);
  const monthLabel = $derived(summary ? formatDate(new Date(summary.year, summary.month - 1, 1), { month: 'long', year: 'numeric' }) : '');
  const duration = seconds => {
    const unit = seconds >= 3600 ? 'hour' : seconds >= 60 ? 'minute' : 'second';
    const amount = unit === 'hour' ? seconds / 3600 : unit === 'minute' ? seconds / 60 : seconds;
    return formatNumber(Math.round(amount * 10) / 10, { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: 1 });
  };
  const name = id => {
    const key = 'nav.' + id;
    const value = t(key);
    return value === key ? t('impressions.feature.' + id) : value;
  };
  const featureName = id => ['velocity','kinetic','ambience'].includes(id) ? name(id) : t('impressions.feature.' + id);
  const nodeName = id => {
    const key = 'kinetic.node.' + id + '.label';
    const value = t(key);
    return value === key ? id : value;
  };
  const modeName = id => t('ambience.catalog.mode.' + id);
  const hueName = id => t('impressions.hue.' + id);
  const hueColours = ['#e45151','#ed873f','#e9b53d','#b8c747','#68bd59','#45bd91','#40b8bb','#429fd6','#526bd4','#855bd1','#b752b7','#d75182'];
  const colourWheel = $derived.by(() => {
    const hues = summary?.colours.hue ?? {};
    const total = Object.entries(hues).reduce((s, [,v]) => s + v, 0);
    if (!total) return 'var(--color-surface-2)';
    let angle = 0;
    const stops = [];
    for (const [key, count] of Object.entries(hues).sort(([a],[b]) => a === 'neutral' ? 1 : b === 'neutral' ? -1 : Number(a) - Number(b))) {
      const end = angle + count / total * 360;
      const colour = key === 'neutral' ? '#87929c' : hueColours[Number(key)];
      stops.push(colour + ' ' + angle + 'deg ' + end + 'deg');
      angle = end;
    }
    return 'conic-gradient(' + stops.join(',') + ')';
  });
  const dominant = map => Object.entries(map ?? {}).sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  const creativeRows = $derived.by(() => {
    if (!summary) return [];
    const c = summary.counts;
    return [
      ['projectsCreated', c['project.create']], ['projectsOpened', c['project.open']],
      ['projectsSaved', c['project.save']], ['nodes', c['node.add']],
      ['exports', c['gradient.export']], ['gradientEdits', c['gradient.commit']],
      ['colourSelections', c['colour.select']], ['wires', c['wire.add']], ['presets', ['preset.save','preset.load','preset.delete','preset.restore'].reduce((n,k) => n + (c[k] ?? 0), 0)],
      ['ambience', c['ambience.start']]
    ].filter(([,v]) => v > 0);
  });
  async function go(i) {
    index = Math.max(0, Math.min(sections.length - 1, i));
    await tick();
    heading?.focus({ preventScroll: true });
  }
  function keydown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') { event.preventDefault(); closeImpressions(); }
    if (event.key === 'ArrowRight') { event.preventDefault(); void go(index + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); void go(index - 1); }
  }
  onMount(() => { heading?.focus(); });
</script>

<svelte:window onkeydown={keydown} />

{#if summary}
  <main class="impressions" class:still={settings.motion.tier === 'motion-none'} aria-label={t('impressions.title')}>
    <header class="top">
      <div class="brand"><span class="mark" aria-hidden="true">◈</span> {t('impressions.title')}</div>
      <span class="month">{monthLabel}</span>
      <button class="al-btn" onclick={closeImpressions}>{t('common.close')} <span aria-hidden="true">×</span></button>
    </header>
    <nav class="progress" aria-label={t('impressions.progress')}>
      {#each sections as s, i}
        <button class:current={i === index} class:done={i < index} aria-current={i === index ? 'step' : undefined}
          aria-label={t('impressions.section.' + s)} onclick={() => go(i)}><span></span></button>
      {/each}
    </nav>
    {#key section}
      <section class="story">
        <div class="copy">
          <p class="eyebrow">{summary.ongoing ? t('impressions.ongoing') : t('impressions.completed')} · {monthLabel}</p>
          <h1 tabindex="-1" bind:this={heading}>{t('impressions.section.' + section)}</h1>
          {#if section === 'opening'}
            <p class="lead">{summary.meaningful ? t('impressions.openingText') : t('impressions.empty')}</p>
            {#if summary.meaningful}
              <div class="metrics">
                {#if summary.activeSeconds > 0}<div><strong>{duration(summary.activeSeconds)}</strong><span>{t('impressions.activeTime')}</span></div>{/if}
                <div><strong>{formatNumber(summary.activeDays)}</strong><span>{t('impressions.activeDays')}</span></div>
              </div>
            {/if}
            {#if summary.partial}<p class="note">{t('impressions.partial')}</p>{/if}
          {:else if section === 'workspace'}
            <p class="lead">{t('impressions.workspaceText', { name: name(summary.workspaces[0][0]) })}</p>
            <div class="rows">
              {#each summary.workspaces as [workspace, seconds]}
                <div><span>{name(workspace)}</span><strong>{duration(seconds)}</strong></div>
              {/each}
            </div>
            {#if summary.previousWorkspace && summary.previousWorkspace !== summary.workspaces[0][0]}
              <p class="note">{t('impressions.previousWorkspace', { name: name(summary.previousWorkspace) })}</p>
            {/if}
          {:else if section === 'creative'}
            <p class="lead">{t('impressions.creativeText')}</p>
            <div class="rows">
              {#each creativeRows as [key, value]}
                <div><span>{t('impressions.metric.' + key)}</span><strong>{formatNumber(value)}</strong></div>
              {/each}
              {#if summary.nodes.length}<div><span>{t('impressions.topNode')}</span><strong>{nodeName(summary.nodes[0][0])}</strong></div>{/if}
              {#if summary.modes.length}<div><span>{t('impressions.topMode')}</span><strong>{modeName(summary.modes[0][0])}</strong></div>{/if}
            </div>
          {:else if section === 'colour'}
            <p class="lead">{t('impressions.colourText')}</p>
            <div class="rows">
              {#each ['hue','saturation','lightness'] as field}
                {@const top = dominant(summary.colours[field])}
                {#if top !== null}
                  <div><span>{t('impressions.metric.' + field)}</span><strong>{field === 'hue' ? hueName(top) : t('impressions.' + field + '.' + top)}</strong></div>
                {/if}
              {/each}
              {#each Object.entries(summary.colours.hue).sort((a,b) => b[1] - a[1]).slice(0, 3) as [hue, count]}
                <div><span>{hueName(hue)}</span><strong>{formatNumber(count / summary.colours.samples, { style: 'percent', maximumFractionDigits: 0 })}</strong></div>
              {/each}
            </div>
          {:else if section === 'rhythm'}
            <p class="lead">{t('impressions.rhythmText')}</p>
            <div class="rows">
              {#if summary.busiest}<div><span>{t('impressions.busiestDay')}</span><strong>{formatDate(new Date(summary.busiest.day + 'T12:00:00'), { month: 'short', day: 'numeric' })}</strong></div>{/if}
              {#if summary.weekday !== null}<div><span>{t('impressions.weekday')}</span><strong>{formatDate(new Date(2023, 0, 1 + Number(summary.weekday)), { weekday: 'long' })}</strong></div>{/if}
              {#if summary.period}<div><span>{t('impressions.period')}</span><strong>{t('impressions.period.' + summary.period)}</strong></div>{/if}
            </div>
          {:else if section === 'discoveries'}
            <p class="lead">{t('impressions.discoveriesText')}</p>
            <ul class="discoveries">{#each summary.features as feature}<li>{featureName(feature)}</li>{/each}</ul>
          {:else if section === 'closing'}
            <p class="lead">{t('impressions.closingText', { month: monthLabel })}</p>
            <div class="metrics">
              {#if summary.activeSeconds > 0}<div><strong>{duration(summary.activeSeconds)}</strong><span>{t('impressions.activeTime')}</span></div>{/if}
              {#if summary.meaningful}<div><strong>{formatNumber(summary.activeDays)}</strong><span>{t('impressions.activeDays')}</span></div>{/if}
            </div>
          {/if}
        </div>
        <div class="visual" aria-hidden="true">
          {#if section === 'workspace'}
            <div class="bars">
              {#each summary.workspaces as [workspace, seconds]}
                <div class="bar-row"><span>{name(workspace)}</span><div class="track"><i style:width={seconds / summary.activeSeconds * 100 + '%'}></i></div></div>
              {/each}
            </div>
          {:else if section === 'colour'}
            <div class="wheel" style:background={colourWheel}><div></div></div>
          {:else if section === 'creative' && summary.nodes.length}
            <div class="node-visual">
              {#each summary.nodes.slice(0, 5) as [node, n], i}
                <div style:--weight={Math.max(0.2, n / summary.nodes[0][1])}><span>{nodeName(node)}</span><i style:width={n / summary.nodes[0][1] * 100 + '%'}></i></div>
              {/each}
            </div>
          {:else}
            <div class="orbit">
              <div class="orbit-inner">{section === 'opening' || section === 'closing' ? String(summary.month).padStart(2,'0') : '◈'}</div>
            </div>
          {/if}
        </div>
      </section>
    {/key}
    <footer>
      <button class="al-btn" disabled={index === 0} onclick={() => go(index - 1)}>← {t('common.back')}</button>
      <span class="position">{formatNumber(index + 1)} / {formatNumber(sections.length)}</span>
      {#if section === 'closing'}
        <div class="actions"><button class="al-btn" onclick={() => go(0)}>{t('impressions.replay')}</button><button class="al-btn al-btn-primary" onclick={closeImpressions}>{t('common.close')}</button></div>
      {:else}
        <div class="actions"><button class="al-btn" onclick={() => go(sections.length - 1)}>{t('impressions.skip')}</button><button class="al-btn al-btn-primary" onclick={() => go(index + 1)}>{t('impressions.next')} →</button></div>
      {/if}
    </footer>
  </main>
{/if}

<style>
  .impressions {
    position: fixed; inset: 0; z-index: 20; overflow: auto;
    display: flex; flex-direction: column; padding: clamp(16px, 3vw, 48px);
    background: radial-gradient(ellipse at 82% 30%, color-mix(in srgb, var(--color-accent) 18%, transparent), transparent 55%), var(--color-bg-solid);
    color: var(--color-text); gap: var(--space-4);
  }
  .top, footer, .actions { display: flex; align-items: center; gap: var(--space-3); }
  .top, footer { justify-content: space-between; }
  .brand { font-size: var(--font-size-xl); font-weight: var(--font-weight-bold); }
  .mark { color: var(--color-accent); }
  .month, .position, .note { color: var(--color-text-secondary); }
  .progress { display: flex; gap: var(--space-2); }
  .progress button { flex: 1; padding: 8px 0; border: 0; background: transparent; cursor: pointer; }
  .progress span { display: block; height: 4px; border-radius: var(--radius-full); background: var(--color-border-bright); }
  .progress .done span { background: color-mix(in srgb, var(--color-accent) 55%, var(--color-bg-solid)); }
  .progress .current span { background: var(--color-accent); }
  .story { flex: 1; display: grid; grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr); align-items: center; gap: clamp(20px, 5vw, 80px); width: min(1200px, 100%); margin: auto; padding: var(--space-6) 0; animation: appear var(--duration-enter) var(--ease-out); }
  .copy { min-width: 0; }
  .eyebrow { color: var(--color-text-secondary); font-size: var(--font-size-sm); text-transform: uppercase; letter-spacing: .12em; }
  h1 { font-size: clamp(32px, 5.5vw, 84px); line-height: 1.03; margin: var(--space-3) 0 var(--space-4); overflow-wrap: anywhere; }
  h1:focus { outline: none; }
  .lead { font-size: clamp(16px, 1.7vw, 25px); line-height: 1.45; max-width: 46ch; }
  .metrics, .rows { margin-top: var(--space-6); }
  .metrics { display: flex; flex-wrap: wrap; gap: var(--space-8); }
  .metrics div { display: grid; gap: var(--space-1); }
  .metrics strong { font-size: clamp(22px, 3vw, 44px); }
  .metrics span { color: var(--color-text-secondary); }
  .rows > div { display: flex; justify-content: space-between; gap: var(--space-3); border-bottom: 1px solid var(--color-border); padding: var(--space-2) 0; }
  .rows span { color: var(--color-text-secondary); }
  .discoveries { padding-inline-start: var(--space-6); font-size: var(--font-size-xl); line-height: 1.8; }
  .visual { min-width: 0; display: grid; place-items: center; }
  .orbit, .wheel { width: min(36vw, 420px); aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; }
  .orbit {
    background: repeating-radial-gradient(ellipse, transparent 0 12%, color-mix(in srgb, var(--color-accent) 35%, transparent) 12.3% 12.8%, transparent 13% 18%),
      radial-gradient(circle at 28% 22%, color-mix(in srgb, var(--color-accent) 48%, transparent), transparent 60%);
    border: 1px solid var(--color-accent-border);
    box-shadow: inset 0 1px 24px var(--color-surface-3);
  }
  .orbit-inner { font-size: clamp(40px, 8vw, 110px); font-weight: var(--font-weight-bold); }
  .wheel { box-shadow: inset 0 0 24px #0002, 0 14px 48px #0002; }
  .wheel div { width: 48%; aspect-ratio: 1; border-radius: 50%; background: var(--color-bg-solid); box-shadow: 0 0 20px #0003; }
  .bars, .node-visual { width: 100%; display: grid; gap: var(--space-4); }
  .bar-row, .node-visual > div { display: grid; gap: var(--space-2); }
  .track, .node-visual i { height: 12px; border-radius: var(--radius-full); background: var(--color-surface-2); overflow: hidden; }
  .track i, .node-visual i { display: block; height: 100%; border-radius: var(--radius-full); background: linear-gradient(90deg, var(--color-accent), var(--color-accent-hover)); }
  .node-visual > div { padding: var(--space-3); background: var(--color-surface-1); border-radius: var(--radius-lg); border: 1px solid var(--color-border); }
  footer { flex-wrap: wrap; }
  button:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 3px; }
  @keyframes appear { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: translateY(0); } }
  .still .story, :global(body.motion-none) .story { animation: none; }
  @media (prefers-reduced-motion: reduce) { .story { animation: none; } }
  @media (max-width: 700px) {
    .story { grid-template-columns: 1fr; gap: var(--space-4); }
    .visual { order: -1; }
    .orbit, .wheel { width: min(38vw, 180px); }
    .bars, .node-visual { max-width: 360px; }
    .top { flex-wrap: wrap; }
  }
</style>
