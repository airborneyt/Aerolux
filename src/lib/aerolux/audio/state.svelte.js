// src/lib/aerolux/audio/state.svelte.js
// the only component that is able to mutate anything in this file is engine.svelte.js

export const audioState = $state({
    ready: false,

    context: {
        state: ('closed'),
    },

    volumes: {
        master: 1,
        ost: 1,
        sfx: 1,
        notifications: 1,
    },
    enabled: true,

    activity: 'active',

    ost: {
        enabled: true,
        pack: null,
        track: null,
        position: 0,
        duration: 0,
        hour: null,
        transitionAt: null,
        state: ('idle'),
    },
});


export function setReady(ready) {
    audioState.ready = ready;
}

export function setContextState(state) {
    audioState.context.state = state;
}

export function setVolumeSnapshot(volumes) {
    Object.assign(audioState.volumes, volumes);
}

export function setEnabled(enabled) {
    audioState.enabled = enabled;
}

export function setActivity(activity) {
    audioState.activity = activity;
}

export function setOstSnapshot(patch) {
    Object.assign(audioState.ost, patch);
}