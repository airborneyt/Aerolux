<!-- src/components/velocity/AirbotPanel.svelte -->
<script>
import { onMount, onDestroy } from 'svelte';
import { invoke }             from '@tauri-apps/api/core';
import { listen }             from '@tauri-apps/api/event';
import { open }               from '@tauri-apps/plugin-dialog';
import { readFile }           from '@tauri-apps/plugin-fs';

import { editor }             from '../../stores/velocity.svelte.js';
import { pushUndo }           from '../../stores/velocityActions.svelte.js';
import { llamaServer, setLlamaStatus, initLlamaServerStore } from '../../stores/llama-server.svelte.js';
import { aiRuntime, refreshAiRuntime, runtimeReady, externalGenerate } from '../../stores/airbot/aiRuntime.svelte.js';

import { toHex }              from '../../lib/aerolux/velocity/palette.js';
import { showToast }          from '../../lib/aerolux/toast.js';
import { playSound }          from '../../lib/aerolux/sound.js';
import { runCompatCheck, isAccelerationAvailable } from '../../lib/aerolux/compat.js';
import { colorToNearestPalette } from '../../lib/aerolux/velocity/airbot.js';
import { buildGradient }      from '../../lib/aerolux/velocity/gradient.js';
import { gradToText, safeFilename, downloadText } from '../../lib/aerolux/utils.js';
import { GENERATIVE_GRAMMAR } from '../../lib/aerolux/velocity/airbot-grammars.js';
import StatusPill             from '../shared/StatusPill.svelte';
import { t } from '../../stores/locale.svelte.js';

const external = $derived(aiRuntime.provider === 'external');
const ready    = $derived(runtimeReady());

let serverStatus     = $state('idle');
let serverStatusText = $state(t('airbot.gen.statusNotStarted'));
let downloadProgress = $state({ binary: 0, model: 0, mmproj: 0 });
let paths            = $state({ binary_path: null, model_path: null, mmproj_path: null });

function setStatus(s) {
    serverStatus = s;
    setLlamaStatus(s);
}

let attachedImage = $state(null);

async function pickImage() {
    try {
        const selected = await open({
            multiple: false,
            filters: [{ name: t('airbot.gen.imageFilterName'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
        });
        if (!selected) return;

        const bytes    = await readFile(selected);
        const ext      = selected.split('.').pop().toLowerCase();
        const mimeType = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg'
                       : ext === 'webp' ? 'image/webp'
                       : ext === 'gif'  ? 'image/gif'
                       : 'image/png';

        const b64     = btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
        const dataUrl = `data:${mimeType};base64,${b64}`;

        attachedImage = {
            dataUrl,
            mimeType,
            filename: selected.split('/').pop() ?? selected.split('\\').pop() ?? 'image',
            preview:  dataUrl,
        };

        if (!external && !paths.mmproj_path) {
            showToast(t('toasts.airbot.imageAttachedNoProj'), 'warning', 6000);
        } else {
            showToast(t('toasts.airbot.imageAttached'), 'success', 1500);
        }
    } catch (e) {
        showToast(t('toasts.airbot.imageLoadFailed', { error: e }), 'error');
    }
}

function clearImage() {
    attachedImage = null;
}

let generating   = $state(false);
let streamText   = $state('');
let currentGenId = $state('');
let tps          = $state(null);
let tokenCount   = $state(0);
let genStart     = 0;
let stopRequested = false;
let externalAbort = null;
let genWaiter     = null; 

function waitForGeneration(id) {
    return new Promise(resolve => { genWaiter = { id, resolve }; });
}
function settleGeneration(id) {
    if (genWaiter?.id === id) {
        genWaiter.resolve();
        genWaiter = null;
    }
}

let results = $state([]);

let prompt         = $state('');
let count          = $state(1);
let stopsOverride  = $state('');
let lengthOverride = $state('');

const PLACEHOLDER_KEYS = [
    'airbot.gen.phDesert',
    'airbot.gen.phOcean',
    'airbot.gen.phAurora',
    'airbot.gen.phNeon',
    'airbot.gen.phAutumn',
    'airbot.gen.phSnow',
    'airbot.gen.phBlossom',
    'airbot.gen.phSpace',
];
let phIdx        = $state(0);
let phVisible    = $state(true);
let phTimer      = null;
let inputFocused = $state(false);

onMount(() => {
    phTimer = setInterval(() => {
        if (inputFocused || prompt) return;
        phVisible = false;
        setTimeout(() => {
            phIdx     = (phIdx + 1) % PLACEHOLDER_KEYS.length;
            phVisible = true;
        }, 300);
    }, 4000);
});
const placeholder = $derived(t(PLACEHOLDER_KEYS[phIdx]));


function buildSystemPrompt(hasImage) {
    const imageNote = hasImage
        ? '\nAn image has been provided. Extract its dominant colours and mood to inform the gradient. Map the key colours to palette stops.'
        : '';
    return `/nothink
you are a JSON API. your entire response must be a single JSON object and nothing else. no words, notes, or explanation, only the JSON object itself, starting with { and ending with }.${imageNote}

Output this exact structure:
{
  "name": "string",
  "description": "string",
  "stops": [
    {"pos": 0.0, "r": 0, "g": 0, "b": 0},
    {"pos": 1.0, "r": 0, "g": 0, "b": 0}
  ],
  "length": 8,
  "algorithm": "rgb | lab | hsl | vivid | stepped",
  "hslDir": "shortest | longest",
  "easing": "linear | easeIn | easeOut | sCurve | cubicIn | cubicOut | sineIn | sineOut | sineBoth | expoIn | expoOut | bounce | elastic"
}

Rules:
- name: short gradient name, plain text
- description: one sentence, plain text
- stops: 2–8 entries, first pos must be 0.0, last must be 1.0
- r g b: integers 0–255
- length: integer 2–32
- algorithm: exactly one of: rgb lab hsl vivid stepped
- easing: exactly one of the listed values
- Output ONLY the JSON object. First character is {. Last character is }.

Algorithm advantages:
- rgb: simple and fast, but may produce muddy results
- lab: perceptually uniform, good for smooth gradients
- hsl: intuitive colour wheel control, great for rainbows
- vivid: maximises colourfulness
- stepped: hard colour bands, ideal for pixel art styles

Notes:
- if hsl is chosen, it travels the entire wheel between EVERY stop. this can lead to messy gradients if there are more than 2 stops.
- you must avoid colour repetition as much as possible. dont generate gradients based only on the prompt, also consider what the final output would be like.
- choosing any easing other than linear will lead to colour repetitions.
- stepped will repeat the colour of a stop until the next stop is reached. if you are using stepped, try to keep the length equal to the number of stops.`;
}

function buildUserContent(userPrompt, image) {
    if (!image) return userPrompt;
    return [
        { type: 'text',      text: userPrompt },
        { type: 'image_url', image_url: { url: image.dataUrl } },
    ];
}

function buildUserText(i, n, image) {
    const constraints = [];
    if (stopsOverride)  constraints.push(`Use exactly ${stopsOverride} colour stops.`);
    if (lengthOverride) constraints.push(`Set length to exactly ${lengthOverride}.`);
    const basePrompt = prompt.trim() || (image ? 'Generate a gradient inspired by the attached image.' : '');
    return [
        ...constraints,
        n > 1 ? `${basePrompt} (variation ${i + 1}, make it distinct)` : basePrompt,
    ].join(' ');
}

let unlistenToken, unlistenDone, unlistenError, unlistenProgress, unlistenReady, unlistenFailed;

onMount(async () => {
    await initLlamaServerStore();
    await refreshAiRuntime();

    switch (llamaServer.status) {
        case 'ready':    serverStatus = 'ready';    serverStatusText = t('airbot.gen.statusReady');            break;
        case 'starting': serverStatus = 'starting'; serverStatusText = t('airbot.gen.statusStarting');        break;
        case 'failed':   serverStatus = 'error';    serverStatusText = t('airbot.gen.statusFailed');  break;
        default:         serverStatus = 'idle';     serverStatusText = t('airbot.gen.statusNotStarted');
    }

    try { paths = await invoke('get_llama_paths'); } catch {}

    unlistenProgress = await listen('llama:download-progress', ({ payload }) => {
        if (payload.target === 'binary') downloadProgress.binary = payload.percent;
        if (payload.target === 'model')  downloadProgress.model  = payload.percent;
        if (payload.target === 'mmproj') downloadProgress.mmproj = payload.percent;
    });

    unlistenReady = await listen('llama:server-ready', () => {
        serverStatus     = 'ready';
        serverStatusText = t('airbot.gen.statusReady');
        showToast(t('toasts.airbot.airbotReady'), 'success');
        playSound('aiLoadSuccess');
    });
    unlistenFailed = await listen('llama:server-failed', ({ payload }) => {
        serverStatus     = 'error';
        serverStatusText = t('airbot.gen.failedToStartReason', { reason: payload?.reason ?? payload?.error ?? t('airbot.gen.unknownError') });
        showToast(t('toasts.airbot.failedToStartShort'), 'error');
    });

    unlistenToken = await listen('llama:token', ({ payload }) => {
        if (payload.generation_id !== currentGenId || payload.done) return;
        streamText += payload.delta;
        tokenCount++;
        if (tokenCount === 1) genStart = performance.now();
        if (tokenCount % 5 === 0) {
            const elapsed = (performance.now() - genStart) / 1000;
            tps = elapsed > 0 ? (tokenCount / elapsed).toFixed(1) : null;
        }
    });

    unlistenDone = await listen('llama:generation-done', ({ payload }) => {
        if (payload.generation_id === currentGenId) {
            handleGenerationComplete(payload.full_text, payload.finish_reason);
        }
        settleGeneration(payload.generation_id);
    });

    unlistenError = await listen('llama:generation-error', ({ payload }) => {
        settleGeneration(payload.generation_id);
        if (payload.generation_id !== currentGenId) return;
        showToast(t('toasts.airbot.generationFailed', { error: payload.error }), 'error');
        playSound('aiGenerateFail');
    });
});

onDestroy(() => {
    unlistenToken?.();
    unlistenDone?.();
    unlistenError?.();
    unlistenProgress?.();
    unlistenReady?.();
    unlistenFailed?.();
    clearInterval(phTimer);
    externalAbort?.abort();
});


async function ensureDownloaded() {
    paths = await invoke('get_llama_paths');

    if (!paths.binary_path) {
        const ok = await isAccelerationAvailable();
        if (!ok) {
            showToast(t('toasts.airbot.hardwareRequired'), 'error', 5000);
            return false;
        }
        setStatus('downloading-binary');
        serverStatusText = t('airbot.gen.downloadingEngine');
        try {
            await invoke('download_llama_binary');
            paths = await invoke('get_llama_paths');
        } catch (e) {
            setStatus('error');
            serverStatusText = t('airbot.gen.downloadFailedStatus', { error: e });
            showToast(t('toasts.airbot.binaryDownloadFailed', { error: e }), 'error');
            return false;
        }
    }

    if (!paths.model_path) {
        setStatus('downloading-model');
        serverStatusText = t('airbot.gen.downloadingModel');
        try {
            await invoke('download_llama_model');
            paths = await invoke('get_llama_paths');
        } catch (e) {
            setStatus('error');
            serverStatusText = t('airbot.gen.modelDownloadFailedStatus', { error: e });
            showToast(t('toasts.airbot.modelDownloadFailed', { error: e }), 'error');
            return false;
        }
    }

    return true;
}

async function startAirbot() {
    if (!(await ensureDownloaded())) return;

    setStatus('starting');
    serverStatusText = t('airbot.gen.statusStarting');
    try {
        await invoke('llama_start_server', {
            binaryPath:      paths.binary_path,
            modelPath:       paths.model_path,
            mmprojPath:      paths.mmproj_path,
            ctxSize:         16384,
            enableThinking:  false,
            reasoningBudget: 0,
        });
    } catch (e) {
        setStatus('error');
        serverStatusText = t('airbot.gen.failedStatus', { error: e });
        showToast(t('toasts.airbot.failedToStart', { error: e }), 'error');
    }
}

async function stopAirbot() {
    try {
        await invoke('llama_stop_server');
        setStatus('idle');
        serverStatusText = t('airbot.gen.stopped');
        showToast(t('toasts.airbot.airbotStopped'), 'info', 1500);
    } catch (e) {
        showToast(t('toasts.airbot.failedToStopGeneric', { error: e }), 'error');
    }
}

async function recheckEndpoint() {
    await refreshAiRuntime();
    if (aiRuntime.reachable) showToast(t('toasts.airbot.endpointReachable'), 'success', 1500);
    else showToast(aiRuntime.error || t('toasts.airbot.endpointUnreachable'), 'error', 4000);
}


async function generate() {
    if (!ready) {
        showToast(external ? t('toasts.airbot.externalNotReachable') : t('toasts.airbot.startAirbotFirst'), 'warning');
        return;
    }
    if (!prompt.trim() && !attachedImage) { showToast(t('toasts.airbot.enterThemeOrImage'), 'warning'); return; }

    const n     = Math.max(1, Math.min(20, count));
    const image = attachedImage;
    stopRequested = false;

    for (let i = 0; i < n; i++) {
        if (stopRequested) break;

        currentGenId = `gen-${Date.now()}-${i}`;
        streamText   = '';
        tokenCount   = 0;
        tps          = null;
        generating   = true;
        playSound('aiGenerating');

        const userText = buildUserText(i, n, image);
        try {
            if (external) await generateExternal(userText, image);
            else          await generateLocal(userText, image, i);
        } catch (e) {
            if (!stopRequested) showToast(t('toasts.airbot.generationNumberFailed', { index: i + 1, error: e?.message ?? e }), 'error');
        }
    }

    generating = false;
    if (results.length > 0) playSound('aiGenerateSuccess');
}

async function generateLocal(userText, image, i) {
    const done = waitForGeneration(currentGenId);
    try {
        await invoke('llama_generate', {
            request: {
                generation_id: currentGenId,
                messages: [
                    { role: 'system', content: buildSystemPrompt(!!image) },
                    { role: 'user',   content: buildUserContent(userText, image) },
                ],
                max_tokens:  600,
                temperature: Math.min(1.0, 0.4 + i * 0.05),
                json_schema: null,
                grammar:     GENERATIVE_GRAMMAR,
                stream:      true,
            },
        });
    } catch (e) {
        genWaiter = null;
        throw e;
    }
    await done;
}

async function generateExternal(userText, image) {
    externalAbort = new AbortController();
    try {
        const text = await externalGenerate([
            { role: 'system', content: buildSystemPrompt(!!image) },
            { role: 'user',   content: buildUserContent(userText, image) },
        ], { signal: externalAbort.signal });
        streamText = text;
        handleGenerationComplete(text, 'stop');
    } finally {
        externalAbort = null;
    }
}

function handleGenerationComplete(fullText, finishReason) {
    if (finishReason === 'abort') {
        generating = false;
        showToast(t('toasts.airbot.generationStopped'), 'warning');
        return;
    }

    try {
        const cleaned = fullText
            .replace(/<think>[\s\S]*?<\/think>/i, '')
            .replace(/^[^{]*/, '').replace(/}[^}]*$/, '}')
            .trim();

        const data = JSON.parse(cleaned);
        if (!data.stops || data.stops.length < 2) throw new Error('Fewer than 2 stops');

        data.stops = data.stops.map(s => ({
            pos: Math.max(0, Math.min(1, parseFloat(s.pos) || 0)),
            r:   Math.max(0, Math.min(255, Math.round(parseFloat(s.r) || 0))),
            g:   Math.max(0, Math.min(255, Math.round(parseFloat(s.g) || 0))),
            b:   Math.max(0, Math.min(255, Math.round(parseFloat(s.b) || 0))),
        }));
        data.stops.sort((a, b) => a.pos - b.pos);
        data.stops[0].pos = 0;
        data.stops[data.stops.length - 1].pos = 1;

        const VALID_ALGOS   = ['rgb', 'lab', 'hsl', 'vivid', 'stepped'];
        const VALID_EASINGS = ['linear', 'easeIn', 'easeOut', 'sCurve', 'cubicIn', 'cubicOut',
                               'sineIn', 'sineOut', 'sineBoth', 'expoIn', 'expoOut', 'bounce', 'elastic'];
        if (!VALID_ALGOS.includes(data.algorithm))         data.algorithm = 'rgb';
        if (!VALID_EASINGS.includes(data.easing))          data.easing    = 'linear';
        if (!['shortest', 'longest'].includes(data.hslDir)) data.hslDir   = 'shortest';

        const gradLen = lengthOverride
            ? parseInt(lengthOverride)
            : Math.max(2, Math.min(32, parseInt(data.length) || 32));

        const aiStops = data.stops.map((s, idx) => ({
            id:  idx,
            pos: s.pos,
            ci:  colorToNearestPalette(s.r, s.g, s.b, editor.palette),
        }));

        const velocities = buildGradient(
            aiStops, editor.palette, data.algorithm, data.easing,
            gradLen, editor.tint, editor.envelope,
            editor.antiRepeat, editor.hueShift, data.hslDir,
        );

        results = [...results, {
            id:          currentGenId,
            name:        data.name || t('airbot.gen.gradientFallback', { number: results.length + 1 }),
            description: data.description || '',
            stops:       data.stops,
            algorithm:   data.algorithm,
            easing:      data.easing,
            hslDir:      data.hslDir,
            velocities,
            _aiStops:    aiStops,
        }];

        showToast(count > 1 ? t('toasts.airbot.gradientOfDone', { current: results.length, total: count }) : t('toasts.airbot.gradientGenerated'), 'success', 1500);
    } catch (err) {
        showToast(t('toasts.airbot.parseError', { error: err.message }), 'error', 4000);
        console.warn('Generation parse error:', err, '\nRaw output:', fullText);
    }
}

function abort() {
    stopRequested = true;
    if (external) externalAbort?.abort();
    else invoke('llama_abort_generation', { generationId: currentGenId }).catch(() => {});
    generating = false;
    showToast(t('toasts.airbot.stopping'), 'info', 1000);
}

function loadResult(result) {
    pushUndo();
    const newStops = result._aiStops.map((s, i) => ({ ...s, id: editor.nextId + i }));
    editor.stops     = newStops;
    editor.algorithm = result.algorithm;
    editor.easing    = result.easing;
    editor.hslDir    = result.hslDir;
    editor.selStop   = newStops[0].id;
    editor.nextId   += newStops.length;
    showToast(t('toasts.airbot.loadedNamed', { name: result.name }), 'success');
}

function downloadResult(result) {
    const text = gradToText(result.velocities);
    const vels = result.velocities.map(v => v.velocity).join('_');
    downloadText(text, `${safeFilename(result.name)}_${vels}`);
    playSound('exportSuccess');
}

// jszip is in the bundle; a CDN script would clash with the content policy
async function bulkExport() {
    if (!results.length) return;
    try {
        const JSZip = (await import('jszip')).default;
        const zip   = new JSZip();
        results.forEach(r => {
            zip.file(`${safeFilename(r.name)}_${r.velocities.map(v => v.velocity).join('_')}`, gradToText(r.velocities));
        });
        const blob = await zip.generateAsync({ type: 'blob' });
        const a    = Object.assign(document.createElement('a'), {
            href:     URL.createObjectURL(blob),
            download: `Airbot_${Date.now()}.zip`,
        });
        a.click();
        URL.revokeObjectURL(a.href);
        showToast(t('toasts.airbot.bulkExportComplete'), 'success');
        playSound('downloadSuccess');
    } catch (err) {
        showToast(t('toasts.airbot.zipExportFailed', { error: err.message }), 'error');
    }
}


const statusDotState = $derived(
    external
        ? (aiRuntime.probing ? 'busy' : ready ? 'ok' : aiRuntime.error ? 'error' : '')
        : serverStatus === 'ready'                                              ? 'ok'    :
          serverStatus === 'starting' || serverStatus === 'downloading-binary'
          || serverStatus === 'downloading-model'                               ? 'busy'  :
          serverStatus === 'error'                                              ? 'error' : ''
);

const statusText = $derived(
    external
        ? (aiRuntime.probing ? t('airbot.gen.checkingEndpoint')
          : ready            ? t('airbot.gen.externalModel', { model: aiRuntime.external.model || t('airbot.gen.progressModel') })
          :                    (aiRuntime.error || t('airbot.gen.endpointNotReachable')))
        : serverStatusText
);
</script>

<div class="al-card-header">
    <h3 class="al-card-title">
        Airbot <span class="al-logo-sub">{t('airbot.gen.generative')}</span>
    </h3>
    <StatusPill state={statusDotState} text={statusText} />
</div>

<div class="al-ai-controls" style="margin-bottom:10px">
    {#if external}
        <span class="al-dim" style="font-size:12px">
            {t('airbot.gen.usingExternal')}
        </span>
        <button class="al-btn" onclick={recheckEndpoint} disabled={aiRuntime.probing}>
            {aiRuntime.probing ? t('airbot.gen.checking') : t('airbot.gen.checkConnection')}
        </button>
    {:else}
        <button class="al-btn" id="ai-compat-btn" onclick={runCompatCheck}>
            {t('airbot.gen.compatibilityCheck')}
        </button>

        {#if serverStatus === 'idle' || serverStatus === 'error'}
            <button class="al-btn al-btn-blue" onclick={startAirbot}>{t('airbot.gen.startAirbot')}</button>
        {:else if serverStatus === 'ready'}
            <button class="al-btn" onclick={stopAirbot}>{t('airbot.stop')}</button>
        {:else}
            <button class="al-btn" disabled>
                {serverStatus === 'downloading-binary' ? t('airbot.gen.downloadingEngineShort')
                 : serverStatus === 'downloading-model' ? t('airbot.gen.downloadingModelShort')
                 : t('airbot.gen.startingShort')}
            </button>
        {/if}
    {/if}
</div>

{#if !external}
    <div class="al-compat-box" id="ai-compat-box" style="display:none">
        <div id="ai-compat-rows"></div>
        <div id="ai-compat-verdict"></div>
    </div>

    {#if serverStatus === 'downloading-binary' || serverStatus === 'downloading-model'}
        <div style="margin-bottom:12px">
            {#if serverStatus === 'downloading-binary'}
                <div class="al-progress-header">
                    <span class="al-label">{t('airbot.gen.progressEngine')}</span>
                    <span class="al-val">{downloadProgress.binary}%</span>
                </div>
                <div class="al-progress-track">
                    <div class="al-progress-fill" style="width:{downloadProgress.binary}%"></div>
                </div>
            {/if}
            {#if serverStatus === 'downloading-model'}
                <div class="al-progress-header" style="margin-top:8px">
                    <span class="al-label">{t('airbot.gen.progressModel')}</span>
                    <span class="al-val">{downloadProgress.model}%</span>
                </div>
                <div class="al-progress-track">
                    <div class="al-progress-fill" style="width:{downloadProgress.model}%"></div>
                </div>
                {#if downloadProgress.mmproj > 0}
                    <div class="al-progress-header" style="margin-top:4px">
                        <span class="al-label">{t('airbot.gen.progressProjector')}</span>
                        <span class="al-val">{downloadProgress.mmproj}%</span>
                    </div>
                    <div class="al-progress-track">
                        <div class="al-progress-fill" style="width:{downloadProgress.mmproj}%"></div>
                    </div>
                {/if}
            {/if}
        </div>
    {/if}
{/if}

{#if attachedImage}
    <div class="ab-image-preview">
        <img src={attachedImage.preview} alt={attachedImage.filename} class="ab-image-thumb" />
        <div class="ab-image-meta">
            <span class="ab-image-name">{attachedImage.filename}</span>
            {#if !external}
                <span class="al-dim" style="font-size:10px">
                    {paths.mmproj_path ? t('airbot.gen.visionReady') : t('airbot.gen.noMmproj')}
                </span>
            {/if}
        </div>
        <button class="al-btn al-btn-ghost ab-image-clear" onclick={clearImage}
            title={t('airbot.gen.removeImage')} disabled={generating}>×</button>
    </div>
{/if}

<div class="al-prompt-row">
    <input
        class="al-text-input ag-prompt-input"
        type="text"
        placeholder={placeholder}
        bind:value={prompt}
        class:ag-ph-visible={!prompt && phVisible}
        disabled={!ready || generating}
        onfocus={() => inputFocused = true}
        onblur={()  => inputFocused = false}
        onkeydown={e => e.key === 'Enter' && !generating && generate()}
    />
    <button
        class="al-btn ab-attach-btn"
        class:ab-attach-btn--active={!!attachedImage}
        onclick={pickImage}
        disabled={!ready || generating}
        title={attachedImage ? t('airbot.gen.changeImage') : t('airbot.gen.attachImage')}
    >🖼</button>

    {#if generating}
        <button class="al-btn al-btn-danger" onclick={abort}>✕ {t('airbot.stop')}</button>
    {:else}
        <button class="al-btn al-btn-blue" disabled={!ready} onclick={generate}>{t('airbot.action.generate')}</button>
    {/if}
</div>

<div class="al-ai-options" style="margin-bottom:10px">
    <div class="al-option-group">
        <span class="al-label">{t('airbot.gen.countLabel')}</span>
        <input type="number" class="al-num-input" min="1" max="20" bind:value={count}
            disabled={!ready || generating} />
    </div>
    <div class="al-option-group">
        <span class="al-label">{t('airbot.gen.stopsLabel')}</span>
        <input type="number" class="al-num-input" min="2" max="8" placeholder={t('airbot.gen.autoPlaceholder')}
            bind:value={stopsOverride} disabled={!ready || generating} />
    </div>
    <div class="al-option-group">
        <span class="al-label">{t('airbot.gen.lengthLabel')}</span>
        <input type="number" class="al-num-input" min="2" max="32" placeholder={t('airbot.gen.autoPlaceholder')}
            bind:value={lengthOverride} disabled={!ready || generating} />
    </div>
</div>

{#if generating && streamText}
    <div style="margin-bottom:8px">
        <div class="al-stream-header">
            <span class="al-label">{t('airbot.gen.generating')}</span>
            <div class="al-tps-badge">
                <span>{tps ?? '—'}</span>
                <span class="al-dim">tok/s</span>
                <span class="al-dim">{t('airbot.gen.tokenCount', { count: tokenCount })}</span>
            </div>
        </div>
        <pre class="al-stream-pre">{streamText}</pre>
    </div>
{/if}

{#if results.length}
    <div class="al-card-header" style="margin-top:12px">
        <p class="al-label" style="margin:0">{t('airbot.gen.generatedGradients')}</p>
        <div style="display:flex;gap:6px">
            {#if results.length > 1}
                <button class="al-btn al-btn-green" onclick={bulkExport}>{t('airbot.gen.bulkZip')}</button>
            {/if}
            <button class="al-btn" onclick={() => results = []}>{t('airbot.clearAll')}</button>
        </div>
    </div>

    {#each results as result (result.id)}
        {@const palette = editor.palette}
        <div class="al-ai-card">
            <div class="al-ai-bar">
                {#each result.velocities as { velocity }}
                    {@const c = palette[velocity] ?? palette[0]}
                    <div style="background:{toHex(c.r, c.g, c.b)}"></div>
                {/each}
            </div>
            <div class="al-ai-name">{result.name}</div>
            <div class="al-ai-desc">{result.description}</div>
            <div class="al-ai-btns">
                <button class="al-btn" onclick={() => loadResult(result)}>{t('airbot.gen.loadIntoEditor')}</button>
                <button class="al-btn al-btn-green" onclick={() => downloadResult(result)}>{t('airbot.gen.download')}</button>
            </div>
        </div>
    {/each}
{/if}

<style>
.ag-prompt-input { flex: 1; min-width: 0; }
.ag-prompt-input::placeholder { transition: opacity var(--duration-base) var(--ease-smooth); }
.ag-prompt-input:not(.ag-ph-visible)::placeholder { opacity: 0; }

.ab-attach-btn {
    flex-shrink: 0;
    font-size:   15px;
    padding:     0 10px;
}
.ab-attach-btn--active {
    background:   var(--color-accent-subtle)  !important;
    border-color: var(--color-accent-border)  !important;
    box-shadow:   var(--glow-accent)          !important;
}

.ab-image-preview {
    display:       flex;
    align-items:   center;
    gap:           10px;
    padding:       8px 10px;
    margin-bottom: 8px;
    border:        1px solid var(--color-border-bright);
    border-radius: var(--radius-md);
    background:    var(--color-surface-1);
}
.ab-image-thumb {
    width:         48px;
    height:        48px;
    object-fit:    cover;
    border-radius: var(--radius-sm);
    border:        1px solid var(--color-border);
    flex-shrink:   0;
}
.ab-image-meta {
    display:        flex;
    flex-direction: column;
    gap:            3px;
    flex:           1;
    min-width:      0;
}
.ab-image-name {
    font-size:     var(--font-size-xs);
    font-weight:   var(--font-weight-medium);
    white-space:   nowrap;
    overflow:      hidden;
    text-overflow: ellipsis;
}
.ab-image-clear {
    flex-shrink: 0;
    font-size:   16px;
    padding:     0 8px;
    opacity:     0.5;
}
.ab-image-clear:hover { opacity: 1; }
</style>
