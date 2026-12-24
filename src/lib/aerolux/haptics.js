// src/lib/aerolux/haptics.js
import { invoke } from '@tauri-apps/api/core';
import { settings } from '../../stores/settings.svelte.js';

let available = false;

export async function initHaptics() {
    try {
        available = await invoke('haptics_available');
    } catch {
        available = false;
    }
}

function enabled() {
    return available && (settings.haptics?.enabled ?? true);
}

function fire(pattern) {
    if (!enabled()) return;
    invoke('haptic_fire', { pattern }).catch(() => {});
}

// 0 = alignment (sharp double-tap), 
// 1 = levelChange (single tap),
// 2 = generic (soft thud). 
// these three map directly to hardware; build new 'feels' by composing them below.

const PATTERN = { ALIGNMENT: 0, LEVEL_CHANGE: 1, GENERIC: 2 };


export function hapticSnap() {
    fire(PATTERN.ALIGNMENT);
}

export function hapticTick() {
    fire(PATTERN.LEVEL_CHANGE);
}

export function hapticMajorAction() {
    fire(PATTERN.GENERIC);
    setTimeout(() => fire(PATTERN.ALIGNMENT), 65);
    setTimeout(() => fire(PATTERN.LEVEL_CHANGE), 140);
}

export function hapticConfirm() {
    fire(PATTERN.ALIGNMENT);
    setTimeout(() => fire(PATTERN.LEVEL_CHANGE), 40);
}


// fires tick() once accumulated movement crosses stepSize (smaller = denser) then resets
export function createDragHaptic(stepSize = 6) {
    let acc = 0;
    return {
        tick(delta) {
            acc += Math.abs(delta);
            if (acc >= stepSize) {
                acc = 0;
                hapticTick();
            }
        },
        reset() { acc = 0; },
    };
}