// src/lib/aerolux/airbot/variationStore.js
// in-memory only: not persisted, not in undo history. the Ideate batch is
// replaced between generations; Autonomous discards are capped and evict oldest first.

export const DEFAULT_MAX_AUTONOMOUS_DISCARDS = 8;

export function createVariationStore({ maxAutonomousDiscards = DEFAULT_MAX_AUTONOMOUS_DISCARDS } = {}) {
    let ideateBatch = null;
    let discards = [];

    return {
        replaceIdeateBatch(batch) { ideateBatch = batch; },

        getIdeateBatch() { return ideateBatch; },

        // removes one candidate from the batch. no undo entry, no graph change
        dismissIdeateCandidate(variationId) {
            if (!ideateBatch) return false;
            const before = ideateBatch.candidates.length;
            ideateBatch = { ...ideateBatch, candidates: ideateBatch.candidates.filter(c => c.variationId !== variationId) };
            return ideateBatch.candidates.length < before;
        },

        addAutonomousDiscard(variation) {
            discards.push(variation);
            if (discards.length > maxAutonomousDiscards) discards = discards.slice(discards.length - maxAutonomousDiscards);
        },

        listAutonomousDiscards() { return [...discards]; },

        clear() {
            ideateBatch = null;
            discards = [];
        },
    };
}
