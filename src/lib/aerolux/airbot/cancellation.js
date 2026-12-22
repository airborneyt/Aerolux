// src/lib/aerolux/airbot/cancellation.js
// one AbortController per run. first cancel reason wins.

import { AirbotError, ERROR_CODES } from './errors.js';
import { t } from '../../../stores/locale.svelte.js';

export function createRunCancellation() {
    const controller = new AbortController();
    let reason = null;

    return {
        signal: controller.signal,
        cancel(why = 'user') {
            if (controller.signal.aborted) return;
            reason = why;
            controller.abort();
        },
        isCancelled: () => controller.signal.aborted,
        reason: () => reason,
        throwIfCancelled() {
            if (controller.signal.aborted) throw new AirbotError(ERROR_CODES.CANCELLED, t('airbot.error.cancelled'));
        },
    };
}
