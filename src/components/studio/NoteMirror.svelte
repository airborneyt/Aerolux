<!-- src/components/studio/NoteMirror.svelte -->
<!-- the stage is a recessed well on a dot grid: the same language as the spline mirror, so the device is always the object, never the surface -->
<script>
import { kinetic } from '../../stores/kinetic.svelte.js';
import { DEVICE_FOOTPRINT } from '../../lib/aerolux/kinetic/devicePlacement.js';
import { computeBounds, computeFitScale } from '../../lib/aerolux/kinetic/mirrorLayout.js';
import VirtualLP from '../shared/VirtualLP.svelte';
import { t } from '../../stores/locale.svelte.js';

let {
    frames = new Map(),
    pressed = new Map(),
    onPress = () => {},
    onRelease = () => {},
    onCancel = () => {},
    activeDeviceId = null,
    compact = false,
} = $props();

const enabledDevices = $derived(kinetic.devices.filter(d => d.enabled));
const bounds = $derived(computeBounds(enabledDevices));

let containerW = $state(0);
let containerH = $state(0);

const edge = $derived(compact ? 8 : 18);
const scale = $derived(computeFitScale(containerW, containerH, bounds.width, bounds.height, { padding: edge }));
const tileSize = $derived(DEVICE_FOOTPRINT.width * scale);
</script>

<div class="nm" class:compact>
    <div
        class="nm-stage"
        role="group"
        aria-label={t('studio.mirror.virtualLaunchpads')}
        bind:clientWidth={containerW}
        bind:clientHeight={containerH}
    >
        {#if !enabledDevices.length}
            <div class="nm-empty">
                <svg class="nm-empty-icon" viewBox="0 0 28 28" aria-hidden="true">
                    <rect x="1" y="1" width="7" height="7" rx="2" />
                    <rect x="10.5" y="1" width="7" height="7" rx="2" />
                    <rect x="20" y="1" width="7" height="7" rx="2" />
                    <rect x="1" y="10.5" width="7" height="7" rx="2" />
                    <rect class="nm-empty-accent" x="10.5" y="10.5" width="7" height="7" rx="2" />
                    <rect x="20" y="10.5" width="7" height="7" rx="2" />
                    <rect x="1" y="20" width="7" height="7" rx="2" />
                    <rect x="10.5" y="20" width="7" height="7" rx="2" />
                    <rect x="20" y="20" width="7" height="7" rx="2" />
                </svg>
                <p class="nm-empty-title">{t('studio.mirror.noDevicesTitle')}</p>
                <p class="nm-empty-copy">{t('studio.mirror.noteEmptyCopy')}</p>
            </div>
        {:else}
            <div class="nm-canvas" style="width:{bounds.width * scale}px; height:{bounds.height * scale}px">
                {#each enabledDevices as device (device.id)}
                    <div
                        class="nm-device {activeDeviceId && activeDeviceId !== device.id ? 'dimmed' : ''}"
                        style="left:{(device.position.x - bounds.minX) * scale}px; top:{(device.position.y - bounds.minY) * scale}px; width:{tileSize}px; height:{tileSize}px;"
                    >
                        <div class="nm-rotator" style="transform:rotate({device.rotation}deg)">
                            <VirtualLP
                                sysexColors={frames.get(device.id) ?? new Map()}
                                pressedPads={pressed.get(device.id) ?? new Set()}
                                rotation={device.rotation}
                                size={tileSize}
                                interactive={true}
                                progmenu={false}
                                onPadPress={sx => onPress(device, sx)}
                                onPadRelease={sx => onRelease(device, sx)}
                                onPadCancel={sx => onCancel(device, sx)}
                            />
                        </div>
                        <div class="nm-label">
                            {device.instanceNo}
                            {#if device.isPrimary}<span class="nm-label-star" aria-label={t('studio.mirror.primary')}>★</span>{/if}
                        </div>
                    </div>
                {/each}
            </div>
        {/if}
    </div>
</div>

<style>
.nm {
    display:    flex;
    flex:       1;
    min-height: 0;
    min-width:  0;
    padding:    var(--space-3);
    box-sizing: border-box;
}
.nm.compact { padding: var(--space-2); }

/* recessed pad stage — the device sits in the well, not on the modal */
.nm-stage {
    position:        relative;
    display:         flex;
    flex:            1;
    align-items:     center;
    justify-content: center;
    min-width:       0;
    min-height:      0;
    overflow:        hidden;
    border:          1px solid var(--color-border);
    border-radius:   var(--radius-lg);
    background:      var(--color-surface-0);
    box-shadow:      inset 0 1px 2px rgba(0, 0, 0, 0.12);
}
.nm-stage::before {
    content:          '';
    position:         absolute;
    inset:            0;
    background-image: radial-gradient(circle, var(--color-border-bright) 1px, transparent 1px);
    background-size:  20px 20px;
    opacity:          0.45;
    pointer-events:   none;
}
.nm.compact .nm-stage::before { background-size: 16px 16px; opacity: 0.3; }

.nm-canvas { position: relative; z-index: 1; flex-shrink: 0; }

.nm-device {
    position:        absolute;
    display:         flex;
    align-items:     center;
    justify-content: center;
    transition:      opacity var(--duration-base) var(--ease-smooth);
}
.nm-device.dimmed { opacity: 0.2; pointer-events: none; }

.nm-rotator {
    display:    flex;
    transition: transform var(--duration-base) var(--ease-smooth);
}

/* on-media badge: the tiles stay dark in both themes, so this scrim and ink are theme-independent rather than surface tokens */
.nm-label {
    position:             absolute;
    left:                 4px;
    bottom:               4px;
    display:              inline-flex;
    align-items:          center;
    gap:                  3px;
    padding:              2px 5px;
    border:               1px solid rgba(255, 255, 255, 0.14);
    border-radius:        var(--radius-sm);
    background:           rgba(10, 13, 24, 0.68);
    color:                rgba(235, 231, 222, 0.88);
    font-size:            var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    line-height:          1.2;
    pointer-events:       none;
    backdrop-filter:      blur(8px);
    -webkit-backdrop-filter: blur(8px);
}
.nm-label-star { color: var(--color-accent); }
.nm.compact .nm-label { left: 2px; bottom: 2px; padding: 1px 4px; }

.nm-empty {
    position:        relative;
    z-index:         1;
    display:         flex;
    flex-direction:  column;
    align-items:     center;
    gap:             var(--space-2);
    padding:         var(--space-3);
    text-align:      center;
}
.nm-empty-icon { width: 28px; height: 28px; fill: var(--color-text-dim); }
.nm-empty-accent { fill: var(--color-accent); opacity: 0.9; }
.nm-empty-title { margin: 0; color: var(--color-text-secondary); font-size: var(--font-size-sm); font-weight: var(--font-weight-medium); }
.nm-empty-copy { max-width: 30ch; margin: 0; color: var(--color-text-secondary); font-size: var(--font-size-xs); line-height: var(--line-height-base); }

.nm.compact .nm-empty { gap: var(--space-1); padding: var(--space-2); }
.nm.compact .nm-empty-icon { width: 22px; height: 22px; }
.nm.compact .nm-empty-copy { font-size: var(--font-size-2xs); }
</style>
