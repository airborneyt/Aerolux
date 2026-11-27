// src/lib/aerolux/airbot/errors.js
// classified error codes

export const ERROR_CODES = Object.freeze({
    MODEL_ERROR: 'MODEL_ERROR',
    TOOL_ERROR: 'TOOL_ERROR',
    VALIDATION_ERROR: 'VALIDATION_ERROR',
    COMPILE_ERROR: 'COMPILE_ERROR',
    BUDGET_ERROR: 'BUDGET_ERROR',
    CANCELLED: 'CANCELLED',
    STATE_DIVERGENCE: 'STATE_DIVERGENCE',
    PROVIDER_ERROR: 'PROVIDER_ERROR',
});

export class AirbotError extends Error {
    constructor(code, message, { recoverable = false, cause = null, termination = null } = {}) {
        super(message);
        this.name = 'AirbotError';
        this.code = code;
        this.recoverable = recoverable;
        this.cause = cause;
        this.termination = termination;
    }
}

export function isAbortError(err) {
    return err?.name === 'AbortError' || err?.code === ERROR_CODES.CANCELLED;
}

// normalises any thrown value into an AirbotError
export function classifyError(err) {
    if (err instanceof AirbotError) return err;
    if (isAbortError(err)) return new AirbotError(ERROR_CODES.CANCELLED, 'Run was cancelled.', { cause: err });
    return new AirbotError(ERROR_CODES.PROVIDER_ERROR, err?.message ?? String(err), { recoverable: true, cause: err });
}
