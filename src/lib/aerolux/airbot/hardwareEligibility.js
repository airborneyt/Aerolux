// src/lib/aerolux/airbot/hardwareEligibility.js
// a normalised local eligibility result for Fix and Autonomous
// the UI consumes this shape; it never inspects hardware itself

const GB = 1024 ** 3;
const MB = 1024 ** 2;

export const LOCAL_THRESHOLDS = Object.freeze({
    minMemoryBytes: 6 * GB,     // working set for the model plus context
    diskMarginBytes: 1 * GB,    // headroom beyond the model file
    minTokensPerSecond: 8,      // floor for Fix and Autonomous
});

export const LOCAL_MODEL_DOWNLOAD_BYTES = Math.round(3.5 * GB);

const fmtGb = bytes => (bytes / GB).toFixed(1);

// free memory the model can actually use
export function usableMemoryBytes(hw) {
    if (!hw) return null;
    if (hw.is_unified_memory) return (hw.system_available_ram_mb ?? hw.system_ram_mb) * MB;
    if (hw.gpu_vram_mb != null && hw.acceleration_available) return hw.gpu_vram_mb * MB;
    return (hw.system_available_ram_mb ?? hw.system_ram_mb) * MB;
}

export function localEligibility({
    hardware,
    modelFileBytes = LOCAL_MODEL_DOWNLOAD_BYTES,
    measuredTokensPerSecond = null,
    thresholds = LOCAL_THRESHOLDS,
} = {}) {
    if (!hardware) {
        return {
            eligible: false,
            reasons: ['Hardware could not be detected.'],
            metrics: { memoryAvailable: null, estimatedTokensPerSecond: null, diskAvailable: null, accelerationBackend: 'none' },
            messages: { download: `Download about ${fmtGb(modelFileBytes)} GB`, compute: 'Speed not measured' },
        };
    }

    const reasons = [];
    const memory = usableMemoryBytes(hardware);
    const disk = hardware.disk_available_mb != null ? hardware.disk_available_mb * MB : null;
    const tps = measuredTokensPerSecond;

    if (memory != null && memory < thresholds.minMemoryBytes) {
        reasons.push(`Needs about ${fmtGb(thresholds.minMemoryBytes)} GB of free memory; ${fmtGb(memory)} GB is free.`);
    }
    if (disk != null && disk < modelFileBytes + thresholds.diskMarginBytes) {
        reasons.push(`Not enough free disk space for the model; ${fmtGb(disk)} GB is free.`);
    }
    if (tps == null) {
        reasons.push('Speed not measured yet. Run the speed check.');
    } else if (tps < thresholds.minTokensPerSecond) {
        reasons.push(`Measured ${Math.round(tps)} tokens/s; Fix and Autonomous need at least ${thresholds.minTokensPerSecond}.`);
    }

    return {
        eligible: reasons.length === 0,
        reasons,
        metrics: {
            memoryAvailable: memory,
            estimatedTokensPerSecond: tps,
            diskAvailable: disk,
            accelerationBackend: hardware.acceleration_backend ?? 'none',
        },
        messages: {
            download: `Download about ${fmtGb(modelFileBytes)} GB`,
            compute: tps == null ? 'Speed not measured' : `About ${Math.round(tps)} tokens/s on this machine`,
        },
    };
}

// measures generation speed through an injected call. generate() must resolve to
// { completionTokens }. returns tokens per second, or null when nothing was measured.
// prompt processing is included in the timing, so this is a conservative estimate.
export async function measureThroughput({ generate, now = () => performance.now() }) {
    const started = now();
    const result = await generate();
    const seconds = (now() - started) / 1000;
    const tokens = result?.completionTokens ?? 0;
    if (!(tokens > 0) || !(seconds > 0)) return null;
    return tokens / seconds;
}
