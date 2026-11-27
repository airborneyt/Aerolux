// src/stores/airbotServer.svelte.js
// The one place that sets up, starts, stops and deletes the local Airbot server and model.
// Rust broadcasts server events to every window, so each window's llamaServer store stays in sync.
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { llamaServer, initLlamaServerStore } from './llama-server.svelte.js';
import { resetAirbotModel } from './airbot.svelte.js';
import { showToast } from '../lib/aerolux/toast.js';

export const airbotServer = $state({
    step: null,                                    // 'engine' | 'model' while a download runs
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

async function runStep(step, fn, failMsg) {
    airbotServer.step = step;
    airbotServer.progress = { binary: 0, model: 0, mmproj: 0 };
    try {
        await fn();
        return true;
    } catch (e) {
        showToast(`${failMsg}: ${e}`, 'error', 6000);
        return false;
    } finally {
        airbotServer.step = null;
    }
}

// Downloads whatever is missing. Returns true once the engine and model are on disk.
async function ensureInstalled() {
    await refreshAirbotInstall();
    if (airbotServer.installed) return true;

    if (!airbotServer.paths?.binary_path) {
        const hardware = await invoke('get_hardware_info').catch(() => null);
        if (!hardware?.acceleration_available) {
            showToast('Hardware acceleration is required for Airbot.', 'error', 5000);
            return false;
        }
        if (!(await runStep('engine', () => invoke('download_llama_binary'), 'Engine download failed'))) return false;
    }
    if (!airbotServer.paths?.model_path) {
        if (!(await runStep('model', () => invoke('download_llama_model'), 'Model download failed'))) return false;
    }
    return refreshAirbotInstall();
}

export async function setupAirbotModel() {
    if (await ensureInstalled()) showToast('Airbot model is set up', 'success', 2500);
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
        showToast(`Failed to start Airbot: ${e}`, 'error', 6000);
    }
}

export async function stopAirbotServer() {
    try {
        await invoke('llama_stop_server');
    } catch (e) {
        showToast(`Failed to stop Airbot: ${e}`, 'error', 4000);
    }
}

export async function deleteAirbotModel() {
    try {
        await invoke('delete_llama_model');
        await refreshAirbotInstall();
        showToast('Airbot model deleted', 'info', 2500);
    } catch (e) {
        showToast(`Could not delete the model: ${e}`, 'error', 6000);
    }
}

let started = false;

// Safe to call from every component and window; only the first call sets up listeners.
export async function initAirbotServer() {
    if (started) return;
    started = true;
    await initLlamaServerStore();
    await listen('llama:download-progress', ({ payload }) => {
        if (payload.target in airbotServer.progress) airbotServer.progress[payload.target] = payload.percent;
    });
    await listen('llama:server-stopped', () => { resetAirbotModel().catch(() => {}); });
    await refreshAirbotInstall();
}