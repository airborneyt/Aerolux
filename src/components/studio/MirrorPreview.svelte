<!-- src/components/studio/MirrorPreview.svelte -->
<script>
import { describeMirror, MIRROR_PREVIEW_SIZE } from '../../lib/aerolux/kinetic/nodes/transforms/mirror.js';
import { MIRROR_PREVIEW_EXAMPLES } from '../../lib/aerolux/kinetic/nodes/transforms/mirrorPreviewData.js';
import { t } from '../../stores/locale.svelte.js';

let { params } = $props();

const CLASS = { K: 'kept', M: 'mirrored', D: 'discarded', P: 'pivot', '.': '' };

const exampleKey = $derived(
    params.mode === 'radial'
        ? `radial:${Math.min(24, Math.max(2, 2 * Math.round((params.divisions ?? 6) / 2)))}`
        : `${params.mode}:${params.keep ?? 'low'}`
);

const cells = $derived(
    (MIRROR_PREVIEW_EXAMPLES[exampleKey] ?? []).flatMap((line, row) =>
        [...line].map((ch, col) => ({ key: `${row},${col}`, cls: CLASS[ch] }))
    )
);
const point = $derived({
    x: Math.max(0, Math.min(7, Math.round((params.pivotX ?? 4.5) - 0.5))),
    y: Math.max(0, Math.min(7, 7 - Math.round((params.pivotY ?? 4.5) - 0.5))),
});
const axisAngle = $derived(Number(params.axisAngle ?? 0) * Math.PI / 180);
const axisDisplayAngle = $derived(params.mode === 'horizontal' ? 0 : params.mode === 'vertical' ? 90 : axisAngle * 180 / Math.PI);
const axisEnds = $derived({
    x1: 4 + Math.cos(axisDisplayAngle * Math.PI / 180) * 5,
    y1: 4 - Math.sin(axisDisplayAngle * Math.PI / 180) * 5,
    x2: 4 - Math.cos(axisDisplayAngle * Math.PI / 180) * 5,
    y2: 4 + Math.sin(axisDisplayAngle * Math.PI / 180) * 5,
});
const rotation = $derived(Number(params.axisAngle ?? 0));
const radialLines = $derived(params.mode === 'radial'
    ? Array.from({ length: Math.max(2, 2 * Math.round((params.divisions ?? 6) / 2)) }, (_, i) => {
        const angle = axisAngle + i * Math.PI * 2 / Math.max(2, 2 * Math.round((params.divisions ?? 6) / 2));
        return { x1: point.x + .5, y1: point.y + .5, x2: point.x + .5 + Math.cos(angle) * 12, y2: point.y + .5 + Math.sin(angle) * 12 };
    }) : []);
</script>

<div class="mp-wrap">
    <div class="mp-grid" style="grid-template-columns:repeat({MIRROR_PREVIEW_SIZE}, 1fr)">
        {#each cells as c (c.key)}
            <div class="mp-cell {c.cls}"></div>
        {/each}
        <svg class="mp-overlay" viewBox="0 0 8 8" aria-hidden="true">
            {#each radialLines as line}
                <line class="mp-radial" {...line} />
            {/each}
            <line class="mp-axis" x1={axisEnds.x1} y1={axisEnds.y1} x2={axisEnds.x2} y2={axisEnds.y2} />
            <line class="mp-point" x1="4" y1="4" x2={point.x + .5} y2={point.y + .5} />
            <circle class="mp-origin" cx="4" cy="4" r=".18" />
            <circle class="mp-pivot" cx={point.x + .5} cy={point.y + .5} r=".22" />
            <path class="mp-rotation" d="M 5.1 3.7 A 1.2 1.2 0 0 1 4.2 2.8" />
            <path class="mp-rotation-arrow" d="M 4.2 2.8 l .38 .03 -.18 .34" />
        </svg>
    </div>
    <div class="mp-legend">
        <span><i class="mp-sw kept"></i>{t('studio.mirrorPreview.original')}</span>
        <span><i class="mp-sw mirrored"></i>{t('studio.mirrorPreview.mirrored')}</span>
        <span><i class="mp-sw discarded"></i>{t('studio.mirrorPreview.notUsed')}</span>
    </div>
    <div class="mp-legend mp-overlay-legend">
        <span><i class="mp-marker axis"></i>{t('studio.mirrorPreview.axis')}</span>
        <span><i class="mp-marker point"></i>{t('studio.mirrorPreview.point')}</span>
        <span><i class="mp-marker origin"></i>{t('studio.mirrorPreview.origin')}</span>
        <span><i class="mp-marker rotation"></i>{t('studio.mirrorPreview.rotation')} {rotation}°</span>
    </div>
    <p class="al-hint-text">{describeMirror(params)}</p>
</div>

<style>
.mp-wrap { display: flex; flex-direction: column; gap: 6px; }
.mp-grid {
    display: grid; gap: 2px; width: 100%; aspect-ratio: 1; box-sizing: border-box;
    padding: 6px; border-radius: var(--radius-md);
    border: 1px solid var(--color-border); background: rgba(0,0,0,0.25);
}
.mp-cell { position: relative; border-radius: 2px; background: var(--color-surface-1); }
.mp-cell.kept     { background: var(--color-accent); }
.mp-cell.mirrored { background: var(--color-accent-subtle); box-shadow: inset 0 0 0 1px var(--color-accent-border); }
.mp-cell.discarded { background: transparent; box-shadow: inset 0 0 0 1px var(--color-border-bright); }
.mp-cell.pivot { background: transparent; }
.mp-cell.pivot::after {
    content: ''; position: absolute; inset: 35%; border-radius: 50%; background: var(--color-text);
}
.mp-grid { position: relative; }
.mp-overlay { position: absolute; inset: 6px; width: calc(100% - 12px); height: calc(100% - 12px); overflow: hidden; clip-path: inset(0); pointer-events: none; }
.mp-overlay line, .mp-overlay path { fill: none; stroke-width: .07; stroke-dasharray: .16 .12; vector-effect: non-scaling-stroke; }
.mp-axis { stroke: var(--color-accent); stroke-width: .18 !important; stroke-dasharray: none !important; filter: drop-shadow(0 0 1px rgba(0,0,0,.9)); }
.mp-radial { stroke: color-mix(in srgb, var(--color-accent) 82%, white); stroke-width: .085 !important; stroke-dasharray: .12 .11 !important; opacity: .96; }
.mp-point { stroke: var(--color-warning); }
.mp-origin { fill: var(--color-text); stroke: rgba(0,0,0,.8); stroke-width: .03; }
.mp-pivot { fill: var(--color-warning); stroke: rgba(0,0,0,.8); stroke-width: .03; }
.mp-rotation, .mp-rotation-arrow { stroke: var(--color-text-secondary); }
.mp-overlay-legend { flex-wrap: wrap; gap: 7px; }
.mp-marker { display: inline-block; width: 9px; height: 0; border-top: 1px dotted currentColor; margin-right: 4px; }
.mp-marker.axis { color: var(--color-accent); }
.mp-marker.point { color: var(--color-warning); }
.mp-marker.origin { color: var(--color-text); width: 5px; height: 5px; border: 1px solid currentColor; border-radius: 50%; }
.mp-marker.rotation { color: var(--color-text-secondary); border-top-style: dashed; }
.mp-legend { display: flex; gap: 10px; font-size: 10px; color: var(--color-text-dim); }
.mp-legend span { display: flex; align-items: center; }
.mp-sw { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 4px; }
.mp-sw.kept     { background: var(--color-accent); }
.mp-sw.mirrored { background: var(--color-accent-subtle); box-shadow: inset 0 0 0 1px var(--color-accent-border); }
.mp-sw.discarded { box-shadow: inset 0 0 0 1px var(--color-border-bright); }
</style>
