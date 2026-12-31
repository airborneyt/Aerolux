<!--
    Launchpad hardware diagnostics and manual overrides.

    Identification is inquiry-driven in Rust; this panel is only the view. It
    never guesses a protocol from a port name, and it never switches a stock
    Mk3 into Programmer Mode implicitly.
-->
<script>
import { impressionsDeviceConnected, impressionsDeviceDisconnected } from '../../lib/aerolux/impressions/index.js';
import { rememberSettingsCategory } from '../../lib/aerolux/remember-settings-category.js';
    import { onMount, onDestroy } from 'svelte';
    import { invoke } from '@tauri-apps/api/core';
    import { listen } from '@tauri-apps/api/event';
    import { writeText } from '@tauri-apps/plugin-clipboard-manager';
    import { showToast } from '../../lib/aerolux/toast.js';
    import { t } from '../../stores/locale.svelte.js';
    import { settings, saveSetting } from '../../stores/settings.svelte.js';
    import { pushLaunchpadOverrides } from '../../lib/aerolux/launchpad.js';

    let status = $state(null);
    let busy = $state(false);
    let unlisten = null;

    const MODEL_OPTIONS = [
        { id: '', label: 'Auto' },
        { id: 'pro_mk1', label: 'Pro (Mk1)' },
        { id: 'pro_mk3', label: 'Pro Mk3' },
        { id: 'launchpad_x', label: 'Launchpad X' },
        { id: 'mini_mk3', label: 'Mini Mk3' },
        { id: 'mk2', label: 'Mk2' },
    ];

    const FIRMWARE_OPTIONS = [
        { id: '', label: 'Auto' },
        { id: 'stock', label: 'Stock' },
        { id: 'performance_cfw', label: 'Performance CFW' },
        { id: 'corefw', label: 'CoreFW' },
    ];

    function apply(next) {
        if (next && typeof next === 'object') status = next;
    }

    async function setEndpoint(patch) {
        busy = true;
        try {
            apply(await invoke('launchpad_set_endpoint', {
                output: patch.output ?? overrides.output ?? null,
                input: patch.input ?? overrides.input ?? null,
            }));
        } finally {
            busy = false;
        }
    }

    async function refresh() {
        busy = true;
        try {
            apply(await invoke('launchpad_scan_devices'));
        } catch (err) {
            showToast?.(String(err), 'error');
        } finally {
            busy = false;
        }
    }

    async function loadStatus() {
        try {
            apply(await invoke('launchpad_status'));
        } catch {
            /* status is optional while the backend starts */
        }
    }

    async function setModel(model) {
        busy = true;
        try {
            await saveSetting('launchpad.model', model || null);
            apply(await invoke('launchpad_set_model', { model: model || null }));
        } finally {
            busy = false;
        }
    }

    async function setFirmware(firmware) {
        busy = true;
        try {
            await saveSetting('launchpad.firmware', firmware || null);
            apply(await invoke('launchpad_set_firmware', { firmware: firmware || null }));
        } finally {
            busy = false;
        }
    }

    async function connect(device) {
        busy = true;
        try {
            const next = await invoke('launchpad_connect', { output: device.output, input: device.input ?? null });
            apply(next);
            if (next?.active) impressionsDeviceConnected('launchpad', next.active.model);
        } catch (err) {
            showToast?.(String(err), 'error');
        } finally {
            busy = false;
        }
    }

    async function disconnect() {
        busy = true;
        try {
            apply(await invoke('launchpad_disconnect'));
            impressionsDeviceDisconnected('launchpad');
        } finally {
            busy = false;
        }
    }

    async function outputTest() {
        try {
            await invoke('launchpad_output_test');
        } catch (err) {
            showToast?.(String(err), 'error');
        }
    }

    async function clearLeds() {
        try {
            await invoke('launchpad_clear_leds', { all: true });
        } catch (err) {
            showToast?.(String(err), 'error');
        }
    }

    async function setProgrammerMode(enabled) {
        try {
            await invoke('launchpad_set_programmer_mode', { enabled });
        } catch (err) {
            showToast?.(String(err), 'error');
        }
    }

    async function copyDiagnostics() {
        try {
            const text = await invoke('launchpad_diagnostics_text');
            await writeText(text);
            showToast?.(t('settings.launchpad.copied'));
        } catch (err) {
            showToast?.(String(err), 'error');
        }
    }

    onMount(async () => {
        await pushLaunchpadOverrides();
        await loadStatus();
        unlisten = await listen('launchpad:devices-changed', () => {
            refresh();
        });
    });

    onDestroy(() => {
        unlisten?.();
    });

    let attempted = $state(false);

    $effect(() => {
        // Refresh once when the panel first appears; the listener handles the
        // rest. Kept separate from onMount so the panel works when mounted
        // inside an {#if} that is recreated. `attempted` (not `status`) gates
        // it so a failing backend cannot loop-refresh and spam toasts.
        if (!attempted && !busy) {
            attempted = true;
            refresh();
        }
    });

    const active = $derived(status?.active ?? null);
    const devices = $derived(status?.devices ?? []);
    const overrides = $derived(status?.overrides ?? {});
    const outputOptions = $derived([...new Set(devices.map(d => d.output).filter(Boolean))]);
    const inputOptions = $derived([...new Set(devices.map(d => d.input).filter(Boolean))]);

    function confidenceClass(c) {
        return c === 'confirmed' ? 'lp-confirmed' : c === 'inferred' ? 'lp-inferred' : 'lp-unknown';
    }
</script>

<div class="al-settings-subgroup-title">{t('settings.launchpad.title')}</div>
<div class="al-card">
    <div class="al-setting-row">
        <div>
            <div class="al-setting-label">{t('settings.launchpad.model')}</div>
            <div class="al-setting-desc">{t('settings.launchpad.modelDescription')}</div>
        </div>
        <select class="al-select" value={overrides.model ?? settings.launchpad.model ?? ''} disabled={busy}
            onchange={e => setModel(e.currentTarget.value)}>
            {#each MODEL_OPTIONS as option}
                <option value={option.id}>{option.label}</option>
            {/each}
        </select>
    </div>
    <div class="al-setting-row">
        <div>
            <div class="al-setting-label">{t('settings.launchpad.firmware')}</div>
            <div class="al-setting-desc">{t('settings.launchpad.firmwareDescription')}</div>
        </div>
        <select class="al-select" value={overrides.firmware ?? settings.launchpad.firmware ?? ''} disabled={busy}
            onchange={e => setFirmware(e.currentTarget.value)}>
            {#each FIRMWARE_OPTIONS as option}
                <option value={option.id}>{option.label}</option>
            {/each}
        </select>
    </div>

    <div class="al-setting-row">
        <div>
            <div class="al-setting-label">{t('settings.launchpad.endpoint')}</div>
            <div class="al-setting-desc">{t('settings.launchpad.endpointDescription')}</div>
        </div>
        <div class="lp-endpoints">
            <select class="al-select" value={overrides.output ?? ''} disabled={busy}
                aria-label={t('settings.launchpad.output')}
                onchange={e => setEndpoint({ output: e.currentTarget.value })}>
                <option value="">{t('settings.launchpad.autoOutput')}</option>
                {#each outputOptions as output}
                    <option value={output}>{output}</option>
                {/each}
            </select>
            <select class="al-select" value={overrides.input ?? ''} disabled={busy}
                aria-label={t('settings.launchpad.input')}
                onchange={e => setEndpoint({ input: e.currentTarget.value })}>
                <option value="">{t('settings.launchpad.autoInput')}</option>
                {#each inputOptions as input}
                    <option value={input}>{input}</option>
                {/each}
            </select>
        </div>
    </div>

    <div class="lp-actions">
        <button class="al-btn al-btn-sm" disabled={busy} onclick={refresh}>{t('settings.launchpad.refresh')}</button>
        <button class="al-btn al-btn-sm" onclick={outputTest} disabled={!active}>{t('settings.launchpad.outputTest')}</button>
        <button class="al-btn al-btn-sm" onclick={clearLeds} disabled={!active}>{t('settings.launchpad.clear')}</button>
        <button class="al-btn al-btn-sm" onclick={copyDiagnostics}>{t('settings.launchpad.copyDiagnostics')}</button>
        {#if active}
            <button class="al-btn al-btn-sm al-btn-danger" onclick={disconnect}>{t('settings.launchpad.disconnect')}</button>
        {/if}
    </div>

    {#if active}
        <div class="lp-active">
            <div class="lp-active-head">
                <span class="lp-badge {confidenceClass(active.confidence)}">{active.confidence}</span>
                <strong>{active.model_label}</strong>
                <span class="al-dim">·</span>
                <span>{active.firmware_label}</span>
                <span class="al-dim">·</span>
                <span>{active.protocol_label}</span>
            </div>
            <div class="al-dim lp-line">{t('settings.launchpad.activeEndpoint')}: {active.endpoint ?? '—'}
                ({active.endpoint_kind})</div>
            {#if active.identity}
                <div class="al-dim lp-line">
                    family {active.identity.family} · member {active.identity.member} ·
                    version {active.identity.version} ({active.identity.version_hex})
                </div>
            {/if}
            <div class="al-dim lp-line">
                RGB depth {active.capabilities?.rgb_depth ?? 0}-bit ·
                {active.capabilities?.led_count ?? 0} LEDs ·
                FastLED {active.capabilities?.fastled ? 'yes' : 'no'}
            </div>
            {#if active.programmer_mode_required}
                <div class="lp-warning">{t('settings.launchpad.programmerMode')}</div>
            {/if}
            {#if active.programmer_mode_required || active.programmer_mode_available}
                <div class="lp-actions">
                    <button class="al-btn al-btn-sm" onclick={() => setProgrammerMode(true)}>
                        {t('settings.launchpad.enterProgrammer')}
                    </button>
                    <button class="al-btn al-btn-sm" onclick={() => setProgrammerMode(false)}>
                        {t('settings.launchpad.leaveProgrammer')}
                    </button>
                </div>
            {/if}
            {#if active.warnings?.length}
                <ul class="lp-warnings">
                    {#each active.warnings as warning}<li>{warning}</li>{/each}
                </ul>
            {/if}
        </div>
    {/if}

    <div class="lp-devices">
        {#if devices.length === 0}
            <p class="al-dim lp-empty">{t('settings.launchpad.none')}</p>
        {:else}
            {#each devices as device}
                <div class="lp-device">
                    <div class="lp-device-row">
                        <span class="lp-badge {confidenceClass(device.confidence)}">{device.confidence}</span>
                        <strong>{device.model_label}</strong>
                        <span class="al-dim">{device.firmware_label}</span>
                        <span class="al-dim">· {device.protocol_label}</span>
                        {#if device.output === active?.endpoint}
                            <span class="lp-current">{t('settings.launchpad.connected')}</span>
                        {/if}
                    </div>
                    <div class="al-dim lp-line">{device.output}{#if device.input} → {device.input}{/if}</div>
                    {#if device.warnings?.length}
                        <details class="lp-details" use:rememberSettingsCategory={{ key: 'launchpad.details' }}>
                            <summary>{t('settings.launchpad.warnings', { count: device.warnings.length })}</summary>
                            <ul class="lp-warnings">
                                {#each device.warnings as warning}<li>{warning}</li>{/each}
                            </ul>
                        </details>
                    {/if}
                    <div class="lp-actions">
                        <button class="al-btn al-btn-sm" disabled={busy} onclick={() => connect(device)}>
                            {t('settings.launchpad.connect')}
                        </button>
                    </div>
                </div>
            {/each}
        {/if}
    </div>
</div>

<style>
    .lp-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .lp-endpoints { display: flex; flex-direction: column; gap: 6px; max-width: 280px; }
    .lp-active { margin-top: 12px; padding: 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-1); }
    .lp-active-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 12px; }
    .lp-line { font-size: 11px; margin-top: 4px; }
    .lp-badge { font-size: 9px; text-transform: uppercase; letter-spacing: .06em; padding: 1px 5px; border-radius: 999px; border: 1px solid currentColor; }
    .lp-confirmed { color: #3ecf8e; }
    .lp-inferred { color: #d8a12a; }
    .lp-unknown { color: var(--color-text-dim); }
    .lp-current { margin-left: auto; font-size: 10px; color: var(--color-accent); }
    .lp-warning { margin-top: 8px; font-size: 11px; color: #d8a12a; }
    .lp-warnings { margin: 6px 0 0; padding-left: 16px; font-size: 11px; color: var(--color-text-dim); }
    .lp-devices { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }
    .lp-device { padding: 8px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-2); }
    .lp-device-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 12px; }
    .lp-details { margin-top: 4px; font-size: 11px; color: var(--color-text-dim); }
    .lp-empty { font-size: 12px; }
</style>
