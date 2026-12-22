// src/lib/aerolux/airbot/completionNotice.js
// decides what, if anything, to tell the user when an Airbot run ends

import { t } from '../../../stores/locale.svelte.js';

export function completionNotice({ mode, runStatus, termination = null, error = null, candidates = 0, fix = null } = {}) {
    if (runStatus === 'cancelled') return null;
    if (error || runStatus === 'error') {
        return { kind: 'error', title: t('airbot.notice.couldNotFinish'), body: error ?? t('airbot.notice.stoppedWithError') };
    }
    if (runStatus === 'stopped' || termination === 'unresolved') {
        return { kind: 'error', title: t('airbot.notice.couldNotFinish'), body: t('airbot.notice.stoppedBeforeResult') };
    }
    if (runStatus !== 'completed') return null;

    if (mode === 'ideate' && candidates > 0) {
        return { kind: 'needs_input', title: t('airbot.notice.candidatesReadyTitle'), body: t('airbot.notice.candidatesReady', { count: candidates }) };
    }
    if (mode === 'fix' && fix) {
        return { kind: 'needs_input', title: t('airbot.notice.fixReadyTitle'), body: t('airbot.notice.fixReadyBody') };
    }
    if (mode === 'autonomous') {
        return { kind: 'needs_input', title: t('airbot.notice.autonomousFinishedTitle'), body: t('airbot.notice.autonomousBody') };
    }
    return { kind: 'success', title: t('airbot.notice.finishedTitle'), body: t('airbot.notice.finishedBody') };
}
