<!-- src/components/studio/controls/Segmented.svelte -->
<script>
import { t } from '../../../stores/locale.svelte.js';
let {
    options = [],
    value = null,
    onchange = () => {},
    label = '',
    ariaLabel = '',
    hint = '',
    size = 'md',
} = $props();

let track = $state(null);
let buttons = [];          // element refs, only read inside effects
let armed = $state(false); // transitions switch on after the first placement
let ind = $state({ left: 0, right: 0, lead: 'right', ready: false });
let lastIndex = -1;
let hasPlaced = false;

const activeIndex = $derived(options.findIndex(o => o.value === value));

function place() {
    const i = activeIndex;
    const btn = buttons[i];
    if (!track || !btn || i < 0) return;
    const left = btn.offsetLeft;
    const right = track.clientWidth - (btn.offsetLeft + btn.offsetWidth);
    const lead = lastIndex < 0 || i >= lastIndex ? 'right' : 'left';
    lastIndex = i;
    ind = { left, right, lead, ready: true };
    if (!hasPlaced) {
        hasPlaced = true;
        // one frame later, so the first placement snaps instead of sliding in from the edge
        requestAnimationFrame(() => { armed = true; });
    }
}

$effect(() => {
    void activeIndex;
    void options;
    place();
});

$effect(() => {
    if (!track) return;
    const ro = new ResizeObserver(() => place());
    ro.observe(track);
    return () => ro.disconnect();
});
</script>

<div class="seg-wrap">
    {#if label}<span class="seg-label">{label}</span>{/if}
    <div
        class="seg seg-{size} lead-{ind.lead} {armed ? 'armed' : ''}"
        role="group"
        aria-label={ariaLabel || label || t('studio.control.options')}
        bind:this={track}
    >
        <span
            class="seg-ind"
            aria-hidden="true"
            style="left:{ind.left}px; right:{ind.right}px; opacity:{ind.ready ? 1 : 0}"
        ></span>
        {#each options as opt, i (opt.value)}
            <button
                type="button"
                class="seg-btn {opt.value === value ? 'on' : ''}"
                bind:this={buttons[i]}
                aria-pressed={opt.value === value}
                disabled={opt.disabled}
                title={opt.titleKey ? t(opt.titleKey) : (opt.title ?? (opt.labelKey ? t(opt.labelKey) : opt.label))}
                onclick={() => onchange(opt.value)}
            >
                {#if opt.icon}<span class="seg-icon" aria-hidden="true">{opt.icon}</span>{/if}
                <span class="seg-text">{opt.labelKey ? t(opt.labelKey) : opt.label}</span>
            </button>
        {/each}
    </div>
    {#if hint}<p class="seg-hint">{hint}</p>{/if}
</div>

<style>
.seg-wrap {
    display:        flex;
    flex-direction: column;
    gap:            4px;
    min-width:      0;
}
.seg-label {
    font-size:      var(--font-size-2xs);
    line-height:    1.2;
    letter-spacing: 0.01em;
    color:          var(--color-text-secondary);
    white-space:    nowrap;
}

.seg {
    position:          relative;
    display:           grid;
    grid-auto-flow:    column;
    grid-auto-columns: minmax(0, 1fr);
    padding:           3px;
    border-radius:     var(--radius-full);
    background:        var(--color-surface-0);
    border:            1px solid var(--color-border);
    box-shadow:        inset 0 1px 2px rgba(0, 0, 0, 0.18);
}

.seg-md .seg-btn { height: 26px; font-size: var(--font-size-xs); }
.seg-sm .seg-btn { height: 22px; font-size: var(--font-size-2xs); }

.seg-btn {
    position:       relative;
    z-index:        1;
    display:        inline-flex;
    align-items:    center;
    justify-content: center;
    gap:            5px;
    min-width:      0;
    padding:        0 10px;
    border:         0;
    border-radius:  var(--radius-full);
    background:     transparent;
    color:          var(--color-text-secondary);
    font:           inherit;
    font-weight:    var(--font-weight-medium);
    white-space:    nowrap;
    overflow:       hidden;
    cursor:         pointer;
    transition:     color var(--duration-fast) var(--ease-smooth);
}
.seg-text {
    min-width:     0;
    overflow:      hidden;
    text-overflow: ellipsis;
}
.seg-btn:hover:not(:disabled):not(.on) { color: var(--color-text); }
.seg-btn.on { color: var(--color-text); font-weight: var(--font-weight-semibold); }
.seg-btn:focus-visible { outline: none; box-shadow: 0 0 0 2px var(--color-accent-glow); }
.seg-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.seg-icon { font-size: 13px; line-height: 1; }

.seg-ind {
    position:      absolute;
    top:           3px;
    bottom:        3px;
    z-index:       0;
    border-radius: var(--radius-full);
    background:    var(--color-surface-2);
    border:        1px solid var(--color-border-bright);
    box-shadow:    var(--shadow-btn);
    pointer-events: none;
}

/* stretch: the leading edge arrives first, the trailing edge catches up */
.seg.armed .seg-ind { transition: left 260ms var(--ease-smooth), right 260ms var(--ease-smooth); }
.seg.armed.lead-right .seg-ind { transition: right 150ms var(--ease-out), left 280ms var(--ease-smooth); }
.seg.armed.lead-left .seg-ind  { transition: left 150ms var(--ease-out), right 280ms var(--ease-smooth); }

.seg-hint {
    margin:      0;
    font-size:   var(--font-size-2xs);
    line-height: var(--line-height-base);
    color:       var(--color-text-secondary);
}

@media (prefers-reduced-motion: reduce) {
    .seg.armed .seg-ind,
    .seg.armed.lead-right .seg-ind,
    .seg.armed.lead-left .seg-ind { transition: none; }
}
</style>
