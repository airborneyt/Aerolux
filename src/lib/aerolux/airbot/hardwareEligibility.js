// src/lib/aerolux/airbot/hardwareEligibility.js
// a normalised local eligibility result for Fix and Autonomous
// the UI consumes this shape; it never inspects hardware itself

import { t } from '../../../stores/locale.svelte.js';

const GB = 1024 ** 3;
const MB = 1024 ** 2;

export const LOCAL_THRESHOLDS = Object.freeze({
    minMemoryBytes: 6 * GB,     
    diskMarginBytes: 1 * GB,    
    minTokensPerSecond: 8,      
});

export const LOCAL_MODEL_DOWNLOAD_BYTES = Math.round(3.5 * GB);

const fmtGb = bytes => (bytes / GB).toFixed(1);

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
            reasons: [t('airbot.eligibility.hardwareUndetected')],
            reasonKeys: [{ key: 'airbot.eligibility.hardwareUndetected', params: {} }],
            metrics: { memoryAvailable: null, estimatedTokensPerSecond: null, diskAvailable: null, accelerationBackend: 'none' },
            messages: { download: t('airbot.eligibility.downloadAbout', { gb: fmtGb(modelFileBytes) }), compute: t('airbot.eligibility.speedNotMeasured') },
        };
    }

    const reasons = [];
    const reasonKeys = [];
    const pushReason = (key, params, text) => { reasonKeys.push({ key, params }); reasons.push(text); };
    const memory = usableMemoryBytes(hardware);
    const disk = hardware.disk_available_mb != null ? hardware.disk_available_mb * MB : null;
    const tps = measuredTokensPerSecond;

    if (memory != null && memory < thresholds.minMemoryBytes) {
        const params = { needed: fmtGb(thresholds.minMemoryBytes), free: fmtGb(memory) };
        pushReason('airbot.eligibility.memoryShort', params, t('airbot.eligibility.memoryShort', params));
    }
    if (disk != null && disk < modelFileBytes + thresholds.diskMarginBytes) {
        const params = { free: fmtGb(disk) };
        pushReason('airbot.eligibility.diskShort', params, t('airbot.eligibility.diskShort', params));
    }
    if (tps == null) {
        pushReason('airbot.eligibility.speedUnmeasured', {}, t('airbot.eligibility.speedUnmeasured'));
    } else if (tps < thresholds.minTokensPerSecond) {
        const params = { tps: Math.round(tps), min: thresholds.minTokensPerSecond };
        pushReason('airbot.eligibility.speedTooLow', params, t('airbot.eligibility.speedTooLow', params));
    }

    return {
        eligible: reasons.length === 0,
        reasons,
        reasonKeys,
        metrics: {
            memoryAvailable: memory,
            estimatedTokensPerSecond: tps,
            diskAvailable: disk,
            accelerationBackend: hardware.acceleration_backend ?? 'none',
        },
        messages: {
            download: t('airbot.eligibility.downloadAbout', { gb: fmtGb(modelFileBytes) }),
            compute: tps == null ? t('airbot.eligibility.speedNotMeasured') : t('airbot.eligibility.speedAbout', { tps: Math.round(tps) }),
        },
    };
}

// prompt processing is included, so this underestimates speed
export async function measureThroughput({ generate, now = () => performance.now() }) {
    const started = now();
    const result = await generate();
    const seconds = (now() - started) / 1000;
    const tokens = result?.completionTokens ?? 0;
    if (!(tokens > 0) || !(seconds > 0)) return null;
    return tokens / seconds;
}
