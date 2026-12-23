<!-- src/components/ambience/AmbienceInsights.svelte -->
<script>
import { untrack } from 'svelte';
import AnalysisInspector from './AnalysisInspector.svelte';
import MusicalPerceptionPanel from './MusicalPerceptionPanel.svelte';
import MappingPanel from './MappingPanel.svelte';
import PersonalisationPanel from './PersonalisationPanel.svelte';
import ModelPanel from './ModelPanel.svelte';
import { t } from '../../stores/locale.svelte.js';

let { audioLayer = false } = $props();

const TABS = [
    { id: 'signal', labelKey: 'ambience.insights.tabSignal', titleKey: 'ambience.insights.tabSignalTitle' },
    { id: 'perception', labelKey: 'ambience.insights.tabPerception', titleKey: 'ambience.insights.tabPerceptionTitle' },
    { id: 'mapping', labelKey: 'ambience.insights.tabMapping', titleKey: 'ambience.insights.tabMappingTitle' },
    { id: 'learning', labelKey: 'ambience.insights.tabLearning', titleKey: 'ambience.insights.tabLearningTitle' },
    // { id: 'models', labelKey: 'ambience.insights.tabModels', titleKey: 'ambience.insights.tabModelsTitle' },
];

let tab = $state(untrack(() => (audioLayer ? 'signal' : 'mapping')));

function select(id) {
    tab = id;
}

function onTabKey(event) {
    const index = TABS.findIndex(t => t.id === tab);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    tab = TABS[next].id;
    requestAnimationFrame(() => {
        document.getElementById(`amb-tab-${TABS[next].id}`)?.focus();
    });
}
</script>

<div class="insights">
    <div class="insights-tabs" role="tablist" aria-label={t('ambience.insights.panelsLabel')}>
        {#each TABS as tabDef (tabDef.id)}
            <button
                type="button"
                role="tab"
                id="amb-tab-{tabDef.id}"
                class="insight-tab"
                class:active={tab === tabDef.id}
                aria-selected={tab === tabDef.id}
                aria-controls="amb-panel"
                tabindex={tab === tabDef.id ? 0 : -1}
                title={t(tabDef.titleKey)}
                onclick={() => select(tabDef.id)}
                onkeydown={onTabKey}
            >{t(tabDef.labelKey)}</button>
        {/each}
    </div>

    <div
        class="al-pane-body insights-body"
        id="amb-panel"
        role="tabpanel"
        aria-labelledby="amb-tab-{tab}"
        tabindex="0"
    >
        {#if tab === 'signal'}
            <AnalysisInspector />
        {:else if tab === 'perception'}
            <MusicalPerceptionPanel />
        {:else if tab === 'mapping'}
            <MappingPanel />
        {:else if tab === 'learning'}
            <PersonalisationPanel />
        {:else if tab === 'models'}
            <ModelPanel />
        {/if}
    </div>
</div>

<style>
.insights {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.insights-tabs {
    flex: none;
    display: flex;
    align-items: stretch;
    gap: 0;
    padding: 0 var(--space-2);
    border-bottom: 1px solid var(--color-border);
    overflow-x: auto;
    scrollbar-width: none;
}
.insights-tabs::-webkit-scrollbar { display: none; }

.insight-tab {
    position: relative;
    flex: none;
    height: 34px;
    padding: 0 var(--space-3);
    border: 0;
    background: transparent;
    color: var(--color-text-dim);
    font-size: var(--font-size-xs);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
    transition: color var(--duration-fast) var(--ease-smooth);
}
.insight-tab::after {
    content: '';
    position: absolute;
    left: var(--space-2);
    right: var(--space-2);
    bottom: 0;
    height: 2px;
    border-radius: var(--radius-full);
    background: transparent;
    transition: background var(--duration-fast) var(--ease-smooth);
}
.insight-tab:hover { color: var(--color-text-secondary); }
.insight-tab.active { color: var(--color-text); }
.insight-tab.active::after { background: var(--color-accent); box-shadow: var(--glow-accent); }
.insight-tab:focus-visible { outline: 2px solid var(--color-accent); outline-offset: -2px; }

.insights-body { padding: var(--space-3); }
</style>
