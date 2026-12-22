<!-- src/components/docs/MarkdownDocument.svelte -->
<script>
import { onDestroy } from 'svelte';
import { resolveDocHref, docHref } from '../../lib/aerolux/docs/markdown.js';
import { t } from '../../stores/locale.svelte.js';

let { blocks = [], docPath = '', docExists = () => true, onNavigate, onPreview, onPreviewEnd } = $props();

let copiedBlock = $state(-1);
let copyTimer = 0;

$effect(() => {
    blocks;
    copiedBlock = -1;
});

onDestroy(() => clearTimeout(copyTimer));

async function copyCode(index, text) {
    try {
        await navigator.clipboard.writeText(text);
        copiedBlock = index;
        clearTimeout(copyTimer);
        copyTimer = window.setTimeout(() => { copiedBlock = -1; }, 1600);
    } catch {
        copiedBlock = -1;
    }
}

function linkTitle(target, title) {
    if (title) return title;
    return target.kind === 'external' ? t('docs.openExternal') : undefined;
}
</script>

{#snippet inline(nodes)}
    {#each nodes as node, i (i)}
        {#if node.type === 'text'}
            {node.value}
        {:else if node.type === 'code'}
            <code class="md-code-inline">{node.value}</code>
        {:else if node.type === 'strong'}
            <strong>{@render inline(node.children)}</strong>
        {:else if node.type === 'em'}
            <em>{@render inline(node.children)}</em>
        {:else if node.type === 'del'}
            <del>{@render inline(node.children)}</del>
        {:else if node.type === 'link'}
            {@const target = resolveDocHref(docPath, node.href)}
            {#if target.kind === 'invalid' || (target.kind === 'doc' && !docExists(target.path))}
                <span class="md-link is-disabled" title={t('docs.linkUnavailable')}>{@render inline(node.children)}</span>
            {:else}
                {@const href = target.kind === 'external' ? node.href : docHref(target.path, target.anchor)}
                <a
                    class="md-link"
                    class:is-external={target.kind === 'external'}
                    href={href}
                    title={linkTitle(target, node.title)}
                    onclick={(event) => { event.preventDefault(); onNavigate?.(target, event); }}
                    onmouseenter={(event) => onPreview?.(target, event.currentTarget)}
                    onmouseleave={() => onPreviewEnd?.()}
                    onfocus={(event) => onPreview?.(target, event.currentTarget)}
                    onblur={() => onPreviewEnd?.()}
                >
                    {@render inline(node.children)}{#if target.kind === 'external'}<span class="md-external-mark" aria-hidden="true">↗</span>{/if}
                </a>
            {/if}
        {:else if node.type === 'image'}
            <img class="md-image" src={node.href} alt={node.alt} title={node.title ?? undefined} loading="lazy" />
        {/if}
    {/each}
{/snippet}

{#snippet view(list)}
    {#each list as block, i (i)}
        {#if block.type === 'heading'}
            <svelte:element
                this={`h${block.level}`}
                id={`heading-${block.anchor}`}
                data-heading-anchor={block.anchor}
                class="md-heading"
                class:md-h1={block.level === 1}
            >{@render inline(block.inline)}</svelte:element>
        {:else if block.type === 'paragraph'}
            <p>{@render inline(block.inline)}</p>
        {:else if block.type === 'list'}
            <svelte:element
                this={block.ordered ? 'ol' : 'ul'}
                start={block.ordered ? block.start : undefined}
                class:md-task-list={block.items.some(item => item.checked !== null)}
            >
                {#each block.items as item, j (j)}
                    <li class:md-task-item={item.checked !== null}>
                        {#if item.checked !== null}
                            <input type="checkbox" checked={item.checked} disabled tabindex="-1" aria-hidden="true" />
                        {/if}
                        {@render view(item.blocks)}
                    </li>
                {/each}
            </svelte:element>
        {:else if block.type === 'code'}
            <div class="md-code-block">
                <div class="md-code-head">
                    <span class="md-code-lang">{block.language || 'text'}</span>
                    <button
                        type="button"
                        class="md-copy"
                        onclick={() => copyCode(i, block.text)}
                    >{copiedBlock === i ? t('docs.codeCopied') : t('docs.copyCode')}</button>
                </div>
                <pre><code>{block.text}</code></pre>
            </div>
        {:else if block.type === 'table'}
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <div class="md-table-wrap" tabindex="0" role="region" aria-label={t('docs.scrollableTable')}>
                <table>
                    <thead>
                        <tr>
                            {#each block.headers as cell, j (j)}
                                <th style="text-align: {block.align?.[j] ?? 'left'}">{@render inline(cell)}</th>
                            {/each}
                        </tr>
                    </thead>
                    <tbody>
                        {#each block.rows as row, j (j)}
                            <tr>
                                {#each row as cell, k (k)}
                                    <td style="text-align: {block.align?.[k] ?? 'left'}">{@render inline(cell)}</td>
                                {/each}
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        {:else if block.type === 'quote'}
            <blockquote>{@render view(block.blocks)}</blockquote>
        {:else if block.type === 'hr'}
            <hr />
        {/if}
    {/each}
{/snippet}

<div class="md-body">
    {@render view(blocks)}
</div>

<style>
.md-body {
    user-select: text;
    -webkit-user-select: text;
    font-size: calc(14px * var(--docs-font-scale, 1));
    line-height: 1.72;
    color: var(--color-text);
    overflow-wrap: anywhere;
}
.md-body :global(*) {
    user-select: text;
    -webkit-user-select: text;
}
.md-body :global(button) { user-select: none; -webkit-user-select: none; }

.md-body :global(p) { margin: 0 0 1em; max-width: 72ch; }
.md-body :global(p:last-child) { margin-bottom: 0; }

.md-heading {
    position: relative;
    margin: 1.9em 0 0.55em;
    line-height: 1.24;
    letter-spacing: -0.015em;
    color: var(--color-text);
    scroll-margin-top: 92px;
}
.md-heading:first-child { margin-top: 0; }
h2.md-heading {
    margin-top: 2.1em;
    padding-top: 1.1em;
    border-top: 1px solid var(--color-border);
    font-size: calc(20px * var(--docs-font-scale, 1));
    font-weight: var(--font-weight-bold);
}
h3.md-heading { font-size: calc(16px * var(--docs-font-scale, 1)); font-weight: var(--font-weight-semibold); }
h4.md-heading { font-size: calc(14px * var(--docs-font-scale, 1)); font-weight: var(--font-weight-semibold); }
h5.md-heading, h6.md-heading {
    font-size: calc(11px * var(--docs-font-scale, 1));
    font-weight: var(--font-weight-bold);
    text-transform: uppercase;
    letter-spacing: 0.09em;
    color: var(--color-text-secondary);
}
h2.md-heading:first-child, h3.md-heading:first-child { margin-top: 0; padding-top: 0; border-top: 0; }

.md-body :global(strong) { font-weight: var(--font-weight-semibold); color: var(--color-text); }
.md-body :global(em) { font-style: italic; }
.md-body :global(del) { color: var(--color-text-dim); }

.md-link {
    color: var(--color-accent-text);
    text-decoration: underline;
    text-decoration-color: var(--color-accent-border);
    text-decoration-thickness: 1px;
    text-underline-offset: 2px;
    border-radius: 3px;
    transition: color var(--duration-fast) var(--ease-smooth),
                background var(--duration-fast) var(--ease-smooth),
                text-decoration-color var(--duration-fast) var(--ease-smooth);
}
.md-link:hover { color: var(--color-text); background: var(--color-accent-subtle); text-decoration-color: var(--color-accent); }
.md-link:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.md-link.is-disabled { color: var(--color-text-dim); text-decoration: none; cursor: not-allowed; }
.md-external-mark { display: inline-block; margin-left: 2px; font-size: 0.85em; color: var(--color-text-dim); }
.md-link:hover .md-external-mark { color: var(--color-accent-text); }

.md-code-inline {
    padding: 1px 5px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xs);
    background: var(--color-surface-2);
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: 0.88em;
    white-space: break-spaces;
}

.md-body :global(ul), .md-body :global(ol) {
    margin: 0 0 1em;
    padding-left: 1.45em;
    max-width: 72ch;
}
.md-body :global(ul) { list-style: disc outside; }
.md-body :global(ol) { list-style: decimal outside; }
.md-body :global(ul ul) { list-style-type: circle; }
.md-body :global(ul ul ul) { list-style-type: square; }
.md-body :global(li) { margin: 0.32em 0; }
.md-body :global(li > p) { margin: 0; }
.md-body :global(li > ul), .md-body :global(li > ol) { margin: 0.35em 0 0.15em; }
.md-body :global(ul ul), .md-body :global(ol ol), .md-body :global(ul ol), .md-body :global(ol ul) {
    margin-bottom: 0.2em;
}
.md-body :global(li::marker) { color: var(--color-accent-text); }

.md-body :global(li).md-task-item { display: flex; align-items: flex-start; gap: 8px; list-style: none; }
.md-task-item > input { margin-top: 0.32em; accent-color: var(--color-accent); }
.md-task-item > p { flex: 1; }

.md-body :global(blockquote) {
    margin: 0 0 1em;
    padding: 10px 14px;
    border-left: 2px solid var(--color-accent-border);
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
    background: var(--color-surface-0);
    color: var(--color-text-secondary);
}
.md-body :global(blockquote p:last-child) { margin-bottom: 0; }

.md-body :global(hr) {
    border: 0;
    border-top: 1px solid var(--color-border);
    margin: 1.8em 0;
}

.md-image {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 1em 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
}

.md-code-block {
    margin: 0 0 1.15em;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-mono-bg);
    overflow: hidden;
}
.md-code-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: 5px 8px 5px 12px;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface-0);
}
.md-code-lang {
    font-size: 10px;
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.09em;
    text-transform: uppercase;
    color: var(--color-text-dim);
}
.md-copy {
    border: 1px solid transparent;
    border-radius: var(--radius-xs);
    padding: 2px 7px;
    background: transparent;
    color: var(--color-text-dim);
    font: inherit;
    font-size: 10px;
    cursor: pointer;
    transition: color var(--duration-fast) var(--ease-smooth),
                background var(--duration-fast) var(--ease-smooth),
                border-color var(--duration-fast) var(--ease-smooth);
}
.md-copy:hover { background: var(--color-surface-2); border-color: var(--color-border); color: var(--color-text); }
.md-copy:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.md-code-block pre {
    margin: 0;
    padding: 12px 14px;
    overflow: auto;
    color: var(--color-text);
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: calc(11.5px * var(--docs-font-scale, 1));
    line-height: 1.6;
    tab-size: 4;
}
.md-code-block code { white-space: pre; }

.md-table-wrap {
    margin: 0 0 1.2em;
    overflow-x: auto;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
}
.md-table-wrap:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.md-body :global(table) {
    width: 100%;
    border-collapse: collapse;
    font-size: calc(12px * var(--docs-font-scale, 1));
    line-height: 1.5;
}
.md-body :global(th), .md-body :global(td) {
    padding: 7px 10px;
    border-bottom: 1px solid var(--color-border);
    text-align: left;
    vertical-align: top;
    overflow-wrap: anywhere;
}
.md-body :global(th) {
    background: var(--color-surface-1);
    font-weight: var(--font-weight-semibold);
    color: var(--color-text);
    white-space: nowrap;
}
.md-body :global(tr:last-child td) { border-bottom: 0; }
.md-body :global(tbody tr:hover) { background: var(--color-surface-0); }

@media (max-width: 640px) {
    .md-body { font-size: calc(13.5px * var(--docs-font-scale, 1)); line-height: 1.68; }
    h2.md-heading { font-size: calc(18px * var(--docs-font-scale, 1)); }
    h3.md-heading { font-size: calc(15px * var(--docs-font-scale, 1)); }
    .md-body :global(table) { font-size: calc(11.5px * var(--docs-font-scale, 1)); }
    .md-body :global(th), .md-body :global(td) { padding: 6px 8px; }
}
</style>
