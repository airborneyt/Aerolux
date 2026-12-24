// src/stores/motion.svelte.js
// todo: remove gpu tier thing
import { settings, saveSetting } from './settings.svelte.js';

export const MOTION_TIERS = [
    { tier: 'motion-full',    labelKey: 'settings.motion.full'    },
    { tier: 'motion-reduced', labelKey: 'settings.motion.reduced' },
    { tier: 'motion-none',    labelKey: 'settings.motion.none'    },
];

export function applyMotion() {
    document.body.classList.remove(
        'motion-full',
        'motion-reduced',
        'motion-none'
    );

    document.body.classList.add(settings.motion.tier);
}

export async function detectMotion(gpuTier = null) {
    const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let tier;

    if (reduced) {
        tier = 'motion-none';
    } else if (gpuTier === 'high') {
        tier = 'motion-full';
    } else {
        tier = 'motion-reduced';
    }

    await saveSetting('motion.tier', tier);
    applyMotion();
}

export async function setMotionTier(tier) {
    settings.motion.tier = tier;
    applyMotion();
    await saveSetting('motion.tier', tier);
}