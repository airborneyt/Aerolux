<script>
import { airbotView, airbot } from '../../stores/airbot.svelte.js';
import { candidateRowModel, candidateCardModel } from '../../lib/aerolux/airbot/airbotViewModel.js';
import AirbotCandidateCard from './AirbotCandidateCard.svelte';

let { paused = false } = $props();

let scroller = $state(null);
let scrollLeft = $state(0);
let viewportWidth = $state(0);

const v = $derived(airbotView.value);
const row = $derived(candidateRowModel(v.candidates.length, { scrollLeft, viewportWidth }));
</script>

{#if v.candidates.length === 0}
    <p class="cr-empty">No candidates yet. Generate a set to compare them here.</p>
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
                    onLoad={() => airbot().loadCandidate(v.candidates[i].variationId)}
                    onDismiss={() => airbot().dismissCandidate(v.candidates[i].variationId)} />
            {/each}
            <div style="width:{row.spacerAfter}px; flex:none"></div>
        </div>
    </div>
{/if}

<style>
.cr-scroll { overflow-x: auto; overflow-y: hidden; padding: 4px 2px 10px; }
.cr-row { display: flex; gap: 14px; width: max-content; }
.cr-empty { font-size: 12px; color: var(--color-text-dim); margin: 0; }
</style>