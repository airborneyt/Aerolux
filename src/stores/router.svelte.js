// src/stores/router.svelte.js
// 'home' | 'velocity' | 'kinetic' | 'ambience' | 'docs' | 'settings'

import { setImpressionsWorkspace } from '../lib/aerolux/impressions/index.js';

export const router = $state({
    page:   'home',
    intent: null,
    subPath: null,
});

export function navigate(page, intent = null, subPath = null) {
    if (router.page !== page) setImpressionsWorkspace(page);
    router.page    = page;
    router.intent  = intent;
    router.subPath = subPath;
}

export function clearIntent() {
    router.intent = null;
}

export function navigateToSettings(path = null) {
    navigate('settings', null, path);
}