<!-- src/components/studio/NodeGraphCanvas.svelte -->
<script>
  import { NODE_DEFS } from '../../lib/aerolux/kinetic/nodeRegistry.js';
  import { gradientDefId } from '../../lib/aerolux/airbot/airbotViewModel.js';
  import { groupBounds } from '../../lib/aerolux/kinetic/graphNavigation.js';
  import KineticNode, { kineticPortPos, kineticWirePath } from './KineticNode.svelte';
  import { t } from '../../stores/locale.svelte.js';

  const noop = () => {};

  let {
    instances = [],
    wires = [],
    groups = [],
    selectedId = null,
    selectedWireId = null,
    selectedGroupId = null,
    multiSelected = new Set(),
    pan = { x: 60, y: 40 },
    zoom = 1,
    pendingWire = null,
    boxSelect = null,
    reachableIds = null,
    highlightNodeIds = null,
    highlightWireIds = null,
    svgEl = $bindable(null),
    graphBox = $bindable({ width: 0, height: 0 }),
    onPointerDown = noop,
    onPointerMove = noop,
    onPointerUp = noop,
    onWheel = noop,
    onDblClick = noop,
    onWireClick = noop,
    onWireDblClick = noop,
    onWireHover = noop,
    onNodePointerDown = noop,
    onNodeContextMenu = noop,
    onNodeDblClick = noop,
    onNodeHover = noop,
    onGroupPointerDown = noop,
    onGroupDblClick = noop,
    onGroupContextMenu = noop,
    onInputUp = noop,
    onInputBUp = noop,
    onOutputDown = noop,
  } = $props();

  const defLabel = d => d?.labelKey ? t(d.labelKey) : d?.label ?? d?.id ?? '';
  const accentDefs = Object.values(NODE_DEFS).filter(d => d.accentGradient && !d.internal);

  function isMulti(id) {
    return multiSelected instanceof Set
      ? multiSelected.has(id)
      : (multiSelected ?? []).includes(id);
  }
  function hasInputFor(instance, def) { return instance.hasInput ?? def?.hasInput; }
  function isMultiInputFor(instance, def) { return instance.isMultiInput ?? def?.isMultiInput; }
  function isSnapTarget(instanceId, port) {
    return pendingWire?.snapTarget?.instanceId === instanceId &&
      pendingWire?.snapTarget?.port === port;
  }
</script>

<svg
  bind:this={svgEl}
  bind:clientWidth={graphBox.width}
  bind:clientHeight={graphBox.height}
  class="ng-canvas"
  onpointerdown={onPointerDown}
  onpointermove={onPointerMove}
  onpointerup={onPointerUp}
  onwheel={onWheel}
  ondblclick={onDblClick}
  oncontextmenu={e => e.preventDefault()}
>
  <defs>
    <pattern id="ng-grid" width={20 * zoom} height={20 * zoom}
        x={pan.x % (20 * zoom)} y={pan.y % (20 * zoom)}
        patternUnits="userSpaceOnUse">
      <circle cx="0.5" cy="0.5" r="0.5" fill="var(--color-text-dim)" />
    </pattern>
  </defs>
  <rect class="ng-bg" width="100%" height="100%" fill="url(#ng-grid)" />

  <g transform="translate({pan.x},{pan.y}) scale({zoom})">

    {#each groups as group (group.id)}
      {@const box = groupBounds(group, instances)}
      {#if box}
        <g
          class="ng-group-box {selectedGroupId === group.id ? 'selected' : ''}"
          onpointerdown={e => onGroupPointerDown(e, group)}
          ondblclick={e => onGroupDblClick(e, group)}
          oncontextmenu={e => onGroupContextMenu(e, group)}
        >
          <rect class="ng-group-rect" x={box.x} y={box.y} width={box.width} height={box.height} rx="6" pointer-events="stroke" />
          <rect class="ng-group-header" x={box.x} y={box.y} width={box.width} height={box.headerHeight} />
          <text class="ng-group-label" x={box.x + 12} y={box.y + box.headerHeight / 2} dominant-baseline="middle" pointer-events="none">{group.label}</text>
        </g>
      {/if}
    {/each}

    {#each wires as wire (wire.id)}
      {@const fromInst = instances.find(n => n.instanceId === wire.fromId)}
      {@const toInst = instances.find(n => n.instanceId === wire.toId)}
      {#if fromInst && toInst}
        {@const fp = kineticPortPos(fromInst.position?.x ?? 0, fromInst.position?.y ?? 0, wire.fromPort)}
        {@const tp = kineticPortPos(toInst.position?.x ?? 0, toInst.position?.y ?? 0, wire.toPort)}
        {@const wireRelated = highlightWireIds?.has(wire.id) ?? false}
        <path
          class="ng-wire {selectedWireId === wire.id ? 'selected' : ''} {wireRelated ? 'path-related' : (highlightWireIds && !wireRelated ? 'path-dim' : '')}"
          d={kineticWirePath(fp.x, fp.y, tp.x, tp.y)}
          onclick={() => onWireClick(wire)}
          ondblclick={() => onWireDblClick(wire)}
          onpointerenter={() => onWireHover(wire.id)}
          onpointerleave={() => onWireHover(null)}
        />
      {/if}
    {/each}

    {#if pendingWire}
      {@const fromInst = instances.find(n => n.instanceId === pendingWire.fromId)}
      {#if fromInst}
        {@const fp = kineticPortPos(fromInst.position?.x ?? 0, fromInst.position?.y ?? 0, pendingWire.fromPort)}
        {@const cursorX = (pendingWire.cx - pan.x) / zoom}
        {@const cursorY = (pendingWire.cy - pan.y) / zoom}
        {@const tgx = pendingWire.snapTarget?.x ?? cursorX}
        {@const tgy = pendingWire.snapTarget?.y ?? cursorY}
        <path class="ng-wire-pending {pendingWire.snapTarget ? 'snapped' : ''}" d={kineticWirePath(fp.x, fp.y, tgx, tgy)} />
      {/if}
    {/if}

    {#each accentDefs as g (g.id)}
      <linearGradient id="ng-grad-{g.id}" x1="0" y1="0" x2="1" y2="0">
        {#each g.accentGradient as c, i}
          <stop offset={i / (g.accentGradient.length - 1)} stop-color={c} />
        {/each}
      </linearGradient>
    {/each}
    {#each instances as instance (instance.instanceId)}
      {@const def = NODE_DEFS[instance.nodeId]}
      {@const gx = instance.position?.x ?? 0}
      {@const gy = instance.position?.y ?? 0}
      {@const hasGradient = Boolean(def?.isGradient && def?.accentGradient?.length)}
      {@const gradientId = hasGradient ? gradientDefId(instance.instanceId) : null}
      {@const selected = instance.instanceId === selectedId}
      {@const multiSel = isMulti(instance.instanceId)}
      {@const nodeRelated = highlightNodeIds?.has(instance.instanceId) ?? false}
      {@const deviceDimmed = reachableIds !== null && !reachableIds.has(instance.instanceId)}
      {@const pathDimmed = Boolean(highlightNodeIds) && !nodeRelated && !deviceDimmed}

      <g
        class="ng-node ng-node-blur {selected ? 'selected' : ''} {multiSel ? 'multi-selected' : ''} {!instance.enabled ? 'bypassed' : ''} {deviceDimmed ? 'dimmed' : ''} {nodeRelated ? 'path-related' : ''} {pathDimmed ? 'path-dim' : ''}"
        transform="translate({gx},{gy})"
        onpointerdown={e => onNodePointerDown(e, instance.instanceId)}
        oncontextmenu={e => onNodeContextMenu(e, instance.instanceId)}
        ondblclick={e => onNodeDblClick(e, instance)}
        onpointerenter={() => onNodeHover(instance.instanceId)}
        onpointerleave={() => onNodeHover(null)}
      >
        <KineticNode
          {def}
          label={instance.label || defLabel(def) || instance.nodeId}
          categoryLabel={def?.subcategory ? t('kinetic.subcategory.' + def.subcategory) : def?.category ? t('kinetic.category.' + def.category) : t('kinetic.node.fallback')}
          categoryTitle={t('studio.graph.categoryTitle', { name: def?.category ? t('kinetic.category.' + def.category) : t('kinetic.node.fallback') })}
          {gradientId}
          {selected}
          multiSelected={multiSel}
          bypassed={!instance.enabled}
          composite={instance.nodeId === 'composite'}
          showInput={hasInputFor(instance, def)}
          showInputB={isMultiInputFor(instance, def)}
          showOutput={def?.hasOutput !== false}
          snapInput={isSnapTarget(instance.instanceId, 'input')}
          snapInputB={isSnapTarget(instance.instanceId, 'inputB')}
          onInputUp={e => onInputUp(e, instance.instanceId)}
          onInputBUp={e => onInputBUp(e, instance.instanceId)}
          onOutputDown={e => onOutputDown(e, instance.instanceId)}
        />
      </g>
    {/each}

    {#if boxSelect}
      {@const bx0 = Math.min(boxSelect.startX, boxSelect.endX)}
      {@const by0 = Math.min(boxSelect.startY, boxSelect.endY)}
      {@const bw = Math.abs(boxSelect.endX - boxSelect.startX)}
      {@const bh = Math.abs(boxSelect.endY - boxSelect.startY)}
      <rect class="ng-box-select" x={bx0} y={by0} width={bw} height={bh} />
    {/if}

  </g><!-- end pan/zoom group -->

  {#if !instances.length}
    <text x="50%" y="45%" class="ng-empty-h" text-anchor="middle">{t('studio.graph.emptyTitle')}</text>
    <text x="50%" y="52%" class="ng-empty-s" text-anchor="middle">{t('studio.graph.emptyHint')}</text>
  {/if}
</svg>

<style>
  .ng-canvas {
      width:    100%;
      height:   100%;
      display:  block;
      outline:  none;
      cursor:   default;
      user-select: none;
  }
  .ng-canvas #ng-grid circle { r: 0.85; fill: rgba(137, 220, 229, 0.24); }
  .ng-bg { cursor: default; }

  .ng-wire { stroke: rgba(141, 219, 229, 0.46); stroke-width: 2.5; }
  .ng-wire:hover { stroke: #8de5ed; stroke-width: 3.5; }
  .ng-wire.selected { stroke: #79e0e9; stroke-width: 4.5; }

  .ng-wire {
      fill:           none;
      stroke:         var(--color-text-secondary);
      stroke-width:   3;
      cursor:         pointer;
      transition:     stroke 0.1s, opacity 0.1s;
  }
  .ng-wire:hover    { stroke: var(--color-accent-hover); stroke-width: 4; }
  .ng-wire.selected { stroke: var(--color-accent); stroke-width: 5; }
  .ng-wire.path-related { stroke: var(--color-accent); stroke-width: 4; filter: drop-shadow(0 0 4px var(--color-accent-glow)); }
  .ng-wire.path-dim { opacity: 0.22; }
  .ng-wire-pending  { fill: none; stroke: var(--color-accent); stroke-width: 2.5; stroke-dasharray: 5 3; pointer-events: none; }
  .ng-wire-pending.snapped { stroke-dasharray: none; stroke-width: 3; }

  .ng-group-box { cursor: grab; }
  .ng-group-box:active { cursor: grabbing; }
  .ng-group-header { fill: transparent; pointer-events: all; }
  .ng-group-rect {
      fill: color-mix(in srgb, var(--color-accent) 5%, transparent);
      stroke: color-mix(in srgb, var(--color-accent) 34%, transparent);
      stroke-width: 1.25;
      stroke-dasharray: 5 4;
      vector-effect: non-scaling-stroke;
      transition: fill var(--duration-fast) var(--ease-smooth), stroke var(--duration-fast) var(--ease-smooth);
  }
  .ng-group-box:hover .ng-group-rect,
  .ng-group-box.selected .ng-group-rect {
      fill: color-mix(in srgb, var(--color-accent) 9%, transparent);
      stroke: var(--color-accent);
  }
  .ng-group-label {
      fill: var(--color-text-secondary);
      font-size: 11px;
      font-weight: 600;
      font-family: inherit;
      letter-spacing: 0.01em;
      user-select: none;
      -webkit-user-select: none;
  }
  .ng-group-box.selected .ng-group-label { fill: var(--color-text); }

  .ng-box-select {
      fill:            var(--color-accent-subtle);
      stroke:          var(--color-accent);
      stroke-width:    1.5;
      stroke-dasharray: 4 3;
      pointer-events:  none;
      vector-effect:   non-scaling-stroke;
  }

  .ng-node             { cursor: grab; transition: opacity 140ms ease, filter 140ms ease; }
  .ng-node:active       { cursor: grabbing; }
  .ng-node.bypassed     { opacity: 0.4; }
  .ng-node.dimmed       { opacity: 0.18; }
  .ng-node.path-related { filter: drop-shadow(0 0 6px var(--color-accent-glow)); }
  .ng-node.path-dim     { opacity: 0.3; }
  .ng-node.selected, .ng-node.multi-selected { filter: none; }
  .ng-node.multi-selected { filter: drop-shadow(0 0 4px var(--color-warning-glow)); }

  .ng-empty-h { font-size: 18px; fill: var(--color-text); font-weight: 600; user-select: none; -webkit-user-select: none; }
  .ng-empty-s { font-size: 13px; fill: var(--color-text-dim); user-select: none; -webkit-user-select: none; }
</style>
