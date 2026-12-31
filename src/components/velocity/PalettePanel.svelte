<!-- src/components/velocity/PalettePanel.svelte -->
<script>
import { trackColourSelection } from '../../lib/aerolux/impressions/index.js';
import { onMount } from 'svelte';
import { editor, gradResult } from '../../stores/velocity.svelte.js';
import { pushUndo, undoState } from '../../stores/velocityActions.svelte.js';
import { initPalettePanel } from '../../lib/aerolux/velocity/palette-panel.js';
import { toHex } from '../../lib/aerolux/velocity/palette.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { t, locale } from '../../stores/locale.svelte.js';

let palettePanel = $state(null);

const canUndo = $derived(undoState.canUndo);
const canRedo = $derived(undoState.canRedo);

onMount(() => {
    palettePanel = initPalettePanel({
        getPalette:      () => editor.palette,
        getStops:        () => editor.stops,
        getSelStop:      () => editor.selStop,
        setSelStop:      (id) => { editor.selStop = id; },
        getStepCount:    () => editor.steps,
        getTint:         () => editor.tint,
        getGradResult:   () => gradResult(),
        isPickingTint:   () => editor.pickingTint,
        setPickingTint:  (v) => { editor.pickingTint = v; },
        getSortMode:     () => editor.sortMode,
        getSwatchOrder:  () => editor.swatchOrder,
        onSwatchSelected: (ci) => {
            pushUndo;
            const sel = editor.stops.find(s => s.id === editor.selStop);
            if (!sel) return;
            sel.ci = ci;
            trackColourSelection(editor.palette[ci]);
            const sorted = [...editor.stops].sort((a, b) => a.pos - b.pos);
            const curIdx = sorted.findIndex(s => s.id === editor.selStop);
            const next   = sorted[(curIdx + 1) % sorted.length];
            editor.selStop = next.id;
        },
        onTintColourPicked: (ci) => {
            pushUndo;
            editor.tint.ci     = ci;
            trackColourSelection(editor.palette[ci]);
            editor.pickingTint = false;
            showToast(t('toasts.velocity.tintSetPalette', { index: ci }), 'info', 1500);
        },
        onSwatchPickChanged: (newOrder) => {
            editor.swatchOrder = newOrder;
            palettePanel?.renderSwatchPickBar();
        },
    });
    palettePanel.renderDOM();
});

$effect(() => {
    const _dep = [
        locale.resolved,
        editor.palette,
        editor.stops.map(s => s.ci).join(','),
        editor.selStop,
        editor.tint.ci,
        gradResult().map(g => g.velocity).join(','),
        editor.pickingTint,
        editor.swatchOrder.join(','),
    ];
    palettePanel?.render();
});

$effect(() => {
    const _dep = [editor.sortMode, locale.resolved].join('|');
    palettePanel?.renderDOM();
});

const sortModes = $derived([
    { value: 'original', label: t('velocity.sortOriginal') },
    { value: 'hue',      label: t('velocity.hue') },
    { value: 'sat',      label: t('velocity.sortSat') },
    { value: 'lum',      label: t('velocity.sortLum') },
    { value: 'swatch',   label: t('velocity.sortPick') },
]);

const quickHues = $derived(['red','orange','yellow','green','blue','purple','pink'].map(v => ({ v, label: t(`velocity.hue${v[0].toUpperCase()}${v.slice(1)}`) })));
const quickBrightness = $derived(['bright','muted','dim','dark'].map(v => ({ v, label: t(`velocity.brightness${v[0].toUpperCase()}${v.slice(1)}`) })));

let { api = $bindable(null) } = $props();
$effect(() => {
    if (palettePanel) api = palettePanel;
});
</script>

<div class="al-card">
    <div class="al-card-header">
        <h3 class="al-card-title">{t('velocity.palette')}</h3>
        <div class="al-sort-tabs" id="sort-tabs">
            {#each sortModes as mode}
                <button
                    class="al-stab {editor.sortMode === mode.value ? 'active' : ''}"
                    onclick={() => editor.sortMode = mode.value}
                >{mode.label}</button>
            {/each}
        </div>
    </div>

    <div id="swpick-filter-indicator" style="display:none;align-items:center;gap:8px;
        padding:5px 8px;border-radius:7px;margin-bottom:6px;
        background:rgba(43,127,255,0.1);border:1px solid rgba(43,127,255,0.25)">
        <span class="al-dim" style="font-size:11px" id="swpick-filter-count"></span>
        <button class="al-btn al-btn-ghost" id="swpick-filter-clear"
            style="font-size:11px;padding:1px 7px;opacity:0.6;margin-left:auto">
            {t('velocity.clearFilter')}
        </button>
    </div>

    <div id="swpick-bar" style="display:{editor.sortMode === 'swatch' ? 'block' : 'none'}">

        <p class="al-label" style="margin-bottom:5px">{t('velocity.hue')}</p>
        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px">
            {#each quickHues as hue}
                <button class="al-btn al-btn-sm swpick-quick-btn"
                    data-type="hue" data-value={hue.v}
                    onclick={() => palettePanel?.quickSelect('hue', hue.v)}
                >{hue.label}</button>
            {/each}
        </div>

        <p class="al-label" style="margin-bottom:5px">{t('velocity.brightness')}</p>
        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px">
            {#each quickBrightness as b}
                <button class="al-btn al-btn-sm swpick-quick-btn"
                    data-type="brightness" data-value={b.v}
                    onclick={() => palettePanel?.quickSelect('brightness', b.v)}
                >{b.label}</button>
            {/each}
        </div>

        <!-- needs to be reworked to calculate actual regions to support custom palettes -->
        <p class="al-label" style="margin-bottom:5px">{t('velocity.region')}</p>
        <div style="display:flex;flex-wrap:wrap;gap:4px">
            <button class="al-btn al-btn-sm swpick-quick-btn" data-type="region" data-value="deep" onclick={() => palettePanel?.quickSelect('region', 'deep')}>{t('velocity.regionDeep', { range: '8–67' })}</button>
            <button class="al-btn al-btn-sm swpick-quick-btn" data-type="region" data-value="pastel" onclick={() => palettePanel?.quickSelect('region', 'pastel')}>{t('velocity.regionPastel', { range: '68–127' })}</button>
            <button class="al-btn al-btn-sm swpick-quick-btn" data-type="region" data-value="grey" onclick={() => palettePanel?.quickSelect('region', 'grey')}>{t('velocity.regionGrey', { range: '1–7' })}</button>
        </div>

        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:10px;margin-bottom:4px">
            <div class="al-swpick-strip" id="swpick-order"></div>
            <span class="al-dim" id="swpick-count" style="font-size:11px;white-space:nowrap">
                {t('velocity.swatchesNoneSelected')}
            </span>
        </div>
        <button class="al-link" id="swpick-clear">{t('velocity.clearAll')}</button>
    </div>

    <div id="palette-grid"></div>

    <div class="al-palette-info">
        <span class="al-dim" id="palette-count"></span>
        <span class="al-dim" id="hover-info" style="margin-left:auto"></span>
    </div>
</div>
