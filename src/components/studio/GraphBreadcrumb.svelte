<!-- src/components/studio/GraphBreadcrumb.svelte -->
<script>
import { kinetic, goToBreadcrumb, breadcrumbLabels } from '../../stores/kinetic.svelte.js';

const labels = $derived(breadcrumbLabels());
</script>

{#if kinetic.graphPath.length > 0}
<div class="gb-wrap">
    {#each labels as label, i}
        {@const isActive = i === labels.length - 1}
        {#if isActive}
            <span class="gb-crumb active" aria-current="location">{label}</span>
        {:else}
            <button type="button" class="gb-crumb" onclick={() => goToBreadcrumb(i)}>{label}</button>
        {/if}
        {#if !isActive}<span class="gb-sep" aria-hidden="true">›</span>{/if}
    {/each}
</div>
{/if}

<style>
.gb-wrap  { display:flex; align-items:center; gap:4px; padding:4px 10px; font-size:11px; }
.gb-crumb {
    background:transparent; border:none; color:var(--color-text-dim);
    font-size:11px; font-family:inherit; cursor:pointer; padding:2px 4px;
    border-radius:var(--radius-xs);
}
.gb-crumb:hover  { background:var(--color-surface-2); color:var(--color-text-secondary); }
.gb-crumb.active { color:var(--color-accent-text); font-weight:600; cursor:default; padding:2px 4px; border-radius:var(--radius-xs); }
.gb-crumb.active:hover { background:transparent; }
.gb-sep   { color:var(--color-text-dim); font-size:10px; }
</style>