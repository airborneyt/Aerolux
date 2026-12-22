<!-- src/components/modals/previews/VelocityPreviewCard.svelte -->
<!--
    self-contained illustrated preview of Velocity.
    uses fake, hardcoded gradient data
-->
<script>
import { toHex } from '../../../lib/aerolux/velocity/palette.js';
import { buildGradient } from '../../../lib/aerolux/velocity/gradient.js';
import { DEFAULT_PALETTE } from '../../../lib/aerolux/velocity/palette.js';
import GradientBar from '../../shared/GradientBar.svelte';

const fakePalette = DEFAULT_PALETTE.map((c, i) => ({ i, r: c[0], g: c[1], b: c[2] }));

const fakeStops = [
    { id: 0, pos: 0.00, ci: 1 },
    { id: 1, pos: 0.25, ci: 16 },
    { id: 2, pos: 0.50, ci: 64 },
    { id: 3, pos: 0.75, ci: 57 },
    { id: 4, pos: 1.00, ci: 51  },
];

const fakeResult = buildGradient(
    fakeStops, fakePalette, 'vivid', 'linear', 10,
    { ci: null, str: 0, fade: null },
    { shape: null, attack: 0, release: 0, floor: 0 },
    true, 0, 'shortest',
);

const barSegments = fakeResult.map(({ velocity }) => {
    const c = fakePalette[velocity] ?? fakePalette[0];
    return toHex(c.r, c.g, c.b);
});

const stopColours = fakeStops.map(s => {
    const c = fakePalette[s.ci];
    return toHex(c.r, c.g, c.b);
});
</script>

<div class="vpc-wrap">
    <div class="vpc-bar">
        <GradientBar
            segments={barSegments}
            stops={fakeStops.map((s, i) => ({ pos: s.pos, hex: stopColours[i] }))}
        />
    </div>

    <div class="vpc-palette">
        {#each fakePalette.slice(8, 8 + 48) as c, i}
            <div style="background:{toHex(c.r, c.g, c.b)};animation-delay:{Math.min(i, 16) * 8}ms"></div>
        {/each}
    </div>
</div>

<style>
.vpc-wrap {
    display:        flex;
    flex-direction: column;
    gap:            8px;
    padding:        14px;
    width:          100%;
}

.vpc-palette {
    display:               grid;
    grid-template-columns: repeat(24, 1fr);
    gap:                   1.5px;
    width:                 100%;
}
.vpc-palette > div {
    aspect-ratio:  1;
    border-radius: 1px;
    opacity:       0.85;
    animation:     vpc-swatch-in 300ms var(--ease-spring) both;
}
.vpc-bar {
    transform-origin: left center;
    animation:        vpc-bar-in 420ms var(--ease-out) both;
}
@keyframes vpc-bar-in {
    from { opacity: 0; transform: scaleX(0.94); }
    to { opacity: 1; transform: scaleX(1); }
}
@keyframes vpc-swatch-in {
    from { opacity: 0; transform: scale(0.55); }
    to { opacity: 0.85; transform: scale(1); }
}
:global(body.motion-reduced) .vpc-bar {
    animation-name: vpc-bar-fade;
    animation-duration: 180ms;
    animation-delay: 0ms;
    animation-timing-function: linear;
}
:global(body.motion-reduced) .vpc-palette > div {
    animation-name: vpc-swatch-fade;
    animation-duration: 180ms;
    animation-delay: 0ms !important;
    animation-timing-function: linear;
}
:global(body.motion-none) .vpc-bar,
:global(body.motion-none) .vpc-palette > div { animation: none; }
@keyframes vpc-bar-fade {
    from { opacity: 0; }
    to { opacity: 1; }
}
@keyframes vpc-swatch-fade {
    from { opacity: 0; }
    to { opacity: 0.85; }
}
@media (prefers-reduced-motion: reduce) {
    .vpc-bar, .vpc-palette > div { animation: none; }
}
</style>