<!-- src/components/studio/NoteMirror.svelte -->
<!-- interactive tiled vlp view for the note node editor -->
<script>
import { kinetic } from '../../stores/kinetic.svelte.js';
import { DEVICE_FOOTPRINT } from '../../lib/aerolux/kinetic/devicePlacement.js';
import { computeBounds, computeFitScale } from '../../lib/aerolux/kinetic/mirrorLayout.js';
import VirtualLP from '../shared/VirtualLP.svelte';

let { frames = new Map(), pressed = new Map(), onPress = () => {}, onRelease = () => {}, onCancel = () => {}, activeDeviceId = null } = $props();

const enabledDevices = $derived(kinetic.devices.filter(d => d.enabled));
const bounds = $derived(computeBounds(enabledDevices));

let containerW = $state(0);
let containerH = $state(0);
const scale = $derived(computeFitScale(containerW, containerH, bounds.width, bounds.height));
const tileSize = $derived(DEVICE_FOOTPRINT.width * scale);
</script>

<div class="nm-wrap" bind:clientWidth={containerW} bind:clientHeight={containerH}>
    {#if !enabledDevices.length}
        <p class="al-hint-text">No enabled devices. Add one from the Stage.</p>
    {:else}
        <div class="nm-canvas" style="width:{bounds.width * scale}px; height:{bounds.height * scale}px">
            {#each enabledDevices as device (device.id)}
                <div class="nm-device {activeDeviceId && activeDeviceId !== device.id ? 'dimmed' : ''}" style="left:{(device.position.x - bounds.minX) * scale}px; top:{(device.position.y - bounds.minY) * scale}px; width:{tileSize}px; height:{tileSize}px;">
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
                    <div class="nm-label">{device.instanceNo}{#if device.isPrimary} ★{/if}</div>
                </div>
            {/each}
        </div>
    {/if}
</div>

<style>
.nm-wrap { display: flex; align-items: center; justify-content: center; width: 100%; flex: 1; min-height: 0; overflow: hidden; padding: 16px; box-sizing: border-box; }
.nm-canvas { position: relative; flex-shrink: 0; }
.nm-device { position: absolute; display: flex; align-items: center; justify-content: center; }
.nm-device.dimmed { opacity: 0.18; pointer-events: none; }
.nm-rotator { display: flex; transition: transform var(--duration-base, 200ms) var(--ease-smooth, ease); }
.nm-label { position: absolute; left: 0; bottom: 0; padding: 2px 4px; background: rgba(0,0,0,0.2); font: 8px 'Geist Mono', monospace; color: rgba(255,255,255,0.75); pointer-events: none; }
</style>