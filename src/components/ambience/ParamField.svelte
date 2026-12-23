<!-- src/components/ambience/ParamField.svelte -->
<script>
import { act, setLayer } from '../../stores/ambience.svelte.js';
import { rgb63ToHex, hexToRgb63 } from '../../lib/aerolux/ambience/ambienceColour.js';
import { t } from '../../stores/locale.svelte.js';

let { layerId, param, field = 'param' } = $props();

const uid = $derived(`${layerId}-${param.key}`);

const LABEL_KEYS = {
    'Arm width': 'ambience.paramLabel.armWidth', 'Arms': 'ambience.paramLabel.arms',
    'Bands': 'ambience.paramLabel.bands', 'Brightness': 'ambience.paramLabel.brightness',
    'Cell colour': 'ambience.paramLabel.cellColour', 'Colour': 'ambience.paramLabel.colour',
    'Colour A': 'ambience.paramLabel.colourA', 'Colour B': 'ambience.paramLabel.colourB',
    'Colour C': 'ambience.paramLabel.colourC', 'Colour drift': 'ambience.paramLabel.colourDrift',
    'Compressed day': 'ambience.paramLabel.compressedDay', 'Curtain blue': 'ambience.paramLabel.curtainBlue',
    'Curtain green': 'ambience.paramLabel.curtainGreen', 'Curtain violet': 'ambience.paramLabel.curtainViolet',
    'Decay': 'ambience.paramLabel.decay', 'Density': 'ambience.paramLabel.density',
    'Diffusion A': 'ambience.paramLabel.diffusionA', 'Diffusion B': 'ambience.paramLabel.diffusionB',
    'Direction': 'ambience.paramLabel.direction', 'Drift': 'ambience.paramLabel.drift',
    'Drum response': 'ambience.paramLabel.drumResponse', 'Echo trail': 'ambience.paramLabel.echoTrail',
    'Effect': 'ambience.paramLabel.effect', 'Empty colour': 'ambience.paramLabel.emptyColour',
    'Feed': 'ambience.paramLabel.feed', 'Flow': 'ambience.paramLabel.flow',
    'Flow detail': 'ambience.paramLabel.flowDetail', 'Flow speed': 'ambience.paramLabel.flowSpeed',
    'Generated program': 'ambience.paramLabel.generatedProgram', 'High colour': 'ambience.paramLabel.highColour',
    'Idle glow': 'ambience.paramLabel.idleGlow', 'Inner colour': 'ambience.paramLabel.innerColour',
    'Interval': 'ambience.paramLabel.interval', 'Kill': 'ambience.paramLabel.kill',
    'Latitude': 'ambience.paramLabel.latitude', 'Longitude': 'ambience.paramLabel.longitude',
    'Low colour': 'ambience.paramLabel.lowColour', 'Maximum': 'ambience.paramLabel.maximum',
    'Mid colour': 'ambience.paramLabel.midColour', 'Minimum': 'ambience.paramLabel.minimum',
    'Movement': 'ambience.paramLabel.movement', 'Night': 'ambience.paramLabel.night',
    'Night colour': 'ambience.paramLabel.nightColour', 'Night horizon': 'ambience.paramLabel.nightHorizon',
    'Night starts at': 'ambience.paramLabel.nightStartsAt', 'Night zenith': 'ambience.paramLabel.nightZenith',
    'Onset response': 'ambience.paramLabel.onsetResponse', 'Outer colour': 'ambience.paramLabel.outerColour',
    'Pattern colour': 'ambience.paramLabel.patternColour', 'Period': 'ambience.paramLabel.period',
    'Rain colour': 'ambience.paramLabel.rainColour', 'Ring thickness': 'ambience.paramLabel.ringThickness',
    'Ring width': 'ambience.paramLabel.ringWidth', 'Rings': 'ambience.paramLabel.rings',
    'Ripple colour': 'ambience.paramLabel.rippleColour', 'Rotation': 'ambience.paramLabel.rotation',
    'Season brightness': 'ambience.paramLabel.seasonBrightness', 'Season richness': 'ambience.paramLabel.seasonRichness',
    'Season warmth': 'ambience.paramLabel.seasonWarmth', 'Seasonal strength': 'ambience.paramLabel.seasonalStrength',
    'Second colour': 'ambience.paramLabel.secondColour', 'Seed': 'ambience.paramLabel.seed',
    'Seed density': 'ambience.paramLabel.seedDensity', 'Sensitivity': 'ambience.paramLabel.sensitivity',
    'Shape': 'ambience.paramLabel.shape', 'Solar offset': 'ambience.paramLabel.solarOffset',
    'Sparkle': 'ambience.paramLabel.sparkle', 'Speed': 'ambience.paramLabel.speed',
    'Star colour': 'ambience.paramLabel.starColour', 'Stereo spread': 'ambience.paramLabel.stereoSpread',
    'Streak length': 'ambience.paramLabel.streakLength', 'Tightness': 'ambience.paramLabel.tightness',
    'Twinkle': 'ambience.paramLabel.twinkle', 'Vocal response': 'ambience.paramLabel.vocalResponse',
    'Warp': 'ambience.paramLabel.warp', 'Width': 'ambience.paramLabel.width',
    'Wrap edges': 'ambience.paramLabel.wrapEdges',
};
const OPTION_KEYS = {
    normal: 'ambience.blend.normal', add: 'ambience.blend.add', multiply: 'ambience.blend.multiply',
    screen: 'ambience.blend.screen', max: 'ambience.blend.max',
    off: 'ambience.option.off', on: 'ambience.option.on', dim: 'ambience.option.dim',
    custom: 'ambience.option.custom', sunset: 'ambience.option.sunset', civil: 'ambience.option.civil',
    nautical: 'ambience.option.nautical', astronomical: 'ambience.option.astronomical',
    solid: 'ambience.option.solid', vertical: 'ambience.option.vertical', horizontal: 'ambience.option.horizontal',
    drift: 'ambience.option.drift', linear: 'ambience.option.linear', radial: 'ambience.option.radial',
};
const displayLabel = $derived(LABEL_KEYS[param.label] ? t(LABEL_KEYS[param.label]) : param.label);
function displayOption(option) {
    const key = OPTION_KEYS[option];
    if (key) return t(key);
    if (MODE_IDS.has(option)) return catalogueText(`ambience.catalog.mode.${option}`, option);
    return option;
}

const HINT_KEYS = {
    '0 follows the real sun. 10 plays a full day in ten minutes.': 'ambience.catalog.hint.compressedDay',
    'A validated Visual Grammar program (JSON). Edit it in the Generative panel; invalid programs are refused.': 'ambience.catalog.hint.generatedProgram',
    'Aesthetic season shift. 0 turns it off.': 'ambience.catalog.hint.aestheticSeasonShift',
    'Afterimage left by repeated motifs. Higher is longer; kept subtle by default so the effect itself stays readable.': 'ambience.catalog.hint.afterimage',
    'Angular half-width of the arm.': 'ambience.catalog.hint.armHalfWidth',
    'Axis the colours run along.': 'ambience.catalog.hint.axisColours',
    'Bright end of the breath.': 'ambience.catalog.hint.brightEnd',
    'Chance a cell starts alive.': 'ambience.catalog.hint.cellAliveChance',
    'Changes the drop pattern.': 'ambience.catalog.hint.dropPattern',
    'Changes the star pattern.': 'ambience.catalog.hint.starPattern',
    'Changes the starting pattern.': 'ambience.catalog.hint.startingPattern',
    'Colour at the edge.': 'ambience.catalog.hint.colourAtEdge',
    'Colour near the centre.': 'ambience.catalog.hint.colourNearCentre',
    'Colour of living cells.': 'ambience.catalog.hint.livingCellsColour',
    'Colour of the chemical pattern.': 'ambience.catalog.hint.chemicalPatternColour',
    'Colour where the medium is quiet.': 'ambience.catalog.hint.quietMediumColour',
    'Degrees east.': 'ambience.catalog.hint.degreesEast',
    'Degrees north. Works offline.': 'ambience.catalog.hint.degreesNorth',
    'Dim end of the breath.': 'ambience.catalog.hint.dimEnd',
    'Dim light shown when there is no audio.': 'ambience.catalog.hint.dimLightNoAudio',
    'Diminishing strength of older rings.': 'ambience.catalog.hint.olderRings',
    'Drift wanders, Linear travels in one direction, Radial expands from the centre.': 'ambience.catalog.hint.variantMovement',
    'Edges join up, so the board is toroidal.': 'ambience.catalog.hint.wrapEdgesHint',
    'Eight separate effects: bars, blobs, rings, spokes, sparks, tide, orbit and terrain. Each draws the song in its own vocabulary — no shared beat background.': 'ambience.catalog.hint.songEffects',
    'End colour for gradient shapes.': 'ambience.catalog.hint.endColour',
    'Fall direction in degrees.': 'ambience.catalog.hint.fallDirection',
    'First curtain colour.': 'ambience.catalog.hint.firstCurtain',
    'First stop of the looping palette.': 'ambience.catalog.hint.firstStop',
    'Full-colour stop. Any RGB63 value, not limited to the palette.': 'ambience.catalog.hint.fullColourStop',
    'Generations per second.': 'ambience.catalog.hint.generationsPerSecond',
    'How far the pan position moves the shapes left and right.': 'ambience.catalog.hint.panSpreadHint',
    'How far the shapes wander from their home position.': 'ambience.catalog.hint.wanderDistance',
    'How fast a ripple expands.': 'ambience.catalog.hint.rippleSpeed',
    'How fast the colours travel. 0 holds still.': 'ambience.catalog.hint.colourTravelSpeed',
    'How fast the palette crossfades.': 'ambience.catalog.hint.paletteCrossfade',
    'How fast the rain falls.': 'ambience.catalog.hint.rainSpeed',
    'How many radians the arm winds per unit radius.': 'ambience.catalog.hint.armWind',
    'How many rings may be alive.': 'ambience.catalog.hint.ringsAlive',
    'How much the flow bends the bands. 0 is a straight gradient.': 'ambience.catalog.hint.flowWarp',
    'How quickly stars pulse.': 'ambience.catalog.hint.starPulse',
    'How quickly the curtains drift.': 'ambience.catalog.hint.curtainDrift',
    'How strongly the elements drive the light.': 'ambience.catalog.hint.elementDrive',
    'How strongly the separated drum element drives pulses.': 'ambience.catalog.hint.drumDrive',
    'How strongly the separated vocal element drives its shape.': 'ambience.catalog.hint.vocalDrive',
    'Irregular twinkle in bars, spokes and sparks.': 'ambience.catalog.hint.sparkleHint',
    'Length of the trail behind a drop.': 'ambience.catalog.hint.dropTrail',
    'Main colour. Used alone for a solid field.': 'ambience.catalog.hint.mainColour',
    'Night colour. Any RGB63 value.': 'ambience.catalog.hint.nightColourValue',
    'Number of arms.': 'ambience.catalog.hint.numberOfArms',
    'Number of curtains.': 'ambience.catalog.hint.numberOfCurtains',
    'Off is transparent, for a dark room. Dim is a very dark blue.': 'ambience.catalog.hint.nightModeHint',
    'Output ceiling.': 'ambience.catalog.hint.outputCeiling',
    'Presentation offset of up to an hour. Not a daylight-saving correction.': 'ambience.catalog.hint.solarOffsetHint',
    'Rate the medium is removed.': 'ambience.catalog.hint.mediumRemoved',
    'Rate the medium is replenished.': 'ambience.catalog.hint.mediumReplenished',
    'Revolutions per second.': 'ambience.catalog.hint.revolutionsPerSecond',
    'Scale of the warp. Low values give broad, slow bands.': 'ambience.catalog.hint.warpScale',
    'Second curtain colour.': 'ambience.catalog.hint.secondCurtain',
    'Second stop of the looping palette.': 'ambience.catalog.hint.secondStop',
    'Seconds between ripples.': 'ambience.catalog.hint.secondsBetweenRipples',
    'Seconds for one full breath.': 'ambience.catalog.hint.breathSeconds',
    'Share of cells that can hold a star.': 'ambience.catalog.hint.starCellShare',
    'Share of lanes carrying rain.': 'ambience.catalog.hint.rainLaneShare',
    'Simulation steps per second.': 'ambience.catalog.hint.simulationSteps',
    'Small lift in summer, dip in winter.': 'ambience.catalog.hint.seasonalBrightnessHint',
    'Softness of each curtain.': 'ambience.catalog.hint.curtainSoftness',
    'Solid uses one colour; the others ramp between both.': 'ambience.catalog.hint.shapeHint',
    'Speed of the chase and the pinwheel rotation.': 'ambience.catalog.hint.flowSpeedHint',
    'Spread of the first chemical.': 'ambience.catalog.hint.firstChemicalSpread',
    'Spread of the second chemical.': 'ambience.catalog.hint.secondChemicalSpread',
    'Strength of beat pulses, rings and segment flashes.': 'ambience.catalog.hint.beatPowerHint',
    'Summer is richer, winter paler.': 'ambience.catalog.hint.seasonalRichnessHint',
    'Summer warms and winter cools by this much.': 'ambience.catalog.hint.seasonalWarmthHint',
    'Sun elevation at which the night behaviour takes over.': 'ambience.catalog.hint.nightThresholdHint',
    'The colour that breathes.': 'ambience.catalog.hint.breathingColour',
    'The existing Aerolux effect this layer runs. Mapping can select a different effect while it is active.': 'ambience.catalog.hint.engineModeHint',
    'Thickness of the bright band.': 'ambience.catalog.hint.brightBandThickness',
    'Thickness of the ring and spoke strokes.': 'ambience.catalog.hint.ringThicknessHint',
    'Third curtain colour.': 'ambience.catalog.hint.thirdCurtain',
    'Third stop of the looping palette.': 'ambience.catalog.hint.thirdStop',
    'Tint of the rings.': 'ambience.catalog.hint.ringsTint',
    'Tint of the stars.': 'ambience.catalog.hint.starsTint',
    'Tint of the streaks.': 'ambience.catalog.hint.streaksTint',
};
const MODE_IDS = new Set([
    'adaptive', 'aurora', 'breathing', 'flowing', 'generated', 'life', 'rainfall',
    'reaction-diffusion', 'ripples', 'solar', 'solid', 'song', 'spiral', 'starfield',
]);
function catalogueText(key, fallback) {
    const value = t(key);
    return value === key ? fallback : value;
}
const displayHint = $derived.by(() => {
    if (!param.hint) return '';
    const key = HINT_KEYS[param.hint];
    return key ? t(key) : param.hint;
});
const decimals = $derived(Math.max(0, -Math.floor(Math.log10(param.step ?? 1))));

let draft = $state(0);
$effect(() => { draft = typeof param.value === 'number' ? param.value : 0; });

const hex = $derived(param.type === 'colour' ? rgb63ToHex(param.value) : '');

function commit(value) {
    return act(() => setLayer(layerId, field, value, field === 'param' ? param.key : null));
}
</script>

{#if param.type === 'number'}
    <div class="pf">
        <div class="pf-head">
            <label class="pf-label" for="pf-{uid}">{displayLabel}</label>
            <output class="pf-value" for="pf-{uid}">{Number(draft).toFixed(decimals)}</output>
        </div>
        <input
            id="pf-{uid}"
            type="range"
            min={param.min}
            max={param.max}
            step={param.step}
            value={draft}
            oninput={e => (draft = parseFloat(e.currentTarget.value))}
            onchange={e => commit(parseFloat(e.currentTarget.value))}
        />
        {#if param.hint}<p class="pf-hint">{displayHint}</p>{/if}
    </div>
{:else if param.type === 'choice'}
    <div class="pf">
        {#if param.options.length > 4}
            <label class="pf-label" for="pf-{uid}">{displayLabel}</label>
            <select
                id="pf-{uid}"
                class="al-select pf-select"
                value={param.value}
                onchange={e => commit(e.currentTarget.value)}
            >
                {#each param.options as option}
                    <option value={option}>{displayOption(option)}</option>
                {/each}
            </select>
        {:else}
            <span class="pf-label" id="pfl-{uid}">{displayLabel}</span>
            <div class="pf-segments" role="group" aria-labelledby="pfl-{uid}">
                {#each param.options as option}
                    <button
                        type="button"
                        class="al-pill pf-segment {option === param.value ? 'active' : ''}"
                        aria-pressed={option === param.value}
                        onclick={() => commit(option)}
                    >{displayOption(option)}</button>
                {/each}
            </div>
        {/if}
        {#if param.hint}<p class="pf-hint">{displayHint}</p>{/if}
    </div>
{:else if param.type === 'text'}
    <div class="pf">
        <label class="pf-label" for="pf-{uid}">{displayLabel}</label>
        <input
            id="pf-{uid}"
            class="pf-text"
            type="text"
            value={param.value ?? ''}
            onchange={e => commit(e.currentTarget.value)}
        />
        {#if param.hint}<p class="pf-hint">{displayHint}</p>{/if}
    </div>
{:else if param.type === 'colour'}
    <div class="pf">
        <span class="pf-label" id="pfl-{uid}">{displayLabel}</span>
        <div class="pf-colour">
            <input
                type="color"
                class="pf-swatch"
                value={hex}
                aria-labelledby="pfl-{uid}"
                onchange={e => commit(hexToRgb63(e.currentTarget.value))}
            />
            <code class="pf-code">{hex}</code>
        </div>
        {#if param.hint}<p class="pf-hint">{displayHint}</p>{/if}
    </div>
{/if}

<style>
.pf { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; }
.pf-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); min-height: 18px; }
.pf-label {
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    color: var(--color-text-secondary);
    line-height: var(--line-height-tight);
}
.pf-value {
    padding: 0 5px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    background: var(--color-surface-0);
    font-family: 'Syne', monospace;
    font-size: var(--font-size-2xs);
    font-variant-numeric: tabular-nums;
    color: var(--color-text);
    line-height: 16px;
}
.pf-hint { font-size: var(--font-size-xs); color: var(--color-text-secondary); line-height: var(--line-height-base); }

.pf input[type='range'] {
    display: block;
    width: 100%;
    margin: 9px 0;
    cursor: pointer;
}

.pf-segments { display: flex; flex-wrap: wrap; gap: var(--space-1); min-height: 30px; align-items: center; }
.pf-segment {
    height: 30px;
    padding: 0 var(--space-3);
    text-transform: capitalize;
}

.pf-select {
    width: 100%;
    height: 30px;
    font-size: var(--font-size-sm);
    text-transform: capitalize;
}

.pf-colour { display: flex; align-items: center; gap: var(--space-2); }
.pf-swatch {
    width: 44px;
    height: 30px;
    padding: 2px;
    border: 1px solid var(--color-border-input);
    border-radius: var(--radius-sm);
    background: none;
    cursor: pointer;
}
.pf-code { font-family: 'Syne', monospace; font-size: var(--font-size-xs); color: var(--color-text-secondary); }
.pf-text {
    width: 100%; height: 30px; font-size: var(--font-size-xs);
    font-family: 'Syne', monospace; color: var(--color-text);
    background: var(--color-surface-0); border: 1px solid var(--color-border-input);
    border-radius: var(--radius-sm); padding: 0 var(--space-2);
}
.pf-text:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

.pf :global(input[type='range']:focus-visible),
.pf :global(button:focus-visible),
.pf-swatch:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 2px;
}
</style>
