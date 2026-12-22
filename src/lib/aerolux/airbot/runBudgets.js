// src/lib/aerolux/airbot/runBudgets.js
// centralised budget accounting. nothing else increments run counters

export const AUTONOMOUS_BUDGET = Object.freeze({
    maxTurns: 12,
    maxBranchesPerFork: 3,
    maxTotalEvaluations: 24,
    noProgressPatience: 2,
    maxToolCalls: 64,
    maxNodesAdded: 32,
    maxNodesRemoved: 16,
    maxWiresAdded: 64,
    maxWiresRemoved: 32,
    maxParamMutations: 128,
});

const MUTATION_COUNTER = {
    add_node: { counter: 'nodesAdded', limit: 'maxNodesAdded' },
    remove_node: { counter: 'nodesRemoved', limit: 'maxNodesRemoved' },
    add_wire: { counter: 'wiresAdded', limit: 'maxWiresAdded' },
    remove_wire: { counter: 'wiresRemoved', limit: 'maxWiresRemoved' },
    set_param: { counter: 'paramMutations', limit: 'maxParamMutations' },
    add_auto_point: { counter: 'paramMutations', limit: 'maxParamMutations' },
    set_time_range: { counter: 'paramMutations', limit: 'maxParamMutations' },
};

const CEILINGS = [
    ['nodesAdded', 'maxNodesAdded'],
    ['nodesRemoved', 'maxNodesRemoved'],
    ['wiresAdded', 'maxWiresAdded'],
    ['wiresRemoved', 'maxWiresRemoved'],
    ['paramMutations', 'maxParamMutations'],
];

export function createRunBudget(limits = AUTONOMOUS_BUDGET) {
    const counts = {
        turns: 0, evaluations: 0, toolCalls: 0,
        nodesAdded: 0, nodesRemoved: 0, wiresAdded: 0, wiresRemoved: 0, paramMutations: 0,
    };
    const stop = reason => ({ ok: false, reason });

    return {
        limits,
        counts: () => ({ ...counts }),

        beginTurn() {
            if (counts.turns >= limits.maxTurns) return stop('maxTurns');
            counts.turns++;
            return { ok: true };
        },

        consumeEvaluation() {
            if (counts.evaluations >= limits.maxTotalEvaluations) return stop('maxTotalEvaluations');
            counts.evaluations++;
            return { ok: true };
        },

        checkAndConsume(toolName) {
            if (counts.toolCalls >= limits.maxToolCalls) return stop('maxToolCalls');
            const m = MUTATION_COUNTER[toolName];
            if (m && counts[m.counter] >= limits[m.limit]) return stop('mutationBudget');
            counts.toolCalls++;
            return { ok: true };
        },

        recordMutation(toolName) {
            const m = MUTATION_COUNTER[toolName];
            if (m) counts[m.counter]++;
        },

        absorb(branchCounts) {
            for (const key of Object.keys(counts)) counts[key] += branchCounts?.[key] ?? 0;
        },

        terminalReason() {
            if (counts.toolCalls >= limits.maxToolCalls) return 'maxToolCalls';
            for (const [counter, limit] of CEILINGS) {
                if (counts[counter] >= limits[limit]) return 'mutationBudget';
            }
            return null;
        },
    };
}
