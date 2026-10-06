<!-- src/components/studio/SplineControlPanel.svelte -->
<!-- point list + curve/global controls, docked right of SplineMirror inside SplineEditorModal -->
<script>
import { toHex } from '../../lib/aerolux/palette.js';
import { editor } from '../../stores/velocity.svelte.js';

let { spline, selectedPointId = null, selectedPointIds = new Set(), onSelectPoint = () => {}, onChange = () => {}, onDeletePoint = () => {} } = $props();

function patch(p) { onChange({ ...spline, ...p }); }
function patchPoint(id, p) {
    onChange({ ...spline, points: spline.points.map(pt => pt.id === id ? { ...pt, ...p } : pt) });
}

const selected = $derived(spline.points.find(p => p.id === selectedPointId) ?? null);

const swatchGrid = Array.from({ length: 8 * 16 }, (_, i) => {
    const row = Math.floor(i / 16), col = i % 16;
    const idx = Math.floor(col / 4) * 32 + (7 - row) * 4 + (col % 4);
    return idx;
});
function hexFor(idx) {
    const c = editor.palette[idx];
    return c ? toHex(c.r, c.g, c.b) : '#000';
}
</script>

<div class="scp-wrap">
    <div class="scp-section">
        <p class="al-label">Curve type</p>
        <select class="al-select" value={spline.curveType} onchange={e => patch({ curveType: e.target.value })}>
            <option value="linear">Linear</option>
            <option value="catmullRom">Catmull-Rom</option>
            <option value="cardinal">Cardinal (tension)</option>
            <option value="bezier">Bezier</option>
            <option value="bspline">B-Spline</option>
        </select>

        <label class="al-checkbox-label" style="margin-top:8px">
            <input type="checkbox" checked={spline.closed} onchange={e => patch({ closed: e.target.checked })} />
            Closed loop
        </label>

        <p class="al-label" style="margin-top:10px">Resolution</p>
        <input type="range" min="2" max="60" step="1" value={spline.resolution} oninput={e => patch({ resolution: parseFloat(e.target.value) })} />
        <span class="al-val">{spline.resolution}</span>

        <p class="al-label" style="margin-top:10px">Feather</p>
        <input type="range" min="0" max="2" step="0.02" value={spline.feather} oninput={e => patch({ feather: parseFloat(e.target.value) })} />
        <span class="al-val">{spline.feather.toFixed(2)}</span>
    </div>

    <div class="al-divider"></div>

    <div class="scp-section">
        <p class="al-label">Points ({spline.points.length})</p>
        <div class="scp-point-list">
            {#each spline.points as p (p.id)}
                <button class="scp-point-row {selectedPointIds.has(p.id) ? 'active' : ''}" onclick={e => onSelectPoint(p.id, e.shiftKey || e.metaKey || e.ctrlKey)}>
                    <span class="scp-point-dot" style="background:{p.colourIndex != null ? hexFor(p.colourIndex) : 'var(--color-text-dim)'}"></span>
                    <span class="al-mono">{p.x.toFixed(1)}, {p.y.toFixed(1)}</span>
                    <span class="al-dim" style="margin-left:auto;font-size:10px">w{p.width.toFixed(2)}</span>
                </button>
            {/each}
        </div>
    </div>

    {#if selectedPointIds.size > 1}
        <p class="al-label">{selectedPointIds.size} points selected</p>
        <p class="al-label" style="margin-top:8px">Width ×</p>
        <input type="range" min="0.1" max="4" step="0.05" value="1"
            oninput={e => onChange({ ...spline, points: spline.points.map(p =>
                selectedPointIds.has(p.id) ? { ...p, width: Math.max(0.05, p.width * parseFloat(e.target.value)) } : p) })} />
        <p class="al-label" style="margin-top:8px">Colour override</p>
        <div class="scp-swatch-grid">
            {#each swatchGrid as idx}
                <button class="scp-swatch" style="background:{hexFor(idx)}"
                    onclick={() => onChange({ ...spline, points: spline.points.map(p =>
                        selectedPointIds.has(p.id) ? { ...p, colourIndex: idx } : p) })}></button>
            {/each}
        </div>
    {:else if selected}
        <div class="al-divider"></div>
        <div class="scp-section">
            <p class="al-label">Selected point</p>
            <div class="scp-row">
                <label class="scp-field"><span class="al-dim">X</span>
                    <input type="number" class="al-num-input" value={selected.x} step="0.1" onchange={e => patchPoint(selected.id, { x: parseFloat(e.target.value) })} />
                </label>
                <label class="scp-field"><span class="al-dim">Y</span>
                    <input type="number" class="al-num-input" value={selected.y} step="0.1" onchange={e => patchPoint(selected.id, { y: parseFloat(e.target.value) })} />
                </label>
            </div>
            <p class="al-label" style="margin-top:8px">Width</p>
            <input type="range" min="0.05" max="6" step="0.05" value={selected.width} oninput={e => patchPoint(selected.id, { width: parseFloat(e.target.value) })} />
            <span class="al-val">{selected.width.toFixed(2)}</span>

            <p class="al-label" style="margin-top:8px">Colour override</p>
            <div class="scp-swatch-grid">
                {#each swatchGrid as idx}
                    {#if idx !== 0}
                        <button class="scp-swatch {selected.colourIndex === idx ? 'current' : ''}" style="background:{hexFor(idx)}" onclick={() => patchPoint(selected.id, { colourIndex: idx })}></button>
                    {/if}
                    {#if idx == 0}
                        <button class="scp-swatch {selected.colourIndex == null ? 'current' : ''}" style="background:transparent;border:1px dashed var(--color-border-bright)" onclick={() => patchPoint(selected.id, { colourIndex: null })} title="Inherit"></button>
                    {/if}
                {/each}
            </div>

            {#if spline.curveType === 'bezier'}
                <p class="al-label" style="margin-top:8px">Handle mode</p>
                <div class="scp-row">
                    <button class="al-btn al-btn-sm {selected.handleMode === 'mirrored' ? 'al-btn-blue' : ''}" onclick={() => patchPoint(selected.id, { handleMode: 'mirrored' })}>Mirrored</button>
                    <button class="al-btn al-btn-sm {selected.handleMode === 'broken' ? 'al-btn-blue' : ''}" onclick={() => patchPoint(selected.id, { handleMode: 'broken' })}>Broken</button>
                </div>
                <p class="al-hint-text" style="margin-top:4px">Drag the handle dots directly on the curve above to edit tangents. Alt-drag a handle to temporarily break mirroring.</p>
            {/if}

            <button class="al-btn al-btn-sm al-btn-danger" style="width:100%;margin-top:10px" onclick={() => onDeletePoint(selected.id)} disabled={spline.points.length <= 2}>
                ✕ Delete point
            </button>
        </div>
    {:else}
        <p class="al-hint-text" style="padding:8px 0">Click a point on the curve to edit it, or double-click empty canvas to add one.</p>
    {/if}
</div>

<style>
.scp-wrap { display: flex; flex-direction: column; height: 100%; overflow-y: auto; padding: 12px; gap: 4px; }
.scp-section { display: flex; flex-direction: column; }
.scp-row { display: flex; gap: 8px; align-items: center; }
.scp-field { display: flex; flex-direction: column; gap: 2px; flex: 1; }
.scp-point-list { display: flex; flex-direction: column; gap: 2px; max-height: 160px; overflow-y: auto; }
.scp-point-row {
    display: flex; align-items: center; gap: 6px; padding: 4px 6px;
    background: transparent; border: 1px solid transparent; border-radius: var(--radius-sm);
    cursor: pointer; font-family: inherit; font-size: 11px; color: var(--color-text-secondary);
}
.scp-point-row:hover { background: var(--color-surface-2); }
.scp-point-row.active { border-color: var(--color-accent-border); background: var(--color-accent-subtle); color: var(--color-accent-text); }
.scp-point-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; border: 1px solid rgba(255,255,255,0.2); }
.scp-swatch-grid { display: grid; grid-template-columns: repeat(16, 1fr); gap: 1.5px; }
.scp-swatch { aspect-ratio: 1; border: none; padding: 0; border-radius: 1.5px; cursor: pointer; }
.scp-swatch:hover { box-shadow: 0 0 0 1.5px rgba(255,255,255,0.6); position: relative; z-index: 1; }
.scp-swatch.current { box-shadow: 0 0 0 2px #fff; position: relative; z-index: 2; }
</style>