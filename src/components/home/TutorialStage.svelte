<script>
  import GradientTrack from '../velocity/GradientTrack.svelte';
  import GradientBar from '../shared/GradientBar.svelte';
  import NodeGraphCanvas from '../studio/NodeGraphCanvas.svelte';
  import { NODE_W, NODE_H } from '../studio/KineticNode.svelte';
  import VirtualLP from '../shared/VirtualLP.svelte';
  import RecentRow from './RecentRow.svelte';
  import { buildGradient } from '../../lib/aerolux/velocity/gradient.js';
  import { DEFAULT_PALETTE, toHex, rgbToLab } from '../../lib/aerolux/velocity/palette.js';
  import { getCachedGrid } from '../../lib/aerolux/midi-layout.js';
  import { t, formatDate } from '../../stores/locale.svelte.js';

  let { visual = 'velocity', demoState = {} } = $props();

  const palette = DEFAULT_PALETTE.map((c, i) => ({ i, r: c[0], g: c[1], b: c[2] }));
  const labCache = palette.map(c => rgbToLab(c.r, c.g, c.b));
  const hexFor = ci => {
    const c = palette[ci] ?? palette[0];
    return c ? toHex(c.r, c.g, c.b) : 'transparent';
  };

  function resultFor(v, overrides = {}) {
    if (!v?.stops?.length) return [];
    try {
      return buildGradient(
        v.stops, palette,
        overrides.algorithm ?? v.algorithm ?? 'vivid',
        v.easing ?? 'linear',
        v.steps ?? 16,
        v.tint ?? { ci: null, str: 0, fade: null },
        v.envelope ?? { shape: 'none', attack: 0, release: 0, floor: 0 },
        false,
        overrides.hueShift ?? v.hueShift ?? 0,
        v.hslDir ?? 'shortest',
        labCache,
      );
    } catch {
      return [];
    }
  }
  const segsFor = (v, overrides) => resultFor(v, overrides).map(g => hexFor(g.velocity));

  const PAD_ORDER = (() => {
    const cells = getCachedGrid();
    const row = y => cells.filter(c => c.y === y && c.x >= 1 && c.x <= 8).sort((a, b) => a.x - b.x);
    return [0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap(y => row(y)).map(c => c.sysexPad);
  })();
  function padColoursFor(v, frac = 1) {
    const gr = resultFor(v);
    const map = new Map();
    const lit = Math.floor(gr.length * frac);
    for (let i = 0; i < Math.min(lit, PAD_ORDER.length); i++) {
      const c = palette[gr[i].velocity] ?? palette[0];
      map.set(PAD_ORDER[i], [c.r, c.g, c.b]);
    }
    return map;
  }

  function fitFor(nodes, box) {
    if (!nodes?.length || !box?.width || !box?.height) return { zoom: 0.8, pan: { x: 24, y: 80 } };
    const minX = Math.min(...nodes.map(n => n.position.x));
    const maxX = Math.max(...nodes.map(n => n.position.x)) + NODE_W;
    const minY = Math.min(...nodes.map(n => n.position.y));
    const maxY = Math.max(...nodes.map(n => n.position.y)) + NODE_H;
    const pad = 16;
    const zoom = Math.max(0.15, Math.min(1,
      (box.width - pad * 2) / Math.max(1, maxX - minX),
      (box.height - pad * 2) / Math.max(1, maxY - minY)));
    return {
      zoom,
      pan: {
        x: (box.width - (maxX - minX) * zoom) / 2 - minX * zoom,
        y: (box.height - (maxY - minY) * zoom) / 2 - minY * zoom,
      },
    };
  }

  let kinBox = $state({ width: 0, height: 0 });
  let kgBox = $state({ width: 0, height: 0 });
  let tlBox = $state({ width: 0, height: 0 });
  let padsBox = $state({ width: 0, height: 0 });
  let stageBox = $state({ width: 0, height: 0 });

  const kinFit = $derived(fitFor(demoState.graph?.nodes, kinBox));
  const kgFit = $derived(fitFor(demoState.graph?.nodes, kgBox));

  const velResult = $derived(demoState.vel ? resultFor(demoState.vel) : []);
  const velSegs = $derived(demoState.vel ? segsFor(demoState.vel) : []);
  const compareRgb = $derived(demoState.vel ? segsFor(demoState.vel, { algorithm: 'rgb' }) : []);
  const compareLab = $derived(demoState.vel ? segsFor(demoState.vel, { algorithm: 'lab' }) : []);
  const fanSegs = $derived(demoState.vel && demoState.fan
    ? [0, 45, 90].slice(0, demoState.fan).map(s => segsFor(demoState.vel, { hueShift: s }))
    : []);
  const padColours = $derived(demoState.vel && demoState.pads !== undefined ? padColoursFor(demoState.vel, demoState.pads) : new Map());
  const padSize = $derived(Math.max(120, Math.min(210, (padsBox.width || 420) * 0.55)));

  const STAGE_VEL = { stops: [{ id: 0, pos: 0, ci: 68 }, { id: 1, pos: 0.5, ci: 93 }, { id: 2, pos: 1, ci: 44 }], steps: 16 };
  const stageColours = padColoursFor(STAGE_VEL, 1);
  const deviceSize = $derived(Math.max(110, Math.min(168, (stageBox.width || 560) * 0.26)));

  const TIMELINE_GRAPH = {
    nodes: [
      { instanceId: 'n1', nodeId: 'spiral', position: { x: 16, y: 96 }, enabled: true },
      { instanceId: 'n2', nodeId: 'hueShift', position: { x: 316, y: 36 }, enabled: true },
      { instanceId: 'n3', nodeId: 'output', position: { x: 604, y: 120 }, enabled: true },
    ],
    wires: [
      { id: 'w-n1-n2', fromId: 'n1', toId: 'n2', fromPort: 'output', toPort: 'input' },
      { id: 'w-n2-n3', fromId: 'n2', toId: 'n3', fromPort: 'output', toPort: 'input' },
    ],
  };
  const TIMELINE_VEL = { stops: [{ id: 0, pos: 0, ci: 68 }, { id: 1, pos: 1, ci: 44 }], steps: 16 };
  const timelineResult = resultFor(TIMELINE_VEL);
  const tlFit = $derived(fitFor(TIMELINE_GRAPH.nodes, tlBox));

  const ORIGIN_CIS = [68, 16, 93, 44, 117, 124];
  const DEMO_RECENT = {
    name: 'epic lightshow', path: 'epic lightshow', activeEditor: 'kinetic', pinned: false,
    lastOpenedAt: Date.now() - 2 * 3600000, modifiedAt: Date.now() - 26 * 3600000,
  };
</script>

{#if visual === 'velocity'}
  <div class="ts-vel">
    <div class="al-card ts-vel-panel">
      <div class="ts-vel-head">
        <h3 class="al-card-title" style="margin:0">{t('velocity.gradientEditor')}</h3>
      </div>
      <p class="al-hint-text" style="margin:0 0 10px">{t('velocity.gradientHint')}</p>

      {#if demoState.pads !== undefined}
        <div class="ts-vel-pads" bind:clientWidth={padsBox.width} bind:clientHeight={padsBox.height}>
          <VirtualLP sysexColors={padColours} size={padSize} interactive={false} progmenu={false} />
          <span class="al-label" style="margin:0">{t('velocity.launchpadPreview')}</span>
        </div>
        <GradientBar segments={velSegs} stops={[]} barHeight={16} />
      {:else}
        <GradientTrack
          gradResult={velResult}
          {palette}
          stops={demoState.vel?.stops ?? []}
          selStop={demoState.vel?.selStop ?? null}
          interactive={false}
          showStopInfo={demoState.vel?.selStop != null}
        />
      {/if}

      {#if demoState.compare}
        <div class="ts-compare">
          <div class="ts-compare-row" class:is-off={demoState.vel?.algorithm !== 'rgb'}>
            <GradientBar segments={compareRgb} stops={[]} barHeight={14} />
            <span class="al-label" style="margin:0">{t('velocity.algorithmRgbNearest')}</span>
          </div>
          <div class="ts-compare-row" class:is-off={demoState.vel?.algorithm !== 'lab'}>
            <GradientBar segments={compareLab} stops={[]} barHeight={14} />
            <span class="al-label" style="margin:0">{t('velocity.algorithmPerceptual')}</span>
          </div>
        </div>
      {/if}

      {#if demoState.fan}
        <div class="ts-fan">
          {#each fanSegs as segs, i}
            <div class="ts-fan-row" style="animation-delay:{i * 80}ms">
              <GradientBar segments={segs} stops={[]} barHeight={15} />
            </div>
          {/each}
        </div>
      {/if}

      {#if demoState.tintRow}
        <div class="al-range-row ts-tint-row">
          <span class="al-label" style="margin:0;min-width:52px">{t('velocity.tint')}</span>
          <div class="al-colour-dot" style="background:{hexFor(demoState.vel?.tint?.ci ?? 1)}"></div>
          <input type="range" min="0" max="100" step="1" value={demoState.vel?.tint?.str ?? 0} disabled aria-hidden="true" tabindex="-1" />
          <span class="al-val">{demoState.vel?.tint?.str ?? 0}%</span>
        </div>
      {/if}

      {#if demoState.drop}
        <div class="ts-dropzone" class:is-on={demoState.drop !== 'idle'}>
          <span>{t('modals.import.dropHere')}</span>
          <div class="ts-dropfile" data-state={demoState.drop} aria-hidden="true">gradient.txt</div>
        </div>
      {/if}
    </div>
  </div>

{:else if visual === 'kinetic'}
  <div class="ts-kin">
    <NodeGraphCanvas
      instances={demoState.graph?.nodes ?? []}
      wires={demoState.graph?.wires ?? []}
      selectedId={demoState.graph?.selected?.[0] ?? null}
      multiSelected={new Set(demoState.graph?.selected ?? [])}
      boxSelect={demoState.graph?.boxSelect ?? null}
      pan={kinFit.pan}
      zoom={kinFit.zoom}
      bind:graphBox={kinBox}
    />
  </div>

{:else if visual === 'kinetic-grad'}
  <div class="ts-kin-grad">
    <div class="ts-kg-track" class:is-dim={demoState.phase === 2}>
      <GradientTrack
        gradResult={velResult}
        {palette}
        stops={demoState.vel?.stops ?? []}
        selStop={null}
        interactive={false}
        showStopInfo={false}
      />
    </div>
    <div class="ts-kg-graph" class:is-dim={demoState.phase === 0}>
      <NodeGraphCanvas
        instances={demoState.graph?.nodes ?? []}
        wires={demoState.graph?.wires ?? []}
        selectedId={demoState.graph?.selected?.[0] ?? null}
        multiSelected={new Set(demoState.graph?.selected ?? [])}
        pan={kgFit.pan}
        zoom={kgFit.zoom}
        bind:graphBox={kgBox}
      />
    </div>
  </div>

{:else if visual === 'stage'}
  <div class="ts-stage" bind:clientWidth={stageBox.width} bind:clientHeight={stageBox.height}>
    <span class="al-label ts-stage-label" style="margin:0">{t('modals.stage.layout')}</span>
    <div class="ts-device" style="left:9%;top:22%">
      <VirtualLP sysexColors={stageColours} size={deviceSize} interactive={false} progmenu={false} />
    </div>
    <div class="ts-device ts-dev-b" style="left:54%;top:22%;transform:translate({demoState.free ? 34 : 0}px,{demoState.free ? -30 : 0}px)">
      <VirtualLP sysexColors={stageColours} size={deviceSize} interactive={false} progmenu={false} />
    </div>
  </div>

{:else if visual === 'palette'}
  <div class="ts-origin">
    <div class="ts-origin-row">
      {#each ORIGIN_CIS.slice(0, demoState.swatches ?? 0) as ci, i}
        <span class="al-sw ts-origin-sw" style="background:{hexFor(ci)}; animation-delay:{i * 90}ms"></span>
      {/each}
    </div>
    <span class="al-label" style="margin:0">{t('velocity.palette')}</span>
  </div>

{:else if visual === 'timeline'}
  <div class="ts-timeline">
    <div class="ts-tl-row">
      <div class="ts-tl-half">
        <NodeGraphCanvas
          instances={TIMELINE_GRAPH.nodes}
          wires={TIMELINE_GRAPH.wires}
          pan={tlFit.pan}
          zoom={tlFit.zoom}
          bind:graphBox={tlBox}
        />
      </div>
      <div class="ts-tl-half ts-tl-vel" class:is-off={!demoState.showVelocity}>
        <GradientTrack
          gradResult={timelineResult}
          {palette}
          stops={TIMELINE_VEL.stops}
          selStop={null}
          interactive={false}
          showStopInfo={false}
        />
      </div>
    </div>
    <div class="ts-tl-years">
      <span>2025</span>
      <span>{formatDate(new Date(), { year: 'numeric' })}</span>
    </div>
  </div>

{:else if visual === 'design'}
  <div class="ts-design">
    {#each demoState.rows ?? [] as rowVel, i}
      <div class="ts-design-row" style="opacity:{i <= (demoState.iterate ?? 0) ? 1 : 0.25}; transition-delay:{i * 60}ms">
        <GradientBar segments={segsFor(rowVel)} stops={[]} barHeight={24} />
      </div>
    {/each}
  </div>

{:else if visual === 'alt'}
  <div class="ts-alt">
    <RecentRow recent={DEMO_RECENT} index={0} altHeld={!!demoState.alt} interactive={false} />
  </div>
{/if}

<style>
  .ts-vel, .ts-kin, .ts-kin-grad, .ts-stage, .ts-origin,
  .ts-timeline, .ts-design, .ts-alt {
    --tip-enter: cubic-bezier(0.16, 1, 0.3, 1);
    --tip-glide: cubic-bezier(0.22, 1, 0.36, 1);
    --tip-soft: cubic-bezier(0.33, 1, 0.68, 1);
    --tip-settle: cubic-bezier(0.34, 1.42, 0.64, 1);
  }
  .ts-vel { width: 100%; height: 100%; }
  .ts-vel-panel { height: 100%; box-sizing: border-box; display: flex; flex-direction: column; padding: 16px 18px 14px; }
  .ts-vel-head { display: flex; align-items: center; margin-bottom: 4px; }
  .ts-vel-pads { display: flex; flex-direction: column; align-items: center; gap: 10px; margin: auto 0; padding: 6px 0 10px; }

  .ts-compare { display: flex; flex-direction: column; gap: 8px; margin-top: auto; }
  .ts-compare-row { display: flex; align-items: center; gap: 12px; transition: opacity 380ms var(--tip-soft); }
  .ts-compare-row > :global(.gb-wrap) { flex: 1; }
  .ts-compare-row.is-off { opacity: 0.35; }

  .ts-fan { display: flex; flex-direction: column; gap: 7px; margin-top: auto; }
  .ts-fan-row {
    animation: ts-fan-in 620ms var(--tip-enter) both;
    transform-origin: left center;
  }
  @keyframes ts-fan-in {
    from { opacity: 0; transform: translateX(-12px) scaleX(0.76); }
    to { opacity: 1; transform: translateX(0) scaleX(1); }
  }

  .ts-tint-row { margin-top: auto; }
  .ts-tint-row input[type="range"] { flex: 1; }

  .ts-dropzone {
    position: relative;
    margin-top: auto;
    height: 56px;
    border: 1.5px dashed var(--color-border-bright);
    border-radius: 8px;
    display: grid;
    place-items: center;
    transition: border-color var(--duration-fast) var(--ease-smooth), background var(--duration-fast) var(--ease-smooth);
  }
  .ts-dropzone.is-on { border-color: var(--color-accent); background: var(--color-accent-subtle); }
  .ts-dropzone > span {
    font-family: 'Syne', monospace;
    font-size: 9px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--color-text-dim);
  }
  .ts-dropfile {
    position: absolute;
    left: 8%;
    top: 42%;
    padding: 4px 9px;
    border-radius: 4px;
    background: var(--color-surface-3);
    border: 1px solid var(--color-border-bright);
    font-family: 'Syne', monospace;
    font-size: 9px;
    color: var(--color-text-secondary);
    transform: rotate(-6deg);
    transition:
      left 720ms var(--tip-glide),
      top 720ms var(--tip-glide),
      transform 720ms var(--tip-glide),
      opacity 340ms var(--tip-soft);
  }
  .ts-dropfile[data-state='idle'] { opacity: 0; }
  .ts-dropfile[data-state='over'] { left: 54%; top: 6%; transform: rotate(-2deg); opacity: 1; }
  .ts-dropfile[data-state='done'] { left: 72%; top: 38%; transform: rotate(0deg); opacity: 1; }

  .ts-kin { width: 100%; height: 100%; }
  .ts-kin-grad { display: flex; flex-direction: column; height: 100%; box-sizing: border-box; padding: 14px 16px 10px; gap: 8px; }
  .ts-kg-track { transition: opacity 420ms var(--tip-soft); }
  .ts-kg-graph { flex: 1; min-height: 0; transition: opacity 420ms var(--tip-soft); }
  .ts-kg-track.is-dim, .ts-kg-graph.is-dim { opacity: 0.35; }

  .ts-stage {
    position: relative;
    width: 100%;
    height: 100%;
    background-image: radial-gradient(var(--color-text-dim) 0.55px, transparent 0.7px);
    background-size: 20px 20px;
  }
  .ts-stage-label { position: absolute; left: 14px; top: 12px; }
  .ts-device { position: absolute; transition: transform 720ms var(--tip-glide); }

  .ts-origin { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; height: 100%; }
  .ts-origin-row { display: flex; gap: 10px; }
  .ts-origin-sw {
    width: 46px;
    flex-shrink: 0;
    transform-origin: 50% 100%;
    animation: ts-swatch-in 540ms var(--tip-settle) both;
  }
  @keyframes ts-swatch-in {
    from { opacity: 0; transform: translateY(6px) scaleX(0.86) scaleY(0.2); }
    70% { opacity: 1; transform: translateY(0) scaleX(1) scaleY(1.04); }
    to { opacity: 1; transform: translateY(0) scaleX(1) scaleY(1); }
  }

  .ts-timeline { display: flex; flex-direction: column; height: 100%; box-sizing: border-box; padding: 14px 16px 10px; gap: 6px; }
  .ts-tl-row { display: flex; align-items: center; gap: 18px; flex: 1; min-height: 0; }
  .ts-tl-half { flex: 1; min-width: 0; height: 100%; }
  .ts-tl-vel { height: auto; transition: opacity 460ms var(--tip-soft); }
  .ts-tl-vel.is-off { opacity: 0.18; }
  .ts-tl-years {
    display: flex;
    justify-content: space-between;
    font-family: 'Syne', monospace;
    font-size: 9px;
    letter-spacing: 0.06em;
    color: var(--color-text-dim);
  }

  .ts-design { display: flex; flex-direction: column; justify-content: center; gap: 16px; height: 100%; padding: 0 22px; box-sizing: border-box; }
  .ts-design-row { transition: opacity 420ms var(--tip-soft); }

  .ts-alt { display: flex; flex-direction: column; justify-content: center; height: 100%; padding: 0 22px; box-sizing: border-box; }

  @keyframes ts-fade-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  /* reduced motion level */
  :global(body.motion-reduced) .ts-fan-row,
  :global(body.motion-reduced) .ts-origin-sw {
    animation-name: ts-fade-in;
    animation-duration: 180ms;
    animation-delay: 0ms !important;
    animation-timing-function: linear;
  }
  :global(body.motion-reduced) .ts-device,
  :global(body.motion-reduced) .ts-dropfile { transition: opacity 160ms linear; }
  :global(body.motion-reduced) .ts-kg-track,
  :global(body.motion-reduced) .ts-kg-graph,
  :global(body.motion-reduced) .ts-tl-vel,
  :global(body.motion-reduced) .ts-design-row,
  :global(body.motion-reduced) .ts-compare-row { transition-duration: 180ms; }
  :global(body.motion-none) .ts-fan-row,
  :global(body.motion-none) .ts-origin-sw { animation: none; }
  :global(body.motion-none) .ts-device,
  :global(body.motion-none) .ts-dropfile,
  :global(body.motion-none) .ts-kg-track,
  :global(body.motion-none) .ts-kg-graph,
  :global(body.motion-none) .ts-tl-vel,
  :global(body.motion-none) .ts-design-row,
  :global(body.motion-none) .ts-compare-row { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .ts-fan-row, .ts-origin-sw { animation: none; }
    .ts-device, .ts-dropfile, .ts-kg-track, .ts-kg-graph, .ts-tl-vel, .ts-design-row, .ts-compare-row { transition: none; }
  }
</style>
