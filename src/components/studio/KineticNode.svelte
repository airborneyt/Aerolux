<!-- src/components/studio/KineticNode.svelte -->
<script module>
  export const NODE_W = 190;
  export const NODE_H = 66;

  export function kineticPortPos(x, y, port) {
    if (port === 'output') return { x: x + NODE_W, y: y + NODE_H * 0.5 };
    if (port === 'inputB') return { x, y: y + NODE_H * 0.7 };
    return { x, y: y + NODE_H * 0.3 };
  }

  export function kineticWirePath(x1, y1, x2, y2) {
    const dx = Math.abs(x2 - x1) * 0.5;
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }
</script>

<script>
  let {
    def = null,
    label = '',
    categoryLabel = '',
    categoryTitle = '',
    gradientId = null,
    selected = false,
    multiSelected = false,
    bypassed = false,
    composite = false,
    showInput = false,
    showInputB = false,
    showOutput = true,
    snapInput = false,
    snapInputB = false,
    onInputDown = null,
    onInputUp = null,
    onInputBDown = null,
    onInputBUp = null,
    onOutputDown = null,
  } = $props();

  const hasGradient = $derived(Boolean(def?.isGradient && def?.accentGradient?.length));
  const grad = $derived(gradientId ? `url(#${gradientId})` : null);
  const col = $derived(hasGradient ? def.accentGradient[0] : (def?.color ?? 'hsl(220,15%,50%)'));
  const nodePaint = $derived(grad ?? col);
</script>

{#if hasGradient}
  <defs>
    <linearGradient id={gradientId} x1="0%" x2="100%" y1="0%" y2="0%">
      {#each def.accentGradient as stop, i}
        <stop offset={`${(i / Math.max(def.accentGradient.length - 1, 1)) * 100}%`} stop-color={stop}/>
      {/each}
    </linearGradient>
  </defs>
{/if}
<rect x="0" y="0" width={NODE_W} height={NODE_H} rx="4"
    fill="var(--color-surface-1)" class="ng-node-blur"
    stroke={multiSelected ? 'var(--color-warning)' : (grad ?? (selected ? col : 'rgba(255,255,255,0.10)'))}
    stroke-width={grad ? 2 : (selected ? 1.5 : 1)}
/>
<rect x="0" y="0" width={NODE_W} height="4" rx="4"
    fill={nodePaint}
/>

<circle class="ng-node-mark" cx="17" cy="24" r="4.5" fill={nodePaint}>{#if categoryTitle}<title>{categoryTitle}</title>{/if}</circle>
<text x="34" y="27" class="ng-node-label">{label}</text>
<text x="34" y="46" class="ng-node-category">{categoryLabel}</text>

{#if composite}
    <g class="ng-node-composite-badge" transform="translate({NODE_W - 28},18)">
        <rect x="0" y="2" width="10" height="10" rx="2" />
        <rect x="4" y="-2" width="10" height="10" rx="2" />
    </g>
{/if}
{#if bypassed}
    <g class="ng-node-bypass" transform="translate({NODE_W - 24},18)">
        <circle cx="6" cy="5" r="7" />
        <path d="M4 1v8M8 1v8" />
    </g>
{/if}

{#if showInput}
    <circle class="ng-port ng-port-in {snapInput ? 'snap-target' : ''}"
        cx="0" cy={NODE_H * 0.3} r="5"
        onpointerdown={e => { e.stopPropagation(); onInputDown?.(e); }}
        onpointerup={e => onInputUp?.(e)} />
{/if}
{#if showInputB}
    <circle class="ng-port ng-port-in ng-port-b {snapInputB ? 'snap-target' : ''}"
        cx="0" cy={NODE_H * 0.7} r="5"
        onpointerdown={e => { e.stopPropagation(); onInputBDown?.(e); }}
        onpointerup={e => onInputBUp?.(e)} />
{/if}
{#if showOutput}
    <circle class="ng-port ng-port-out" cx={NODE_W} cy={NODE_H * 0.5} r="5"
        onpointerdown={e => onOutputDown?.(e)} />
{/if}

<style>
  .ng-node-mark { stroke: rgba(240, 254, 255, 0.76); stroke-width: 1.2; }
  .ng-node-label { font-size: 12px; fill: var(--color-text); font-weight: 650; dominant-baseline: middle; font-family: inherit; user-select: none; -webkit-user-select: none; }
  .ng-node-category { font-size: 9px; fill: var(--color-text-secondary); dominant-baseline: middle; font-family: inherit; letter-spacing: .035em; user-select: none; -webkit-user-select: none; }
  .ng-node-composite-badge rect { fill: rgba(177, 237, 244, 0.12); stroke: rgba(189, 239, 245, 0.65); stroke-width: 1.2; }
  .ng-node-bypass circle { fill: rgba(117, 39, 51, 0.78); stroke: rgba(255, 154, 159, 0.85); stroke-width: 1.2; }
  .ng-node-bypass path { fill: none; stroke: #ffe6e7; stroke-width: 1.3; stroke-linecap: round; }
  .ng-node-blur { backdrop-filter: none; -webkit-backdrop-filter: none; }

  .ng-port {
      cursor:         crosshair;
      stroke-width:   2;
      transition:     r 0.1s, fill 0.1s, stroke-width 0.1s;
  }
  .ng-port-in  { fill: rgba(43,127,255,0.6); stroke: #2b7fff; }
  .ng-port-out { fill: rgba(34,197,94,0.6); stroke: #22c55e; }
  .ng-port-b   { fill: rgba(248,113,113,0.6); stroke: #f87171; }
  .ng-port:hover { r: 7; stroke-width: 2.5; }
  .ng-port.snap-target { r: 8; filter: drop-shadow(0 0 5px var(--color-accent)); }
</style>
