<!-- src/components/docs/DocsTree.svelte -->
<script>
import { t } from '../../stores/locale.svelte.js';

let {
    nodes = [],
    activePath = null,
    openGroups = {},
    onToggle = () => {},
    onOpen = () => {},
} = $props();

function label(node) {
    return node.titleKey ? t(node.titleKey) : node.title;
}

function follow(event, path) {
    event.preventDefault();
    onOpen(path);
}
</script>

<nav class="docs-tree" aria-label={t('docs.navigation')}>
    <ul class="docs-tree-list">
        {@render items(nodes, 0)}
    </ul>
</nav>

{#snippet items(list, level)}
    {#each list as node (node.id)}
        {#if node.type === 'group'}
            {@const open = !!openGroups[node.id]}
            <li class="docs-tree-group">
                <button
                    type="button"
                    class="docs-tree-group-btn"
                    aria-expanded={open}
                    onclick={() => onToggle(node.id)}
                >
                    <span class="docs-tree-chevron" class:open aria-hidden="true">›</span>
                    <span class="docs-tree-label">{label(node)}</span>
                    <span class="docs-tree-count">{node.count}</span>
                </button>
                {#if open}
                    <div class="docs-tree-children">
                        <ul>
                            {#if node.path}
                                <li>
                                    <a
                                        class="docs-tree-link docs-tree-overview"
                                        class:active={node.path === activePath}
                                        aria-current={node.path === activePath ? 'page' : undefined}
                                        href={`#${node.path}`}
                                        onclick={(event) => follow(event, node.path)}
                                    >{t('docs.overview')}</a>
                                </li>
                            {/if}
                            {@render items(node.children, level + 1)}
                        </ul>
                    </div>
                {/if}
            </li>
        {:else}
            <li>
                <a
                    class="docs-tree-link"
                    class:active={node.path === activePath}
                    aria-current={node.path === activePath ? 'page' : undefined}
                    href={`#${node.path}`}
                    onclick={(event) => follow(event, node.path)}
                >
                    <span class="docs-tree-label">{node.title}</span>
                    {#if node.nodeId}<span class="docs-tree-nodeid">{node.nodeId}</span>{/if}
                </a>
            </li>
        {/if}
    {/each}
{/snippet}

<style>
.docs-tree-list {
    list-style: none;
    margin: 0;
    padding: 0;
}
.docs-tree-children ul {
    padding-left: 10px;
}
.docs-tree-children {
    margin-left: 9px;
    border-left: 1px solid var(--color-border);
}
.docs-tree-group { margin: 1px 0; }

.docs-tree-group-btn,
.docs-tree-link {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: 28px;
    padding: 4px 7px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 12px;
    line-height: 1.35;
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth),
                border-color var(--duration-fast) var(--ease-smooth),
                color var(--duration-fast) var(--ease-smooth);
}

.docs-tree-group-btn:hover,
.docs-tree-link:hover {
    background: var(--color-surface-1);
    color: var(--color-text);
}
.docs-tree-group-btn:focus-visible,
.docs-tree-link:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 1px;
}

.docs-tree-chevron {
    flex: 0 0 auto;
    width: 10px;
    color: var(--color-text-dim);
    font-size: 13px;
    line-height: 1;
    transform: rotate(0deg);
    transition: transform var(--duration-fast) var(--ease-smooth),
                color var(--duration-fast) var(--ease-smooth);
}
.docs-tree-chevron.open { transform: rotate(90deg); }
.docs-tree-group-btn:hover .docs-tree-chevron { color: var(--color-text-secondary); }

.docs-tree-label {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
}
.docs-tree-group-btn .docs-tree-label {
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.005em;
}
.docs-tree-count {
    flex: 0 0 auto;
    min-width: 18px;
    padding: 0 4px;
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
    color: var(--color-text-dim);
    font-size: 9px;
    font-variant-numeric: tabular-nums;
    line-height: 16px;
    text-align: center;
}
.docs-tree-nodeid {
    flex: 0 0 auto;
    max-width: 46%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text-dim);
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: 9px;
}

.docs-tree-link.active {
    background: var(--color-accent-subtle);
    border-color: var(--color-accent-border);
    color: var(--color-accent-text);
    font-weight: var(--font-weight-semibold);
}
.docs-tree-link.active .docs-tree-nodeid { color: var(--color-accent-text); opacity: 0.72; }
.docs-tree-overview { color: var(--color-text-dim); font-size: 11px; }
.docs-tree-overview.active { color: var(--color-accent-text); }

@media (prefers-reduced-motion: reduce) {
    .docs-tree-chevron { transition: none; }
}
</style>
