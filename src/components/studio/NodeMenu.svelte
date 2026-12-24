<!-- src/components/studio/NodeMenu.svelte -->
<!-- persistent, category-browsable node menu. complements NodeGraph.svelte's own double-click-to-search-add overlay: that one is for quick keyboard-driven adding at a specific canvas position; this one is the always-visible -->
<script>
import { tick } from 'svelte';
import { addNode, currentInstances } from '../../stores/kinetic.svelte.js';
import { NODE_DEFS } from '../../lib/aerolux/kinetic/nodeRegistry.js';
import { nodeDragGhost, startNodeDrag, updateNodeDrag, endNodeDrag, touchbarSelection } from '../../stores/kineticUiSignals.svelte.js';
import { suggestNodePosition } from '../../lib/aerolux/kinetic/graphNavigation.js';
import { hapticConfirm } from '../../lib/aerolux/haptics.js';
import { t } from '../../stores/locale.svelte.js';

const DRAG_THRESHOLD_PX = 4;

const CATEGORY_STRUCTURE = [
    {
        id: 'generator', labelKey: 'kinetic.category.generator',
        subcategories: [
            { id: 'shape', labelKey: 'kinetic.subcategory.shape' },
        ],
    },
    {   
        id: 'transform', labelKey: 'kinetic.category.transform',
    },
    {   
        id: 'colour', labelKey: 'kinetic.category.colour',
    },
    {
        id: 'temporal', labelKey: 'kinetic.category.temporal',
    },
    {
        id: 'simulation', labelKey: 'kinetic.category.simulation',
    },
    {
        id: 'modifier', labelKey: 'kinetic.category.modifier',
    },
    {
        id: 'utility', labelKey: 'kinetic.category.utility'
    },
    { 
        id: 'airbot', label: 'Airbot' 
    },
]

let query = $state('');
let expanded = $state(new Set(CATEGORY_STRUCTURE.map(category => category.id)));
let expandedSubcategories = $state(
    new Set(
        CATEGORY_STRUCTURE.flatMap(category =>
            category.subcategories?.map(subcategory =>
                `${category.id}:${subcategory.id}`
            )
        )
    )
);
let listEl = $state(null);
let activeIndex = $state(0);

const defLabel = d => d?.labelKey ? t(d.labelKey) : d?.label ?? d?.id ?? '';
const defHint = d => d?.hintKey ? t(d.hintKey) : d?.hint ?? defLabel(d);

const hasQuery = $derived(query.trim().length > 0);

const visibleDefs = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return Object.values(NODE_DEFS)
        .filter(d => !d.internal)
        .filter(d => !q || [defLabel(d), d.id, t('kinetic.category.' + d.category), d.category, d.subcategory ? t('kinetic.subcategory.' + d.subcategory) : '', d.subcategory ?? ''].join(' ').toLowerCase().includes(q));
});

const grouped = $derived.by(() => {
    const result = new Map();
    for (const category of CATEGORY_STRUCTURE) {
        result.set(category.id, {
            directNodes: [],
            subcategories: new Map(
                category.subcategories?.map(subcategory => [
                    subcategory.id,
                    []
                ])
            )
        });
    }
    for (const def of visibleDefs) {
        if (!result.has(def.category)) {
            result.set(def.category, {
                directNodes: [],
                subcategories: new Map()
            });
        }
        const category = result.get(def.category);
        if (def.subcategory) {
            if (!category.subcategories.has(def.subcategory)) {
                category.subcategories.set(def.subcategory, []);
            }
            category.subcategories
                .get(def.subcategory)
                .push(def);
        } else {
            category.directNodes.push(def);
        }
    }
    return result;
});

// flat render order of nodes currently visible, for arrow-key navigation
const orderedVisibleDefs = $derived.by(() => {
    const result = [];
    for (const category of CATEGORY_STRUCTURE) {
        const group = grouped.get(category.id);
        if (!group) continue;
        if (!hasQuery && !expanded.has(category.id)) continue;
        result.push(...group.directNodes);
        for (const subcategory of category.subcategories ?? []) {
            const defs = group.subcategories.get(subcategory.id) ?? [];
            if (!defs.length) continue;
            const key = `${category.id}:${subcategory.id}`;
            if (!hasQuery && !expandedSubcategories.has(key)) continue;
            result.push(...defs);
        }
    }
    return result;
});

const activeDef = $derived(
    orderedVisibleDefs[Math.min(activeIndex, Math.max(0, orderedVisibleDefs.length - 1))] ?? null
);
const activeDefId = $derived(activeDef?.id ?? null);

function toggleCategory(cat) {
    if (hasQuery) return; // while searching, matching categories stay expanded
    const next = new Set(expanded);
    next.has(cat) ? next.delete(cat) : next.add(cat);
    expanded = next;
}

function toggleSubcategory(categoryId, subcategoryId) {
    if (hasQuery) return; // while searching, matching subcategories stay expanded
    const key = `${categoryId}:${subcategoryId}`;
    const next = new Set(expandedSubcategories);
    next.has(key) ? next.delete(key) : next.add(key);
    expandedSubcategories = next;
}

function onSearchInput() {
    activeIndex = 0;
}

function scrollActiveIntoView(index) {
    tick().then(() => {
        const items = listEl?.querySelectorAll('.nm-item');
        items?.[index]?.scrollIntoView({ block: 'nearest' });
    });
}

function onSearchKeydown(e) {
    if (e.key === 'Escape') {
        if (query) {
            query = '';
            activeIndex = 0;
            e.preventDefault();
        } else {
            e.target.blur();
        }
        return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (!orderedVisibleDefs.length) return;
        e.preventDefault();
        const current = Math.min(activeIndex, orderedVisibleDefs.length - 1);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const next = (current + delta + orderedVisibleDefs.length) % orderedVisibleDefs.length;
        activeIndex = next;
        scrollActiveIntoView(next);
        return;
    }
    if (e.key === 'Enter' && activeDef) {
        e.preventDefault();
        handleAdd(activeDef);
    }
}

function setActiveDef(def) {
    const index = orderedVisibleDefs.findIndex(d => d.id === def.id);
    if (index >= 0) activeIndex = index;
}

function defaultParamsFor(def) {
    const params = {};
    for (const [key, p] of Object.entries(def.params ?? {})) params[key] = p.default;
    return params;
}

function handleAdd(def) {
    hapticConfirm();
    const selectedIds = touchbarSelection.ids ?? [];
    if (selectedIds.length) {
        addNode(def.id, defaultParamsFor(def), suggestNodePosition(currentInstances(), selectedIds));
    } else {
        addNode(def.id, defaultParamsFor(def));
    }
}

// drag
let pending = null; // {def, startX, startY}

function onItemPointerDown(e, def) {
    if (e.button !== 0) return;
    pending = { def, startX: e.clientX, startY: e.clientY };
    window.addEventListener('pointermove', onItemPointerMove);
    window.addEventListener('pointerup', onItemPointerUp);
}

function onItemPointerMove(e) {
    if (!pending) return;
    if (!nodeDragGhost.active) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        document.body.classList.add('dragging');
        startNodeDrag(pending.def.id, pending.def, e.clientX, e.clientY);
    } else {
        updateNodeDrag(e.clientX, e.clientY);
    }
}

function onItemPointerUp(e) {
    window.removeEventListener('pointermove', onItemPointerMove);
    window.removeEventListener('pointerup', onItemPointerUp);
    document.body.classList.remove('dragging');
    if (nodeDragGhost.active) endNodeDrag(e.clientX, e.clientY);
    pending = null;
}
</script>

<div class="nm-wrap">
    <div class="nm-head">
        <h2>{t('studio.nodeMenu.title')}</h2>
    </div>
    <div class="nm-search">
        <input
            class="al-input"
            type="text"
            placeholder={t('studio.nodeMenu.searchPlaceholder')}
            aria-label={t('studio.nodeMenu.searchNodes')}
            aria-controls="nm-list"
            autocomplete="off"
            spellcheck="false"
            bind:value={query}
            oninput={onSearchInput}
            onkeydown={onSearchKeydown}
        />
        {#if hasQuery}
            <span class="nm-result-count" aria-live="polite">{t('studio.graph.nodeCount', { count: visibleDefs.length })}</span>
        {/if}
    </div>

    <div class="nm-list" id="nm-list" bind:this={listEl}>
        {#each CATEGORY_STRUCTURE as category}
            {@const group = grouped.get(category.id)}
            {@const directNodes = group?.directNodes ?? []}
            {@const subcategories = group?.subcategories ?? new Map()}
            {@const categoryOpen = hasQuery || expanded.has(category.id)}

            {@const categoryNodeCount =
                directNodes.length +
                [...subcategories.values()]
                    .reduce((total, defs) => total + defs.length, 0)
            }

            {#if categoryNodeCount > 0}
                <div class="nm-category">
                    <button type="button" class="nm-category-header" onclick={() => toggleCategory(category.id)} aria-expanded={categoryOpen}>
                        <span class="nm-category-chevron" class:open={categoryOpen} aria-hidden="true"></span>
                        <span>{category.labelKey ? t(category.labelKey) : category.label}</span>
                        <span class="nm-category-count">{categoryNodeCount}</span>
                    </button>
                    {#if categoryOpen}
                        <!-- Nodes directly inside this category -->
                        {#if directNodes.length}
                            <div class="nm-items nm-direct-items">
                                {#each directNodes as def}
                                    <button
                                        type="button"
                                        class="nm-item"
                                        class:active={activeDefId === def.id}
                                        style="--nc:{def.color}"
                                        aria-current={activeDefId === def.id ? 'true' : undefined}
                                        onpointerdown={e => onItemPointerDown(e, def)}
                                        onmouseenter={() => setActiveDef(def)}
                                        onclick={() => handleAdd(def)}
                                        title={defHint(def)}
                                    >
                                        <span class="nm-item-signal" aria-hidden="true"></span>
                                        <span class="nm-item-label">{defLabel(def)}</span>
                                    </button>
                                {/each}
                            </div>
                        {/if}
                        <!-- Subcategories -->
                        {#each category.subcategories as subcategory}
                            {@const defs = subcategories.get(subcategory.id) ?? []}
                            {#if defs.length}
                                {@const subcategoryKey = `${category.id}:${subcategory.id}`}
                                {@const subcategoryOpen = hasQuery || expandedSubcategories.has(subcategoryKey)}
                                <div class="nm-subcategory">
                                    <button
                                        type="button"
                                        class="nm-subcategory-header"
                                        onclick={() => toggleSubcategory(category.id, subcategory.id)}
                                        aria-expanded={subcategoryOpen}
                                    >
                                        <span class="nm-subcategory-chevron" class:open={subcategoryOpen} aria-hidden="true"></span>
                                        <span>{subcategory.labelKey ? t(subcategory.labelKey) : subcategory.label}</span>
                                        <span class="nm-subcategory-count">{defs.length}</span>
                                    </button>
                                    {#if subcategoryOpen}
                                        <div class="nm-items">
                                            {#each defs as def}
                                                <button
                                                    type="button"
                                                    class="nm-item"
                                                    class:active={activeDefId === def.id}
                                                    style="--nc:{def.color}"
                                                    aria-current={activeDefId === def.id ? 'true' : undefined}
                                                    onpointerdown={e => onItemPointerDown(e, def)}
                                                    onmouseenter={() => setActiveDef(def)}
                                                    onclick={() => handleAdd(def)}
                                                    title={defHint(def)}
                                                >
                                                    <span class="nm-item-signal" aria-hidden="true"></span>
                                                    <span class="nm-item-label">{defLabel(def)}</span>
                                                </button>
                                            {/each}
                                        </div>
                                    {/if}

                                </div>
                            {/if}
                        {/each}
                    {/if}
                </div>
            {/if}
        {/each}
        {#if !visibleDefs.length}
            <p class="al-hint-text" style="padding:12px">{t('studio.nodeMenu.noMatches')}</p>
        {/if}
    </div>
</div>

<style>
.nm-wrap    { display:flex; flex-direction:column; height:100%; overflow:hidden; }
.nm-search  { position:relative; padding:10px; border-bottom:1px solid var(--color-border); flex-shrink:0; }
.nm-search .al-input { padding-right: 96px; }
.nm-result-count {
    position:absolute; right:18px; top:50%; transform:translateY(-50%);
    font-size:var(--font-size-2xs); color:var(--color-text-dim);
    font-variant-numeric:tabular-nums; pointer-events:none; white-space:nowrap;
}
.nm-list    { flex:1; overflow-y:auto; padding:6px; }

.nm-category        { margin-bottom:2px; }
.nm-category-header {
    display:flex; align-items:center; gap:6px; width:100%;
    padding:6px 8px; background:transparent; border:none;
    color:var(--color-text-secondary); font-size:11px; font-weight:600;
    text-transform:uppercase; letter-spacing:0.06em; cursor:pointer;
    border-radius:var(--radius-sm); font-family:inherit;
    user-select: none; -webkit-user-select: none;
}
.nm-category-header:hover { background:var(--color-surface-2); color:var(--color-text); }
.nm-category-chevron      { font-size:9px; width:10px; color:var(--color-text-dim); }
.nm-category-count        { margin-left:auto; font-size:10px; color:var(--color-text-dim); font-family:'Syne', monospace; }

.nm-subcategory { margin-bottom: 2px; }
.nm-subcategory-header {
    display: flex; align-items: center; gap: 5px; width: 100%;
    padding: 4px 8px 4px 18px; background: transparent; border: none; border-radius: var(--radius-sm);
    color: var(--color-text-dim); font-family: inherit; font-size: 10px; font-weight: 500;
    cursor: pointer; text-align: left;
    user-select: none; -webkit-user-select: none;
}
.nm-subcategory-header:hover { background:var(--color-surface-2); color:var(--color-text-secondary); }
.nm-subcategory-chevron { width: 8px; font-size: 7px; }
.nm-subcategory-count { margin-left: auto; color: var(--color-text-dim); font-family: 'Syne', monospace; font-size: 9px; }

.nm-items { display:flex; flex-direction:column; gap:2px; padding-left:6px; margin-bottom:6px; }
.nm-item {
    display:flex; align-items:center; gap:8px; width:100%;
    padding:6px 8px; background:transparent; border:1px solid transparent;
    border-radius:var(--radius-sm); cursor:grab; text-align:left;
    color:var(--color-text-secondary); font-size:12px; font-family:inherit;
    transition:background var(--duration-fast) var(--ease-smooth), border-color var(--duration-fast) var(--ease-smooth);
    user-select: none; -webkit-user-select: none;
}
.nm-subcategory .nm-items { padding-left: 20px; }
.nm-item:active { cursor:grabbing; }
.nm-item:hover,
.nm-item.active { background:var(--color-surface-2); border-color:var(--color-border); color:var(--color-text); }
.nm-item-signal { width:3px; height:13px; flex:0 0 auto; border-radius:2px; background:var(--nc); }
.nm-item-label { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
</style>
