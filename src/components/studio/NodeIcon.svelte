<!-- src/components/studio/NodeIcon.svelte -->
<script>
import { nodeIconPaths } from '../../lib/aerolux/kinetic/nodeIcons.js';

let {
    icon = '',
    size = 16,
    strokeWidth = 1.7,
    x = undefined,
    y = undefined,
    paint = null,
    gradient = null,
    class: className = '',
} = $props();

const gradientId = $props.id();
const paths = $derived(nodeIconPaths(icon));
const hasGradient = $derived(Array.isArray(gradient) && gradient.length > 0);
const strokePaint = $derived(hasGradient ? `url(#${gradientId})` : (paint ?? 'currentColor'));
</script>

<svg
    class="node-icon {className}"
    width={size}
    height={size}
    {x}
    {y}
    viewBox="0 0 24 24"
    fill="none"
    stroke={strokePaint}
    stroke-width={strokeWidth}
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
>
    {#if hasGradient}
        <defs>
            <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="24" y2="0">
                {#each gradient as stop, i}
                    <stop offset={`${(i / Math.max(gradient.length - 1, 1)) * 100}%`} stop-color={stop} />
                {/each}
            </linearGradient>
        </defs>
    {/if}
    {#each paths as item}
        {#if typeof item === 'string'}
            <path d={item} />
        {:else}
            <path d={item.d} fill={strokePaint} stroke="none" />
        {/if}
    {/each}
</svg>
