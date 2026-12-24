// src/lib/aerolux/audio/error.js
export const AudioErrorType = Object.freeze({
    ASSET_LOAD_FAILED:             'ASSET_LOAD_FAILED',
    ASSET_DECODE_FAILED:           'ASSET_DECODE_FAILED',
    AUDIO_CONTEXT_SUSPENDED:       'AUDIO_CONTEXT_SUSPENDED',
    AUDIO_CONTEXT_RECOVERY_FAILED: 'AUDIO_CONTEXT_RECOVERY_FAILED',
    OST_TRACK_UNAVAILABLE:         'OST_TRACK_UNAVAILABLE',
    OST_FALLBACK_USED:             'OST_FALLBACK_USED',
    CLOCK_RESYNC:                  'CLOCK_RESYNC',
});

// userVisible decides toast vs console-only
const USER_VISIBLE = new Set([
    AudioErrorType.AUDIO_CONTEXT_RECOVERY_FAILED,
]);

export class AudioError extends Error {
    constructor(type, message, opts = {}) {
        super(message);
        this.name = 'AudioError';
        this.type = type;
        this.cause = opts.cause;
        this.userVisible = opts.userVisible ?? USER_VISIBLE.has(type);
    }
}

export function makeAudioError(type, message, opts) {
    return new AudioError(type, message, opts);
}