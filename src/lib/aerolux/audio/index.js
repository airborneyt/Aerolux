// src/lib/aerolux/audio/index.js
import * as engine from './engine.svelte.js';
import * as sfx from './sfx/manager.js';
import * as ost from './ost/manager.svelte.js';

export const audio = {
    init: engine.init,

    setVolume: engine.setVolume,
    previewVolume: engine.previewVolume,
    setEnabled: engine.setSoundEnabled,

    getState: engine.getState,

    on: engine.on,

    sfx: {
        play: sfx.play,
        stop: sfx.stop,
        update: sfx.update,
    },

    ost: {
        enable: ost.enable,
        disable: ost.disable,
    },
};

export { audioState } from './state.svelte.js';
export { AudioError, AudioErrorType } from './errors.js';