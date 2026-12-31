<!-- src/components/velocity/OutputCard.svelte -->
<script>
import { trackGradientExport } from '../../lib/aerolux/impressions/index.js';
import { editor, gradResult } from '../../stores/velocity.svelte.js';
import { invoke } from '@tauri-apps/api/core';
import { pushHistory } from '../../stores/velocityActions.svelte.js';
import { toHex } from '../../lib/aerolux/velocity/palette.js';
import { gradToText, downloadText } from '../../lib/aerolux/utils.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { playSound } from '../../lib/aerolux/sound.js';
import OutputBar from './OutputBar.svelte';
import { encodeState, buildShareUrl } from '../../lib/aerolux/velocity/share.js';
import { onMount } from 'svelte';
import { t } from '../../stores/locale.svelte.js';

let { onOpenPresets, saveGradient = null } = $props();

let presetNameOpen  = $state(false);
let presetNameValue = $state('');

const gr = $derived(gradResult());

const outText = $derived(
    gr.map(g => `${g.step}, ${g.velocity};`).join('\n')
);

function isTyping(e) {
    const tag = e.target?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || e.target?.isContentEditable;
}
export async function onKeyDown(e) {
    if (isTyping(e)) return;

    if (e.key.toLowerCase() === 's' && e.shiftKey) {
        e.preventDefault();

        try {
            await sendGradient(
                gr.map(g => g.velocity)
            );
            showToast(t('toasts.velocity.gradientSent'), 'success', 2500);
        } catch (error) {
            console.error('Failed to send gradient:', error);
            showToast(t('toasts.velocity.couldNotSendGradient'), 'error', 2500);
        }
    }
}

export async function sendGradient(stops) {
    await invoke('send_gradient', {
        stops
    });
}

onMount(async () => window.addEventListener('keydown', onKeyDown));

function confirmSave() {
    if (!presetNameValue.trim()) { showToast(t('toasts.velocity.addNameFirst'), 'warning'); return; }
    if (saveGradient) {
        saveGradient(presetNameValue.trim());
    } else {
        showToast(t('toasts.velocity.presetManagerNotReady'), 'warning', 4000);
    }
    presetNameOpen = false;
    presetNameValue = '';
}

async function handleExport() {
    const text     = gradToText(gr);
    const filename = gr.map(g => g.velocity).join(' ');
    if (!await downloadText(text, filename)) return;
    trackGradientExport('text', gr, editor.palette);
    pushHistory({
        ts:        Date.now(),
        stops:     JSON.parse(JSON.stringify(editor.stops)),
        result:    [...gr],
        algorithm: editor.algorithm,
        easing:    editor.easing,
        steps:     editor.steps,
        hslDir:    editor.hslDir,
        hueShift:  editor.hueShift,
        tint:      { ...editor.tint },
        envelope:  { ...editor.envelope },
    });
    showToast(t('toasts.velocity.gradientExported'), 'success');
    playSound('exportSuccess');
}

function handleCopy() {
    navigator.clipboard.writeText(outText).then(() =>
        showToast(t('toasts.velocity.copiedToClipboard'), 'success', 1500)
    );
}

function copyVelocity(vel) {
    navigator.clipboard.writeText(String(vel)).then(() =>
        showToast(t('toasts.velocity.copiedVelocity', { velocity: vel }), 'info', 1500)
    );
}

function handleShare() {
    const state = {
        stops:    editor.stops,
        algorithm:editor.algorithm,
        easing:   editor.easing,
        hslDir:   editor.hslDir,
        steps:    editor.steps,
        hueShift: editor.hueShift,
        tint:     editor.tint,
        envelope: editor.envelope,
    };
    const encoded = encodeState(state);
    const url     = buildShareUrl(encoded);
    navigator.clipboard.writeText(url).then(() =>
        showToast(t('toasts.velocity.linkCopied'), 'success', 2000)
    );
}
</script>

<div class="al-card">
    <div class="al-card-header">
        <h3 class="al-card-title">{t('velocity.output')}</h3>

        <div style="display:flex;gap:6px;margin-left:auto;position:relative">
            <button class="al-btn" onclick={() => presetNameOpen = !presetNameOpen}
                title={t('velocity.saveAsPresetTitle')}>{t('common.save')}</button>
            <button class="al-btn" onclick={handleCopy}>{t('velocity.copy')}</button>
            <button class="al-btn al-btn-green" onclick={handleExport}>⬇ {t('velocity.exportTxt')}</button>
        </div>
    </div>

    {#if presetNameOpen}
        <div class="al-pm-name-prompt open">
            <input
                type="text"
                class="al-text-input"
                placeholder={t('velocity.namePresetPlaceholder')}
                maxlength="48"
                bind:value={presetNameValue}
                style="flex:1;min-width:0"
                onkeydown={e => {
                    if (e.key === 'Enter') confirmSave();
                    if (e.key === 'Escape') { presetNameOpen = false; presetNameValue = ''; }
                }}
            />
            <button class="al-btn al-btn-blue" onclick={confirmSave}>{t('common.save')}</button>
            <button class="al-btn" onclick={() => { presetNameOpen = false; presetNameValue = ''; }}>{t('common.cancel')}</button>
        </div>
    {/if}

    <OutputBar gradResult={gr} palette={editor.palette} height="28px" />

    <div id="out-chips">
        {#each gr as { step, velocity }}
            <span class="al-chip"
                onclick={() => copyVelocity(velocity)}
                title={t('velocity.velTitle', { velocity })}
            >{velocity}</span>
        {/each}
    </div>

    <div style="display:flex;width:100%">
        <textarea readonly spellcheck="false"
            style="width:100%;resize:none"
            rows={Math.min(gr.length, 8)}
        >{outText}</textarea>
    </div>

    <p class="al-hint-text" style="margin-top:4px">
        {t('velocity.outputHint')}
    </p>
</div>