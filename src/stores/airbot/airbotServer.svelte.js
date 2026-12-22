import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { llamaServer, initLlamaServerStore } from '../llama-server.svelte.js';
import { syncAirbotModel } from './airbot.svelte.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { t } from '../locale.svelte.js';

export const airbotServer = $state({
    step: null, 
    progress: { binary: 0, model: 0, mmproj: 0 },
    paths: null,
    installed: false,
});

const CTX_SIZE = 16384;

export async function refreshAirbotInstall() {
    try {
        airbotServer.paths = await invoke('get_llama_paths');
    } catch {
        airbotServer.paths = null;
    }
    airbotServer.installed = !!(airbotServer.paths?.binary_path && airbotServer.paths?.model_path);
    return airbotServer.installed;
}

async function runStep(step, fn, failKey) {
    airbotServer.step = step;
    airbotServer.progress = { binary: 0, model: 0, mmproj: 0 };
    try {
        await fn();
        return true;
    } catch (e) {
        showToast(t(failKey, { error: e }), 'error', 6000);
        return false;
    } finally {
        airbotServer.step = null;
    }
}

async function ensureInstalled() {
    await refreshAirbotInstall();
    if (airbotServer.installed) return true;

    if (!airbotServer.paths?.binary_path) {
        const hardware = await invoke('get_hardware_info').catch(() => null);
        if (!hardware?.acceleration_available) {
            showToast(t('toasts.airbot.hardwareRequired'), 'error', 5000);
            return false;
        }
        if (!(await runStep('engine', () => invoke('download_llama_binary'), 'toasts.airbot.engineDownloadFailed'))) return false;
    }
    if (!airbotServer.paths?.model_path) {
        if (!(await runStep('model', () => invoke('download_llama_model'), 'toasts.airbot.modelDownloadFailed'))) return false;
    }
    return refreshAirbotInstall();
}

export async function setupAirbotModel() {
    if (await ensureInstalled()) showToast(t('toasts.airbot.modelSetUp'), 'success', 2500);
}

export async function startAirbotServer() {
    if (llamaServer.ready || llamaServer.busy) return;
    if (!(await ensureInstalled())) return;
    try {
        await invoke('llama_start_server', {
            binaryPath: airbotServer.paths.binary_path,
            modelPath: airbotServer.paths.model_path,
            mmprojPath: airbotServer.paths.mmproj_path,
            ctxSize: CTX_SIZE,
            enableThinking: false,
            reasoningBudget: 0,
        });
    } catch (e) {
        showToast(t('toasts.airbot.failedToStart', { error: e }), 'error', 6000);
    }
}

export async function stopAirbotServer() {
    try {
        await invoke('llama_stop_server');
    } catch (e) {
        showToast(t('toasts.airbot.failedToStop', { error: e }), 'error', 4000);
    }
}

export async function deleteAirbotModel() {
    try {
        await invoke('delete_llama_model');
        await refreshAirbotInstall();
        showToast(t('toasts.airbot.modelDeleted'), 'info', 2500);
    } catch (e) {
        showToast(t('toasts.airbot.deleteFailed', { error: e }), 'error', 6000);
    }
}

let started = false;

export async function initAirbotServer() {
    if (started) return;
    started = true;
    await initLlamaServerStore();
    await listen('llama:download-progress', ({ payload }) => {
        if (payload.target in airbotServer.progress) airbotServer.progress[payload.target] = payload.percent;
    });
    const onServerChange = () => { syncAirbotModel({ force: true, quiet: true }).catch(() => {}); };
    for (const event of [
        'llama:server-ready', 'llama:server-failed', 'llama:server-crashed',
        'llama:server-starting', 'llama:server-stopped',
    ]) {
        await listen(event, onServerChange);
    }
    await refreshAirbotInstall();
    onServerChange();
}