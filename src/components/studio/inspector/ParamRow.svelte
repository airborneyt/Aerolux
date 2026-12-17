<!-- src/components/studio/inspector/ParamRow.svelte -->
<!-- reset only for changed values; key button only on animatable params -->
<script>
import { t } from '../../../stores/locale.svelte.js';
let {
    label      = '',
    stacked    = false,
    isDefault  = true,
    animatable = false,
    animated   = false,
    keyState   = 'off',
    hint       = '',
    onreset    = () => {},
    onkey      = () => {},
    children,
    keys,
} = $props();

const KEY_TITLE = $derived({
    off: t('studio.paramRow.keyOff'),
    keyAtPlayhead: t('studio.paramRow.keyAtPlayhead'),
    animatedNoKeyHere: t('studio.paramRow.keyAnimatedNoKey'),
});
</script>

<div class="pr" class:stacked class:animated>
    <span class="pr-label" title={hint}>{label}</span>

    <div class="pr-control">{@render children?.()}</div>

    {#if !isDefault || animatable}<div class="pr-actions">
        {#if !isDefault}<button
            type="button"
            class="pr-tool pr-reset"
            onclick={onreset}
            aria-label={t('studio.paramRow.resetAria', { name: label })}
            title={t('studio.paramRow.resetTitle')}
        >
            <svg class="pr-reset-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 7V3m0 4h4M4.7 7A6.5 6.5 0 1 1 4 12"/></svg>
        </button>{/if}

        {#if animatable}
            <button
                type="button"
                class="pr-tool pr-key pr-key-{keyState}"
                onclick={onkey}
                aria-label={KEY_TITLE[keyState]}
                title={KEY_TITLE[keyState]}
            >
                <svg class="pr-key-icon" viewBox="0 0 20 20" aria-hidden="true">
                    <path d="m10 2.5 7 7.5-7 7.5L3 10l7-7.5Z" />
                    {#if keyState === 'animatedNoKeyHere'}<circle cx="10" cy="10" r="1.5" />{/if}
                </svg>
            </button>
        {/if}
    </div>{/if}

    {#if hint}<p class="pr-hint">{hint}</p>{/if}

    {#if animated && keys}
        <div class="pr-keys">{@render keys()}</div>
    {/if}
</div>

<style>
.pr {
    display:               grid;
    grid-template-columns: minmax(0, 1fr) minmax(112px, 132px) auto;
    column-gap:            var(--space-2);
    row-gap:               5px;
    align-items:           center;
    padding:               10px 0;
}
.pr + .pr { border-top: 1px solid color-mix(in srgb, var(--color-border) 65%, transparent); }

.pr-label {
    grid-column: 1;
    grid-row:    1;
    font-size:   var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    color:       var(--color-text);
    line-height: 1.35;
    overflow:    hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.pr-control {
    grid-column:     2;
    grid-row:        1;
    min-width:       0;
    display:         flex;
    align-items:     center;
    justify-content: flex-end;
}
.pr-actions { grid-column: 3; grid-row: 1; display: flex; justify-content: flex-end; gap: 2px; }

/* controls that need the full width sit on their own line */
.pr.stacked { grid-template-columns: minmax(0, 1fr) auto; padding-top: 12px; }
.pr.stacked .pr-label   { grid-column: 1; }
.pr.stacked .pr-actions { grid-column: 2; }
.pr.stacked .pr-control { grid-column: 1 / 3; grid-row: 2; width: 100%; justify-content: stretch; }
.pr.stacked .pr-control > :global(*) { width: 100%; }

.pr-hint {
    grid-column: 1 / -1;
    grid-row:    2;
    font-size:   var(--font-size-xs);
    line-height: var(--line-height-base);
    color:       var(--color-text-dim);
}
.pr.stacked .pr-hint { grid-row: 3; }
.pr-keys { grid-column: 1 / -1; grid-row: 3; min-width: 0; }
.pr.stacked .pr-keys { grid-row: 4; }

/* row tools stay quiet until the row is engaged */
.pr-tool {
    width:           24px;
    height:          24px;
    padding:         0;
    display:         inline-flex;
    align-items:     center;
    justify-content: center;
    background:      transparent;
    border:          1px solid transparent;
    border-radius:   var(--radius-sm);
    color:           var(--color-text-dim);
    font:            inherit;
    font-size:       var(--font-size-sm);
    line-height:     1;
    cursor:          pointer;
    opacity:         0.55;
    transition:      opacity var(--duration-fast) var(--ease-smooth),
                     background var(--duration-fast) var(--ease-smooth),
                     border-color var(--duration-fast) var(--ease-smooth),
                     color var(--duration-fast) var(--ease-smooth);
}
.pr:hover .pr-tool,
.pr:focus-within .pr-tool { opacity: 1; }
.pr-tool:hover:not(:disabled) {
    color:        var(--color-text);
    background:   var(--color-surface-2);
    border-color: var(--color-border-bright);
}
.pr-tool:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.pr-reset-icon,
.pr-key-icon {
    width:        13px;
    height:       13px;
    fill:         none;
    stroke:       currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
}
.pr-key-keyAtPlayhead .pr-key-icon path { fill: currentColor; }
.pr-key-animatedNoKeyHere .pr-key-icon circle { fill: currentColor; stroke: none; }

.pr-key { border-color: var(--color-border); }
.pr-key-animatedNoKeyHere {
    color:        var(--color-accent-text);
    background:   var(--color-accent-subtle);
    border-color: var(--color-accent-border);
    opacity:      1;
}
.pr-key-keyAtPlayhead {
    color:        var(--color-text-inverse);
    background:   var(--color-accent);
    border-color: var(--color-accent);
    opacity:      1;
}

/* a thin accent rail marks automated parameters */
.pr.animated::before {
    content:       '';
    position:      absolute;
    left:          calc(-1 * var(--space-3));
    top:           10px;
    bottom:        10px;
    width:         2px;
    border-radius: var(--radius-full);
    background:    var(--color-accent);
    box-shadow:    var(--glow-accent);
}
.pr { position: relative; }

/* When the inspector is dragged narrow, put the control on its own line rather than truncating the parameter name */
@container (max-width: 318px) {
    .pr { grid-template-columns: minmax(0, 1fr) auto; }
    .pr .pr-control {
        grid-column:     1 / 3;
        grid-row:        2;
        width:           100%;
        justify-content: stretch;
    }
    .pr .pr-control > :global(*) { width: 100%; }
    .pr .pr-actions { grid-column: 2; grid-row: 1; }
    .pr .pr-hint    { grid-row: 3; }
    .pr .pr-keys    { grid-row: 4; }
}
</style>
