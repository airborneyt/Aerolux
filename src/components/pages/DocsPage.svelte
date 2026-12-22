<!-- src/components/pages/DocsPage.svelte -->
<script>
import { onMount, onDestroy, tick, untrack } from 'svelte';
import { openUrl } from '@tauri-apps/plugin-opener';
import { setDiscordContext } from '../../lib/aerolux/discord.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { router, navigate } from '../../stores/router.svelte.js';
import { settings } from '../../stores/settings.svelte.js';
import { t } from '../../stores/locale.svelte.js';
import { getDocument, getDocumentSections, knowledgeVersion, loadCorpus, loadedCorpus } from '../../lib/aerolux/airbot/knowledge/retrieval.js';
import sidebarManifest from '../../lib/aerolux/airbot/knowledge/docs-navigation.js';
import { docSlugify } from '../../lib/aerolux/airbot/knowledge/docViewer.js';
import { parseDocument, parseDocSubPath } from '../../lib/aerolux/docs/markdown.js';
import {
    prepareDocsNavigation, flattenDocs, findDocNode, resolveDocPath,
    buildSearchIndex, searchDocs,
} from '../../lib/aerolux/docs/navigation.js';
import DocsTree from '../docs/DocsTree.svelte';
import MarkdownDocument from '../docs/MarkdownDocument.svelte';

let corpusReady = $state(false);
let corpusLoading = $state(false);
const version = $derived(knowledgeVersion());
const groups = prepareDocsNavigation(sidebarManifest);

async function ensureCorpus() {
    if (corpusReady || corpusLoading) return;
    corpusLoading = true;
    try {
        await loadCorpus();
        corpusReady = true;
    } catch {
        showToast(t('docs.linkUnavailable'), 'warning', 2600);
    } finally {
        corpusLoading = false;
    }
}
const orderedDocs = $derived(flattenDocs(groups));
const searchIndex = $derived(corpusReady ? buildSearchIndex() : []);
const previewIndex = $derived(new Map(searchIndex.map(entry => [entry.path, entry])));

let query = $state('');
let openGroups = $state({});
let rootEl = $state(null);
let searchEl = $state(null);
let articleEl = $state(null);
let activeHeading = $state(null);
const fontSizes = [80, 90, 100, 110, 125, 150, 175, 200];
const fontSizeKey = 'aerolux.docs.fontSize';
let fontSize = $state(100);

function changeFontSize(direction) {
    const index = fontSizes.indexOf(fontSize);
    fontSize = fontSizes[Math.min(fontSizes.length - 1, Math.max(0, index + direction))];
    try { localStorage.setItem(fontSizeKey, String(fontSize)); } catch {}
}

function resetFontSize() {
    fontSize = 100;
    try { localStorage.setItem(fontSizeKey, '100'); } catch {}
}
let observer = null;
let lastDocPath = null;

const route = $derived(parseDocSubPath(router.page === 'docs' ? router.subPath : null));
const activePath = $derived(resolveDocPath(route.path, corpusReady ? loadedCorpus() : null));
const anchor = $derived(route.anchor);
const doc = $derived(getDocument(activePath, corpusReady ? loadedCorpus() : null));
const parsed = $derived(doc ? parseDocument(doc.markdown) : null);
const blocks = $derived(parsed?.blocks ?? []);
const title = $derived(parsed?.title || doc?.title || '');
const outline = $derived(parsed?.outline ?? []);
const entry = $derived(findDocNode(groups, activePath));
const results = $derived(query.trim() ? searchDocs(query, searchIndex) : []);

const activeIndex = $derived(orderedDocs.findIndex(item => item.path === activePath));
const previous = $derived(activeIndex > 0 ? orderedDocs[activeIndex - 1] : null);
const next = $derived(activeIndex >= 0 && activeIndex < orderedDocs.length - 1 ? orderedDocs[activeIndex + 1] : null);

let preview = $state({
    open: false,
    x: 0,
    y: 0,
    above: false,
    title: '',
    category: '',
    section: null,
    excerpt: '',
    path: '',
});
let previewTimer = 0;

function motionOff() {
    return settings.motion.tier === 'motion-none'
        || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function openDoc(path, targetAnchor = null) {
    if (!String(path ?? '').trim()) return;
    const normalized = resolveDocPath(path);
    query = '';
    hidePreview();

    const nextPath = targetAnchor
        ? `${normalized}#${encodeURIComponent(targetAnchor)}`
        : normalized;

    if (normalized === activePath && (!targetAnchor || targetAnchor === anchor)) {
        if (targetAnchor) scrollToHeading(targetAnchor, true);
        else scrollToTop(true);
        return;
    }
    navigate('docs', null, nextPath);
}

function docExists(path) {
    return orderedDocs.some(item => item.path === path);
}

function handleLink(target) {
    if (!target) return;
    if (target.kind === 'external') {
        openExternal(target.href);
        return;
    }
    if (target.kind === 'invalid') {
        showToast(t('docs.linkUnavailable'), 'warning', 2400);
        return;
    }
    if (!docExists(target.path)) {
        showToast(t('docs.linkUnavailable'), 'warning', 2600);
        return;
    }
    openDoc(target.path, target.anchor);
}

async function openExternal(href) {
    try {
        await openUrl(href);
    } catch {
        window.open(href, '_blank', 'noopener,noreferrer');
    }
}

async function copyLink() {
    const value = `https://github.com/airborneyt/Aerolux/tree/main/docs/${activePath}${anchor ? `#${anchor}` : ''}`;
    try {
        await navigator.clipboard.writeText(value);
        showToast(t('docs.linkCopied'), 'success', 1800);
    } catch {
        showToast(t('docs.copyFailed'), 'error', 2200);
    }
}

function clearSearch() {
    query = '';
    searchEl?.focus();
}

function onSearchKeydown(event) {
    if (event.key === 'Enter' && results.length) {
        event.preventDefault();
        openDoc(results[0].path);
    } else if (event.key === 'Escape') {
        event.preventDefault();
        clearSearch();
    }
}

function scrollToTop(smooth = false) {
    const scroller = rootEl?.closest('.al-page-swap');
    if (!scroller) return;
    scroller.scrollTo({ top: 0, behavior: smooth && !motionOff() ? 'smooth' : 'auto' });
}

function scrollToHeading(value, smooth = false) {
    if (!value || !articleEl) return;
    const candidates = [String(value), docSlugify(String(value))];
    let target = null;
    for (const candidate of candidates) {
        const safe = candidate.replace(/["\\]/g, '\\$&');
        target = articleEl.querySelector(`[data-heading-anchor="${safe}"]`);
        if (target) break;
    }
    if (!target) return;
    target.scrollIntoView({
        block: 'start',
        behavior: smooth && !motionOff() ? 'smooth' : 'auto',
    });
}

function setupOutlineObserver() {
    observer?.disconnect();
    observer = null;
    if (!articleEl || typeof IntersectionObserver === 'undefined') return;
    const headings = articleEl.querySelectorAll('[data-heading-anchor]');
    if (!headings.length) return;
    const scroller = rootEl?.closest('.al-page-swap') ?? null;
    observer = new IntersectionObserver(entries => {
        const visible = entries
            .filter(item => item.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length) activeHeading = visible[0].target.getAttribute('data-heading-anchor');
    }, {
        root: scroller,
        rootMargin: '-84px 0px -68% 0px',
        threshold: [0, 1],
    });
    for (const heading of headings) observer.observe(heading);
}

function schedulePreview(target, element) {
    clearTimeout(previewTimer);
    if (!target || target.kind === 'external' || target.kind === 'invalid') return;
    previewTimer = window.setTimeout(() => showPreview(target, element), 110);
}

function showPreview(target, element) {
    if (!element?.isConnected) return;
    const targetDoc = getDocument(target.path);
    if (!targetDoc) return;

    const meta = previewIndex.get(target.path);
    let section = null;
    if (target.anchor) {
        const slug = docSlugify(String(target.anchor));
        const sections = getDocumentSections(target.path);
        section = sections.find(item => {
            const id = String(item.id);
            return id.endsWith(`#${target.anchor}`) || id.endsWith(`#${slug}`);
        }) ?? null;
    }

    const rect = element.getBoundingClientRect();
    const width = Math.min(332, window.innerWidth - 24);
    const estimatedHeight = 164;
    const x = Math.min(Math.max(rect.left, 12), Math.max(12, window.innerWidth - width - 12));
    let above = false;
    let y = rect.bottom + 8;
    if (y + estimatedHeight > window.innerHeight - 12) {
        above = true;
        y = Math.max(12, rect.top - estimatedHeight - 8);
    }

    preview = {
        open: true,
        x,
        y,
        above,
        title: targetDoc.title,
        category: targetDoc.category,
        section: section?.heading ?? (target.anchor ? target.anchor.replace(/-/g, ' ') : null),
        excerpt: section?.plain
            ? section.plain.replace(/\s+/g, ' ').trim().slice(0, 190)
            : (meta?.excerpt ?? ''),
        path: targetDoc.path,
    };
}

function hidePreview() {
    clearTimeout(previewTimer);
    if (preview.open) preview.open = false;
}

function toggleGroup(id) {
    openGroups[id] = !openGroups[id];
}

function isTyping(target) {
    return target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
}

function onWindowKeydown(event) {
    if (event.key === '/' && !isTyping(event.target)
        && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        searchEl?.focus();
    }
}

$effect(() => {
    if (route.path !== 'index.md') untrack(() => { void ensureCorpus(); });
});

$effect(() => {
    const item = entry?.node;
    if (!item) return;
    for (const id of item.ancestors ?? []) openGroups[id] = true;
    if (item.type === 'group') openGroups[item.id] = true;
});

$effect(() => {
    const path = doc?.path ?? null;
    const targetAnchor = anchor;
    blocks.length;
    tick().then(() => {
        if (!rootEl) return;
        const changed = path !== lastDocPath;
        if (changed) {
            lastDocPath = path;
            activeHeading = null;
            const scroller = rootEl.closest('.al-page-swap');
            scroller?.scrollTo({ top: 0, behavior: 'auto' });
        }
        if (targetAnchor) scrollToHeading(targetAnchor, !changed);
        setupOutlineObserver();
    }).catch(() => {});
});

onMount(() => {
    try {
        const savedSize = Number(localStorage.getItem(fontSizeKey));
        if (fontSizes.includes(savedSize)) fontSize = savedSize;
    } catch {}
    setDiscordContext('ambience');
    window.addEventListener('keydown', onWindowKeydown);
    window.addEventListener('scroll', hidePreview, true);
    return () => {
        window.removeEventListener('keydown', onWindowKeydown);
        window.removeEventListener('scroll', hidePreview, true);
    };
});

onDestroy(() => {
    observer?.disconnect();
    clearTimeout(previewTimer);
});
</script>

<div class="docs-shell" bind:this={rootEl} style:--docs-font-scale={fontSize / 100}>
    <header class="al-header docs-header">
        <div class="al-header-brand">
            <span class="al-logo-text">Lib<span class="al-logo-accent">rary</span></span>
            <span class="al-logo-sub">{t('docs.subtitle')}</span>
        </div>
        <div class="docs-header-actions">
            <div class="docs-font-controls" role="group" aria-label={t('docs.fontSize')}>
                <button type="button" aria-label={t('docs.decreaseFont')} title={t('docs.decreaseFont')}
                    disabled={fontSize === fontSizes[0]} onclick={() => changeFontSize(-1)}>−</button>
                <button type="button" class="docs-font-value" aria-label={t('docs.resetFont')}
                    title={t('docs.resetFont')} onclick={resetFontSize}>{fontSize}%</button>
                <button type="button" aria-label={t('docs.increaseFont')} title={t('docs.increaseFont')}
                    disabled={fontSize === fontSizes[fontSizes.length - 1]} onclick={() => changeFontSize(1)}>+</button>
            </div>
        </div>
    </header>

    <div class="docs-layout" class:no-outline={!(doc && outline.length)}>
        <div
            id="docs-nav-panel"
            class="docs-nav"
        >
            <div class="docs-search" class:has-value={query}>
                <span class="docs-search-icon" aria-hidden="true">⌕</span>
                <input
                    bind:this={searchEl}
                    bind:value={query}
                    type="search"
                    placeholder={t('docs.search')}
                    aria-label={t('docs.search')}
                    autocomplete="off"
                    spellcheck="false"
                    onfocus={() => { void ensureCorpus(); }}
                    onkeydown={onSearchKeydown}
                />
                {#if query}
                    <button
                        type="button"
                        class="docs-search-clear"
                        aria-label={t('docs.clearSearch')}
                        title={t('docs.clearSearch')}
                        onclick={clearSearch}
                    >✕</button>
                {/if}
            </div>

            <div class="docs-nav-body">
                {#if query.trim()}
                    <div class="docs-search-meta" aria-live="polite">
                        {t('docs.results', { count: results.length })}
                    </div>
                    {#if results.length}
                        <ul class="docs-results">
                            {#each results as result (result.path)}
                                <li>
                                    <button
                                        type="button"
                                        class="docs-result"
                                        class:active={result.path === activePath}
                                        onclick={() => openDoc(result.path)}
                                    >
                                        <span class="docs-result-title">{result.title}</span>
                                        <span class="docs-result-category">{result.category}</span>
                                        {#if result.excerpt}<span class="docs-result-excerpt">{result.excerpt}</span>{/if}
                                    </button>
                                </li>
                            {/each}
                        </ul>
                    {:else}
                        <p class="docs-search-empty">{t('docs.noResults', { query })}</p>
                    {/if}
                {:else}
                    <DocsTree
                        nodes={groups}
                        {activePath}
                        {openGroups}
                        onToggle={toggleGroup}
                        onOpen={(path) => openDoc(path)}
                    />
                {/if}
            </div>
        </div>

        <div class="docs-main" bind:this={articleEl}>
            {#if doc}
                <nav class="docs-trail" aria-label={t('docs.breadcrumb')}>
                    <button type="button" class="docs-trail-link" onclick={() => openDoc('index.md')}>
                        {t('docs.overview')}
                    </button>
                    {#each entry?.groupTrail ?? [] as group (group.id)}
                        {#if group.id !== 'overview'}
                            <span class="docs-trail-sep" aria-hidden="true">/</span>
                            {#if group.path}
                                <button type="button" class="docs-trail-link" onclick={() => openDoc(group.path)}>
                                    {group.titleKey ? t(group.titleKey) : group.title}
                                </button>
                            {:else}
                                <span class="docs-trail-static">{group.titleKey ? t(group.titleKey) : group.title}</span>
                            {/if}
                        {/if}
                    {/each}
                    <span class="docs-trail-sep" aria-hidden="true">/</span>
                    <span class="docs-trail-current" aria-current="page">{title}</span>
                </nav>

                <article class="docs-article">
                    <header class="docs-article-head">
                        <div class="docs-article-kicker">
                            <span>{doc.category}</span>
                            {#if doc.kind}<span class="docs-chip">{doc.kind}</span>{/if}
                            {#if doc.nodeId}<span class="docs-chip docs-mono">{doc.nodeId}</span>{/if}
                        </div>
                        <h1>{title}</h1>
                        <div class="docs-article-meta">
                            <span class="docs-path">{doc.path}</span>
                            <button type="button" class="al-btn al-btn-sm al-btn-ghost" onclick={copyLink}>
                                {t('docs.copyLink')}
                            </button>
                        </div>
                    </header>

                    <MarkdownDocument
                        blocks={blocks}
                        docPath={doc.path}
                        {docExists}
                        onNavigate={handleLink}
                        onPreview={schedulePreview}
                        onPreviewEnd={hidePreview}
                    />

                    {#if previous || next}
                        <nav class="docs-pager" aria-label={t('docs.pager')}>
                            {#if previous}
                                <button type="button" class="docs-pager-link is-prev" onclick={() => openDoc(previous.path)}>
                                    <span class="docs-pager-dir">← {t('docs.previous')}</span>
                                    <span class="docs-pager-title">{previous.title}</span>
                                </button>
                            {:else}
                                <span></span>
                            {/if}
                            {#if next}
                                <button type="button" class="docs-pager-link is-next" onclick={() => openDoc(next.path)}>
                                    <span class="docs-pager-dir">{t('docs.next')} →</span>
                                    <span class="docs-pager-title">{next.title}</span>
                                </button>
                            {/if}
                        </nav>
                    {/if}
                </article>
            {:else if !corpusReady && corpusLoading}
                <div class="docs-missing" aria-live="polite">{t('docs.contents')}…</div>
            {:else}
                <div class="docs-missing">
                    <span class="docs-missing-glyph" aria-hidden="true">⌕</span>
                    <h1>{t('docs.notFoundTitle')}</h1>
                    <p>{t('docs.notFoundDesc')}</p>
                    <span class="docs-path docs-missing-path">{activePath}</span>
                    <button type="button" class="al-btn al-btn-primary" onclick={() => openDoc('index.md')}>
                        {t('docs.backToOverview')}
                    </button>
                </div>
            {/if}
        </div>

        {#if doc && outline.length}
            <aside class="docs-outline" aria-label={t('docs.onThisPage')}>
                <div class="docs-outline-title">{t('docs.onThisPage')}</div>
                <ul>
                    {#each outline as heading (heading.anchor)}
                        <li class:is-sub={heading.level === 3}>
                            <button
                                type="button"
                                class="docs-outline-link"
                                class:active={activeHeading === heading.anchor}
                                aria-current={activeHeading === heading.anchor ? 'location' : undefined}
                                onclick={() => openDoc(activePath, heading.anchor)}
                            >{heading.text}</button>
                        </li>
                    {/each}
                </ul>
            </aside>
        {/if}
    </div>

    {#if preview.open}
        <div
            class="docs-preview"
            class:above={preview.above}
            style="left: {preview.x}px; top: {preview.y}px;"
            aria-hidden="true"
        >
            <div class="docs-preview-kicker">{preview.category}</div>
            <div class="docs-preview-title">{preview.title}</div>
            {#if preview.section}<div class="docs-preview-section">{preview.section}</div>{/if}
            {#if preview.excerpt}<p class="docs-preview-excerpt">{preview.excerpt}</p>{/if}
            <div class="docs-preview-path">{preview.path}</div>
        </div>
    {/if}
</div>

<style>
.docs-shell {
    --docs-header-h: 55px;
    position: relative;
    min-height: 100%;
}

.docs-header {
    position: sticky;
    top: 0;
    z-index: 6;
}
.docs-header-actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
}
.docs-font-controls {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    overflow: hidden;
}
.docs-font-controls button {
    min-width: 28px;
    height: 28px;
    padding: 0 6px;
    border: 0;
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    cursor: pointer;
}
.docs-font-controls button:hover:not(:disabled) { background: var(--color-surface-2); color: var(--color-text); }
.docs-font-controls button:focus-visible { outline: 2px solid var(--color-accent); outline-offset: -2px; }
.docs-font-controls button:disabled { opacity: 0.4; cursor: default; }
.docs-font-controls .docs-font-value { font-size: 11px; font-variant-numeric: tabular-nums; }
.docs-version {
    font-size: 10px;
    letter-spacing: 0.04em;
    color: var(--color-text-dim);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
}

.docs-layout {
    display: grid;
    grid-template-columns: 248px minmax(0, 1fr) 214px;
    gap: clamp(var(--space-4), 2.4vw, var(--space-8));
    align-items: start;
    width: min(100%, 1420px);
    margin: 0 auto;
    padding: var(--space-5) clamp(var(--space-4), 2.4vw, var(--space-8)) var(--space-10);
}

.docs-layout.no-outline {
    grid-template-columns: 248px minmax(0, 1fr);
}

.docs-nav {
    position: sticky;
    top: calc(var(--docs-header-h) + var(--space-4));
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-height: calc(100vh - var(--docs-header-h) - var(--space-8));
    min-height: 0;
}
.docs-nav-body {
    min-height: 0;
    overflow-y: auto;
    padding-right: 3px;
    overscroll-behavior: contain;
}

.docs-search {
    position: relative;
    display: flex;
    align-items: center;
    flex: none;
    gap: 6px;
    height: 34px;
    padding: 0 8px;
    border: 1px solid var(--color-border-input);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    transition: border-color var(--duration-fast) var(--ease-smooth),
                background var(--duration-fast) var(--ease-smooth);
}
.docs-search:focus-within {
    border-color: var(--color-accent-border);
    background: var(--color-surface-1);
    box-shadow: 0 0 0 2px var(--color-accent-subtle);
}
.docs-search-icon {
    flex: none;
    font-size: 15px;
    color: var(--color-text-dim);
    line-height: 1;
}
.docs-search input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: 0;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-size: var(--font-size-sm);
    outline: none;
}
.docs-search input::placeholder { color: var(--color-text-dim); }
.docs-search input::-webkit-search-cancel-button { display: none; }
.docs-search-clear {
    flex: none;
    width: 20px;
    height: 20px;
    border: 1px solid transparent;
    border-radius: var(--radius-full);
    background: transparent;
    color: var(--color-text-dim);
    font: inherit;
    font-size: 10px;
    line-height: 1;
    cursor: pointer;
}
.docs-search-clear:hover { background: var(--color-surface-2); color: var(--color-text); }
.docs-search-clear:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }

.docs-search-meta {
    padding: 0 6px 6px;
    color: var(--color-text-dim);
    font-size: 10px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
}
.docs-results {
    list-style: none;
    margin: 0;
    padding: 0;
}
.docs-result {
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    padding: 8px 9px;
    border: 1px solid transparent;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth),
                border-color var(--duration-fast) var(--ease-smooth);
}
.docs-result:hover { background: var(--color-surface-1); color: var(--color-text); }
.docs-result:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.docs-result.active { background: var(--color-accent-subtle); border-color: var(--color-accent-border); }
.docs-result-title { font-size: 12px; font-weight: var(--font-weight-semibold); color: var(--color-text); }
.docs-result-category {
    font-size: 9.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-text-dim);
}
.docs-result-excerpt {
    margin-top: 2px;
    font-size: 11px;
    line-height: 1.45;
    color: var(--color-text-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
}
.docs-search-empty {
    padding: 12px 8px;
    font-size: 12px;
    line-height: 1.55;
    color: var(--color-text-dim);
}

.docs-main { min-width: 0; }

.docs-trail {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    margin-bottom: var(--space-3);
    padding: 0 2px;
    font-size: 11px;
    color: var(--color-text-dim);
}
.docs-trail-link {
    padding: 1px 3px;
    border: 0;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    cursor: pointer;
}
.docs-trail-link:hover { color: var(--color-accent-text); background: var(--color-accent-subtle); }
.docs-trail-link:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.docs-trail-sep { color: var(--color-text-dim); opacity: 0.6; }
.docs-trail-current {
    max-width: 42ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--color-text-secondary);
}

.docs-article {
    position: relative;
    padding: clamp(var(--space-5), 3vw, var(--space-10));
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    background: color-mix(in srgb, var(--color-surface-1) 88%, transparent);
    box-shadow: var(--shadow-card);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    overflow: hidden;
}
.docs-article::before {
    content: '';
    position: absolute;
    inset: 0 0 auto;
    height: 130px;
    border-radius: inherit;
    background: linear-gradient(180deg, var(--color-surface-0), transparent);
    pointer-events: none;
}
.docs-article > * { position: relative; z-index: 1; }

.docs-article-head {
    margin-bottom: clamp(var(--space-5), 2.2vw, var(--space-8));
}
.docs-article-kicker {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 7px;
    font-size: 10px;
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.095em;
    text-transform: uppercase;
    color: var(--color-text-secondary);
}
.docs-chip {
    padding: 1px 6px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-full);
    background: var(--color-surface-0);
    color: var(--color-text-dim);
    font-size: 9px;
    letter-spacing: 0.05em;
}
.docs-mono { font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace; }

.docs-article h1 {
    max-width: 30ch;
    margin: 0 0 10px;
    font-size: calc(clamp(27px, 3.1vw, 38px) * var(--docs-font-scale, 1));
    font-weight: var(--font-weight-bold);
    line-height: 1.12;
    letter-spacing: -0.035em;
    color: var(--color-text);
    text-wrap: balance;
}
.docs-article-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
}
.docs-path {
    padding: 2px 6px;
    border-radius: var(--radius-xs);
    background: var(--color-surface-0);
    color: var(--color-text-dim);
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: 10px;
    overflow-wrap: anywhere;
}

.docs-pager {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
    margin-top: clamp(var(--space-8), 4vw, var(--space-12));
    padding-top: var(--space-4);
    border-top: 1px solid var(--color-border);
}
.docs-pager-link {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface-0);
    color: var(--color-text-secondary);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background var(--duration-fast) var(--ease-smooth),
                border-color var(--duration-fast) var(--ease-smooth),
                color var(--duration-fast) var(--ease-smooth);
}
.docs-pager-link.is-next { text-align: right; align-items: flex-end; }
.docs-pager-link:hover {
    background: var(--color-surface-1);
    border-color: var(--color-border-bright);
    color: var(--color-text);
}
.docs-pager-link:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.docs-pager-dir {
    font-size: 9.5px;
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-text-dim);
}
.docs-pager-title {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12.5px;
    font-weight: var(--font-weight-medium);
}

.docs-missing {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-3);
    padding: clamp(var(--space-6), 4vw, var(--space-12));
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    background: var(--color-surface-1);
    box-shadow: var(--shadow-card);
}
.docs-missing-glyph {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-full);
    background: var(--color-surface-2);
    color: var(--color-text-dim);
    font-size: 20px;
}
.docs-missing h1 { margin: 0; font-size: 26px; letter-spacing: -0.03em; }
.docs-missing p { margin: 0; max-width: 52ch; color: var(--color-text-secondary); font-size: 13px; line-height: 1.6; }
.docs-missing-path { margin-bottom: var(--space-2); }

.docs-outline {
    position: sticky;
    top: calc(var(--docs-header-h) + var(--space-4));
    max-height: calc(100vh - var(--docs-header-h) - var(--space-8));
    overflow-y: auto;
    padding: 2px 0 2px 12px;
    border-left: 1px solid var(--color-border);
}
.docs-outline-title {
    margin-bottom: 8px;
    font-size: 9.5px;
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--color-text-dim);
}
.docs-outline ul { list-style: none; margin: 0; padding: 0; }
.docs-outline li { margin: 1px 0; }
.docs-outline-link {
    display: block;
    width: 100%;
    padding: 3px 7px;
    border: 1px solid transparent;
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--color-text-secondary);
    font: inherit;
    font-size: 11.5px;
    line-height: 1.4;
    text-align: left;
    cursor: pointer;
    overflow-wrap: anywhere;
    transition: color var(--duration-fast) var(--ease-smooth),
                background var(--duration-fast) var(--ease-smooth);
}
.docs-outline-link:hover { background: var(--color-surface-1); color: var(--color-text); }
.docs-outline-link:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 1px; }
.docs-outline-link.active {
    background: var(--color-accent-subtle);
    border-color: var(--color-accent-border);
    color: var(--color-accent-text);
}
.docs-outline li.is-sub .docs-outline-link { padding-left: 18px; font-size: 11px; color: var(--color-text-dim); }
.docs-outline li.is-sub .docs-outline-link:hover { color: var(--color-text); }
.docs-outline li.is-sub .docs-outline-link.active { color: var(--color-accent-text); }

.docs-preview {
    position: fixed;
    z-index: 950;
    width: min(332px, calc(100vw - 24px));
    padding: 11px 13px 12px;
    border: 1px solid var(--color-border-bright);
    border-radius: var(--radius-lg);
    background: var(--color-glass-modal);
    box-shadow: var(--shadow-modal);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    pointer-events: none;
    transform-origin: top left;
    animation: docs-preview-in 140ms var(--ease-out) both;
}
.docs-preview.above { transform-origin: bottom left; }
@keyframes docs-preview-in {
    from { opacity: 0; transform: translateY(3px) scale(0.985); }
    to { opacity: 1; transform: translateY(0) scale(1); }
}
.docs-preview-kicker {
    margin-bottom: 3px;
    font-size: 9px;
    font-weight: var(--font-weight-semibold);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--color-accent-text);
}
.docs-preview-title {
    font-size: 14px;
    font-weight: var(--font-weight-semibold);
    line-height: 1.3;
    color: var(--color-text);
}
.docs-preview-section {
    margin-top: 3px;
    font-size: 11px;
    color: var(--color-text-secondary);
}
.docs-preview-excerpt {
    margin: 6px 0 8px;
    font-size: 11.5px;
    line-height: 1.5;
    color: var(--color-text-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 4;
    -webkit-box-orient: vertical;
    overflow: hidden;
}
.docs-preview-path {
    font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
    font-size: 9.5px;
    color: var(--color-text-dim);
    overflow-wrap: anywhere;
}

@media (max-width: 1160px) {
    .docs-layout,
    .docs-layout.no-outline { grid-template-columns: 240px minmax(0, 1fr); }
    .docs-outline { display: none; }
}

@media (max-width: 900px) {
    .docs-layout,
    .docs-layout.no-outline {
        grid-template-columns: minmax(0, 1fr);
        padding-top: var(--space-4);
    }
    .docs-version { display: none; }
    .docs-nav {
        position: static;
        max-height: min(32vh, 280px);
        padding: 10px;
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
        background: var(--color-surface-1);
        box-shadow: var(--shadow-card);
    }
}

@media (max-width: 620px) {
    .docs-layout { padding: var(--space-3) var(--space-3) var(--space-8); gap: var(--space-3); }
    .docs-article { padding: var(--space-4); border-radius: var(--radius-lg); }
    .docs-article h1 { font-size: calc(27px * var(--docs-font-scale, 1)); }
    .docs-pager { grid-template-columns: 1fr; }
    .docs-pager-link.is-next { text-align: left; align-items: flex-start; }
    .docs-header-actions { gap: var(--space-2); }
    .docs-trail-current { max-width: 26ch; }
    .docs-preview { width: calc(100vw - 24px); }
}

@media (prefers-reduced-motion: reduce) {
    .docs-preview { animation: none; }
    .docs-search, .docs-result, .docs-pager-link, .docs-outline-link { transition: none; }
}
</style>
