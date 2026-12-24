// src/lib/aerolux/compat.js
// VRAM override: if Rust returns gpu_vram_mb = null (Linux non-NVIDIA,
// Apple Silicon), prompt once, save to settings 'vram', reuse after.

import { invoke }      from '@tauri-apps/api/core';
import { showToast }   from './toast.js';
import { settings, saveSetting } from '../../stores/settings.svelte.js'
import { t, formatNumber } from '../../stores/locale.svelte.js';

const gb = (v) => formatNumber(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const AI_MODEL_LABEL = '4B (E4B Q4_K_M)';
const MODEL_SIZE_TIER = 'medium';

function setRows(rowsEl, lines) {
    rowsEl.textContent = '';
    for (const line of lines) {
        const div = document.createElement('div');
        div.textContent = line;
        rowsEl.appendChild(div);
    }
}

export async function isAccelerationAvailable() {
    try {
        const info = await invoke('get_hardware_info');
        return info.acceleration_available === true;
    } catch {
        // fail safe if tauri command unavailable (e.g. running in browser devtools)
        return false;
    }
}


export async function runCompatCheck() {
    const btn       = document.getElementById('ai-compat-btn');
    const box       = document.getElementById('ai-compat-box');
    const rowsEl    = document.getElementById('ai-compat-rows');
    const verdictEl = document.getElementById('ai-compat-verdict');

    btn.disabled          = true;
    btn.textContent       = t('compat.checking');
    box.style.display     = 'block';
    rowsEl.textContent = '';
    const queryingEl = document.createElement('span');
    queryingEl.style.opacity = '0.5';
    queryingEl.textContent = t('compat.queryingHardware');
    rowsEl.appendChild(queryingEl);
    verdictEl.textContent = '';


    let info;
    try {
        info = await invoke('get_hardware_info');
    } catch (e) {
        rowsEl.textContent = t('compat.hardwareQueryFailed', { error: e });
        verdictEl.textContent = t('compat.couldNotReadHardware');
        verdictEl.style.color = 'var(--color-danger)';
        btn.disabled = false; btn.textContent = t('compat.runAgain');
        return;
    }

    // No usable GPU backend: Airbot won't work regardless of other specs, so fail here before any download.

    if (!info.acceleration_available) {
        setRows(rowsEl, [
            `${t('compat.gpu')}: ${info.gpu_name || t('compat.gpuNotDetected')}`,
            `${t('compat.vendor')}: ${info.gpu_vendor}`,
            `${t('compat.noBackend')}`,
            `  ${t('compat.airbotRequires')}`,
            `  ${t('compat.linuxNvidia')}`,
            `  ${t('compat.linuxVulkan')}`,
        ]);
        verdictEl.textContent = t('compat.notCompatible');
        verdictEl.style.color = 'var(--color-danger)';
        btn.disabled = false; btn.textContent = t('compat.runAgain');
        return;
    }


    const rows  = [];
    let   score = 0;

    rows.push(`${t('compat.gpu')}: ${info.gpu_name || t('compat.gpuNotIdentified')}`);
    rows.push(`${t('compat.vendor')}: ${_vendorLabel(info.gpu_vendor)}`);

    if (info.is_unified_memory) {
        rows.push(t('compat.unifiedNote1'));
        rows.push(t('compat.unifiedNote2'));
    }


    const storedVram   = settings.vram;
    let   rustVramGb   = info.gpu_vram_mb != null ? info.gpu_vram_mb / 1024 : null;
    let   detectedVram = null;

    if (rustVramGb != null) {
        if (!isNaN(storedVram)) {
            detectedVram = storedVram;
            rows.push(t('compat.vramSavedOverrideDetected', { saved: gb(detectedVram), detected: gb(rustVramGb) }));
        } else {
            detectedVram = rustVramGb;
            rows.push(t('compat.vram', { value: gb(detectedVram) }));
        }
    } else if (!isNaN(storedVram)) {
        detectedVram = storedVram;
        rows.push(t('compat.vramSavedOverride', { value: gb(detectedVram) }));
        document.getElementById('ai-vram-reset-btn').style.display = 'inline-flex';
    } else {
        setRows(rowsEl, rows);

        const vramCard = document.createElement('div');
        vramCard.style.marginTop = '10px';
        vramCard.style.padding = '10px';
        vramCard.style.borderRadius = '8px';
        vramCard.style.border = '1px solid var(--color-border)';
        vramCard.style.background = 'var(--color-surface-0)';

        const vramTitle = document.createElement('p');
        vramTitle.className = 'al-label';
        vramTitle.style.marginBottom = '6px';
        vramTitle.textContent = `${info.is_unified_memory ? t('compat.totalRamLabel') : t('compat.gpuVramLabel')} (GB)`;
        vramCard.appendChild(vramTitle);

        const vramHint = document.createElement('p');
        vramHint.className = 'al-hint-text';
        vramHint.style.marginBottom = '8px';
        vramHint.appendChild(document.createTextNode(info.is_unified_memory ? t('compat.ramHintUnified') : t('compat.ramHintGpu')));
        vramHint.appendChild(document.createElement('br'));
        vramHint.appendChild(document.createTextNode(t('compat.savedLocallyNote')));
        vramCard.appendChild(vramHint);

        const vramControls = document.createElement('div');
        vramControls.style.display = 'flex';
        vramControls.style.gap = '8px';
        vramControls.style.alignItems = 'center';
        vramControls.style.flexWrap = 'wrap';

        const vramInput = document.createElement('input');
        vramInput.type = 'number';
        vramInput.id = 'vram-input';
        vramInput.className = 'al-num-input';
        vramInput.min = '1';
        vramInput.max = '512';
        vramInput.step = '0.5';
        vramInput.placeholder = t('compat.example');
        vramInput.style.width = '80px';
        vramControls.appendChild(vramInput);

        const vramUnit = document.createElement('span');
        vramUnit.className = 'al-dim';
        vramUnit.textContent = 'GB';
        vramControls.appendChild(vramUnit);

        const vramConfirmBtn = document.createElement('button');
        vramConfirmBtn.className = 'al-btn al-btn-blue';
        vramConfirmBtn.id = 'vram-confirm-btn';
        vramConfirmBtn.textContent = t('compat.confirmContinue');
        vramControls.appendChild(vramConfirmBtn);

        const vramSkipBtn = document.createElement('button');
        vramSkipBtn.className = 'al-btn';
        vramSkipBtn.id = 'vram-skip-btn';
        vramSkipBtn.textContent = t('compat.skip');
        vramControls.appendChild(vramSkipBtn);

        vramCard.appendChild(vramControls);
        rowsEl.appendChild(vramCard);
        verdictEl.textContent = '';

        detectedVram = await new Promise(resolve => {
            document.getElementById('vram-confirm-btn').addEventListener('click', () => {
                const val = parseFloat(document.getElementById('vram-input').value);
                if (isNaN(val) || val <= 0) { showToast(t('compat.enterValidNumber'), 'warning'); return; }
                saveSetting('vram', val);
                resolve(val);
            });
            document.getElementById('vram-skip-btn').addEventListener('click', () => resolve(null));
        });

        if (detectedVram !== null) {
            rows.push(t('compat.vramUserDeclared', { value: gb(detectedVram) }));
            showToast(t('compat.vramSavedToast', { value: gb(detectedVram) }), 'info', 2000);
        } else {
            rows.push(t('compat.vramUnknownSkipped'));
        }
    }


    if (detectedVram !== null) {
        const tiers = MODEL_SIZE_TIER === 'large'
        ? [
            [10, 35, 'compat.tierComfortable'],
            [7,  24, 'compat.tierMinimumCloseApps'],
            [4,  10, 'compat.tierVeryLikelyFail'],
            [0,   2, 'compat.tierWillNotRun'],
        ]
        : MODEL_SIZE_TIER === 'medium' 
        ? [
            [8, 35, 'compat.tierExcellent'],
            [5, 26, 'compat.tierComfortable'],
            [3, 12, 'compat.tierTight'],
            [0,  2, '✗ Very likely to fail'],
        ]
        : [
            [6, 35, 'compat.tierExcellent'],
            [3, 26, 'compat.tierComfortable'],
            [2, 14, '⚠ Minimum viable. Close other apps'],
            [0,  3, '✗ Very likely to fail'],
        ];
        for (const [min, pts, label] of tiers) {
            if (detectedVram >= min) { score += pts; rows.push(t('compat.vramVerdict', { label: t(label) })); break; }
        }

        if (info.gpu_vendor === 'nvidia' || info.gpu_vendor === 'amd') {
            if      (detectedVram >= 16) { score += 10; rows.push(t('compat.gpuTierHigh')); }
            else if (detectedVram >= 8)  { score += 6;  rows.push(t('compat.gpuTierMid')); }
            else                         { score += 3;  rows.push(t('compat.gpuTierEntry')); }
        }
        if (info.gpu_vendor === 'apple' && detectedVram >= 8) score += 8;
    } else {
        score += 10;
    }


    const ramGb = info.system_ram_mb / 1024;
    rows.push(t('compat.systemRam', { value: gb(ramGb) }));

    if (info.is_unified_memory || info.gpu_vendor === 'intel') {
        rows.push(`  ${t('compat.sharedRamNote', { kind: info.is_unified_memory ? t('compat.appleSilicon') : t('compat.intelIntegratedGpu') })}`);
        if      (ramGb >= 24) score += 20;
        else if (ramGb >= 16) score += 16;
        else if (ramGb >= 8)  score += 13;
        else if (ramGb >= 4)  score +=  6;
    } else {
        if      (ramGb >= 16) score += 20;
        else if (ramGb >= 8)  score += 13;
        else if (ramGb >= 4)  score += 6;
    }


    rows.push(t('compat.cpuThreads', { count: info.cpu_threads }));
    if      (info.cpu_threads >= 8)  score += 10;
    else if (info.cpu_threads >= 4)  score +=  6;
    else                             score +=  2;

    // Metal/CUDA fastest; Vulkan universal but slightly slower.

    if (info.acceleration_backend === 'metal') {
        score += 10;
        rows.push(t('compat.backend', { name: 'Metal' }));
    } else if (info.acceleration_backend === 'cuda') {
        score += 8;
        rows.push(t('compat.backend', { name: 'CUDA' }));
    } else if (info.acceleration_backend === 'vulkan') {
        score += 5;
        rows.push(t('compat.backend', { name: 'Vulkan' }));
    }


    let verdictText, verdictColor, expectedTps;

    if (score >= 80) {
        verdictText  = t('compat.verdictExcellent');
        verdictColor = 'var(--color-success)';
        expectedTps  = '15–40';
    } else if (score >= 55) {
        verdictText  = t('compat.verdictGood');
        verdictColor = 'var(--color-success)';
        expectedTps  = '6–15';
    } else if (score >= 35) {
        verdictText  = t('compat.verdictModerate');
        verdictColor = 'var(--color-warning)';
        expectedTps  = '2–6';
    } else {
        verdictText  = t('compat.verdictLow');
        verdictColor = 'var(--color-danger)';
        expectedTps  = '<2';
    }

    setRows(rowsEl, rows);
    verdictEl.textContent = t('compat.verdictScore', { verdict: verdictText, score });
    verdictEl.style.color = verdictColor;

    btn.disabled    = false;
    btn.textContent = t('compat.runAgain');
    showToast(t('compat.checkComplete', { tps: expectedTps }), 'info', 4000);
}


function _vendorLabel(vendor) {
    return vendor === 'nvidia' ? t('compat.vendorNvidia')
         : vendor === 'amd'   ? t('compat.vendorAmd')
         : vendor === 'apple' ? t('compat.vendorApple')
         : vendor === 'intel' ? t('compat.vendorIntel')
         : t('compat.vendorUnknown');
}
