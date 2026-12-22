<!-- src/components/modals/previews/KineticPreviewCard.svelte -->
<!--
    self-contained illustrated preview of Kinetic.
    a few static placeholder nodes connected by wires
    keep colours and nodes accurate to what actually exists
-->
<script>
import { t } from '../../../stores/locale.svelte.js';
const nodes = [
    { id: 'a', x: 20,  y: 50,  labelKey: 'modals.preview.nodeSpline',  color: 'hsl(270,65%,60%)' },
    { id: 'b', x: 110, y: 30,  labelKey: 'modals.preview.nodeHue',  color: 'hsl(38,80%,58%)' },
    { id: 'c', x: 110, y: 75,  labelKey: 'modals.preview.nodeRotate',  color: 'hsl(210,70%,55%)'  },
    { id: 'd', x: 200, y: 50,  labelKey: 'modals.preview.nodeMerge', color: 'hsl(220,20%,55%)' },
];

const wires = [
    { from: 'a', to: 'b' },
    { from: 'a', to: 'c' },
    { from: 'b', to: 'd' },
    { from: 'c', to: 'd' },
];

function nodeById(id) { return nodes.find(n => n.id === id); }

function wirePath(from, to) {
    const dx = (to.x - from.x) * 0.5;
    return `M ${from.x + 36} ${from.y + 10} C ${from.x + 36 + dx} ${from.y + 10}, ${to.x - dx} ${to.y + 10}, ${to.x} ${to.y + 10}`;
}
</script>

<div class="kpc-wrap">
    <svg class="kpc-svg" viewBox="0 0 230 100" preserveAspectRatio="xMidYMid meet">
        <defs>
            <pattern id="kpc-grid" width="14" height="14" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.6" fill="rgba(255,255,255,0.07)" />
            </pattern>
        </defs>
        <rect width="230" height="100" fill="url(#kpc-grid)" />

        {#each wires as wire, i}
            {@const from = nodeById(wire.from)}
            {@const to   = nodeById(wire.to)}
            <path d={wirePath(from, to)} pathLength="1" class="kpc-wire"
                style="animation-delay:{i * 45}ms" />
        {/each}

        {#each nodes as node, i}
            <g transform="translate({node.x},{node.y})" class="kpc-nodegroup"
                style="animation-delay:{140 + i * 55}ms">
                <rect width="36" height="20" rx="5" class="kpc-node" style="--nc:{node.color}" />
                <rect width="36" height="3" rx="3" fill={node.color} />
                <text x="18" y="14" class="kpc-node-label" text-anchor="middle">{t(node.labelKey)}</text>
            </g>
        {/each}
    </svg>
</div>

<style>
.kpc-wrap {
    padding:         14px;
    display:         flex;
    align-items:     center;
    justify-content: center;
}

.kpc-svg {
    width:         100%;
    height:        auto;
    max-height:    110px;
    border-radius: var(--radius-sm);
    background:    rgba(0,0,0,0.25);
}

.kpc-wire {
    fill:            none;
    stroke:          rgba(255,255,255,0.25);
    stroke-width:    1.5;
    stroke-dasharray: 1;
    stroke-dashoffset: 0;
    animation:       kpc-wire-in 460ms var(--ease-out) both;
}
.kpc-nodegroup { animation: kpc-node-fade 300ms var(--ease-out) both; }

.kpc-node {
    fill:         var(--color-surface-3);
    stroke:       color-mix(in srgb, var(--nc) 60%, transparent);
    stroke-width: 1;
    transform-box: fill-box;
    transform-origin: center;
    animation:    kpc-node-in 380ms var(--ease-spring) both;
}

.kpc-node-label {
    font-size:   7px;
    font-weight: 600;
    fill:        var(--color-text);
    font-family: inherit;
}
@keyframes kpc-wire-in {
    from { opacity: 0.15; stroke-dashoffset: 1; }
    to { opacity: 1; stroke-dashoffset: 0; }
}
@keyframes kpc-node-fade {
    from { opacity: 0; }
    to { opacity: 1; }
}
@keyframes kpc-node-in {
    from { opacity: 0; transform: scale(0.66); }
    to { opacity: 1; transform: scale(1); }
}
:global(body.motion-reduced) .kpc-wire,
:global(body.motion-reduced) .kpc-node,
:global(body.motion-none) .kpc-wire,
:global(body.motion-none) .kpc-node { animation: none; }
:global(body.motion-reduced) .kpc-nodegroup {
    animation-name: kpc-node-fade;
    animation-duration: 180ms;
    animation-delay: 0ms !important;
    animation-timing-function: linear;
}
:global(body.motion-none) .kpc-nodegroup { animation: none; }
@media (prefers-reduced-motion: reduce) {
    .kpc-wire, .kpc-node, .kpc-nodegroup { animation: none; }
}
</style>