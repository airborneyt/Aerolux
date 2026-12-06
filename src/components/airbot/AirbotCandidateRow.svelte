<!-- src/components/airbot/AirbotCandidateRow.svelte -->
<script>
import { airbotView, airbot } from '../../stores/airbot/airbot.svelte.js';
import { candidateRowModel, candidateCardModel } from '../../lib/aerolux/airbot/airbotViewModel.js';
import AirbotCandidateCard from './AirbotCandidateCard.svelte';

let { paused = false, compact = false } = $props();

let scroller = $state(null);
let scrollLeft = $state(0);
let viewportWidth = $state(0);

const v = $derived(airbotView.value);
const cardWidth = $derived(compact ? 176 : 228);
const row = $derived(candidateRowModel(v.candidates.length, { scrollLeft, viewportWidth, cardWidth }));
</script>

{#if v.candidates.length === 0}
    <p class="cr-empty">{v.running ? 'Generating candidates…' : 'No candidates yet. Generate a set to compare them here.'}</p>
{:else}
    <div class="cr-scroll" bind:this={scroller} bind:clientWidth={viewportWidth}
        onscroll={e => { scrollLeft = e.currentTarget.scrollLeft; }}>
        <div class="cr-row">
            <div style="width:{row.spacerBefore}px; flex:none"></div>
            {#each row.visible as i (v.candidates[i].variationId)}
                <AirbotCandidateCard
                    model={candidateCardModel(v.candidates[i])}
                    frames={(v.candidates[i].preview?.frames ?? []).map(f => f.pixels)}
                    {paused}
                    {compact}
                    onLoad={() => airbot().loadCandidate(v.candidates[i].variationId)}
                    onDismiss={() => airbot().dismissCandidate(v.candidates[i].variationId)} />
            {/each}
            <div style="width:{row.spacerAfter}px; flex:none"></div>
        </div>
    </div>
{/if}

<style>
.cr-scroll { overflow-x: auto; overflow-y: hidden; padding: 2px 2px 10px; scroll-snap-type: x proximity; }
.cr-row { display: flex; gap: 12px; width: max-content; align-items: stretch; }
.cr-empty { font-size: 11px; line-height: 1.55; color: var(--color-text-secondary); margin: 0; }
</style>
