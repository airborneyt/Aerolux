// src/lib/aerolux/kinetic/nodes/generators/repetitions.js
// shared repetition controls for time-based generators
export const repetitionParams = {
    infinite: { type: 'toggle', labelKey: 'kinetic.sharedParam.repetitions.infinite.label', default: true },
    repetitions: { type: 'int', labelKey: 'kinetic.sharedParam.repetitions.repetitions.label', default: 3, min: 1, max: 100, showWhen: { key: 'infinite', equals: false }, sectionKey: 'kinetic.sharedParam.repetitions.repetitions.section' },
};

export function repetitionsFinished(params, completed) {
    return params?.infinite === false && completed >= Math.max(1, Math.round(params.repetitions ?? 3));
}

export function fadeFinalRepetition(field, params, cyclesAt) {
    if (!field || params?.infinite !== false) return field;
    const count = Math.max(1, Math.round(params.repetitions ?? 3));
    return {
        kind: 'stateless',
        sample(x, y, t) {
            const cycles = Math.max(0, Number(cyclesAt(t)) || 0);
            if (cycles >= count) return null;
            const colour = field.sample(x, y, t);
            if (!colour) return null;
            const fade = cycles > count - 1 ? count - cycles : 1;
            if (fade >= 1) return colour;
            return colour.map(channel => Math.max(0, Math.min(63, channel * fade)));
        },
    };
}
