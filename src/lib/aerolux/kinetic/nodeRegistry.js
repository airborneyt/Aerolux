// src/lib/aerolux/kinetic/nodeRegistry.js
// MAIN ENGINE FILE
// node contract: createField(params, context, inputA, inputB, resolveParam) -> Field. context: {palette, gradients, devices, canvasBounds, bpm, timeDiv, totalDuration}, compiled once; device resolution at sample time

import { nullField }                    from './field.js';
import { createParamResolver, 
         createParamIntegrator }        from './automation.js';
import { compileGraph }                 from './compileGraph.js';
import { bakedFieldFromCache }          from './bake.js';

// shared params

import { modifierSharedParams, 
         edgeParams }                   from './field.js';
import { shapeSharedParams }            from './nodes/generators/shapes/shapeSDF.js';
import { repetitionParams }             from './nodes/generators/repetitions.js';

// node imports

// generators
import { createSweepField }             from './nodes/generators/sweep.js';
import { createRippleField }            from './nodes/generators/ripple.js';
import { createSpiralField }            from './nodes/generators/spiral.js';
import { createNoiseField }             from './nodes/generators/noise.js';
import { createWaveformField }          from './nodes/generators/waveform.js';
import { createFlashField }             from './nodes/generators/flash.js';
import { createClipImportField }        from './nodes/generators/clipImport.js';
import { createFlowerField }            from './nodes/generators/flower.js';
import { createRainfallField }          from './nodes/generators/rainfall.js';
import { createCheckerboardField }      from './nodes/generators/checkerboard.js';
import { createHeartField }             from './nodes/generators/heart.js';
import { createTextField }              from './nodes/generators/text.js';

import { createNoteField }              from './nodes/generators/noteNode.js';
import { defaultNotePattern }           from './nodes/generators/notePattern.js';
import { createSplineField }            from './nodes/generators/spline.js';
import { defaultSpline }                from './nodes/generators/splinePattern.js';

    // shapes

    import { createCircleField }        from './nodes/generators/shapes/circle.js';
    import { createEllipseField }       from './nodes/generators/shapes/ellipse.js';
    import { createSquareField }        from './nodes/generators/shapes/square.js';
    import { createRectangleField }     from './nodes/generators/shapes/rectangle.js';
    import { createTriangleField }      from './nodes/generators/shapes/triangle.js';
    import { createStarField }          from './nodes/generators/shapes/star.js';
    import { createPolygonField }       from './nodes/generators/shapes/polygon.js';
    import { createXField }             from './nodes/generators/shapes/x.js';
    import { createPlusField }          from './nodes/generators/shapes/plus.js';

// transforms
import { createRotateField }            from './nodes/transforms/rotate.js';
import { createScaleField }             from './nodes/transforms/scale.js';
import { createShiftField }             from './nodes/transforms/shift.js';
import { createMirrorField }            from './nodes/transforms/mirror.js';
import { createFlipField }              from './nodes/transforms/flip.js';

// colour
import { createHueShiftField }          from './nodes/colour/hueShift.js';
import { createBrightnessField }        from './nodes/colour/brightness.js';
import { createSatMultField }           from './nodes/colour/satMult.js';
import { createContrastField }          from './nodes/colour/contrast.js';
import { createInvertField }            from './nodes/colour/invert.js';
import { createGammaField }             from './nodes/colour/gamma.js';
import { createPosteriseField }         from './nodes/colour/posterise.js';
import { createQuantiseField }          from './nodes/colour/quantise.js';

// temporal
import { createTimeRemapField }         from './nodes/temporal/timeRemap.js';
import { createPingPongField }          from './nodes/temporal/pingPong.js';
import { createLoopField }              from './nodes/temporal/loop.js';
import { createDelayField }             from './nodes/temporal/delay.js';
import { createClockScaleField }        from './nodes/temporal/clockScale.js';

// simulations
import { createTrailField }             from './nodes/simulations/trail.js';
import { createGameOfLifeField }        from './nodes/simulations/gameOfLife.js';
import { createDiffusionField }         from './nodes/simulations/diffusion.js';
import { createAttractorField }         from './nodes/simulations/attractor.js';
import { createFlowFieldField }         from './nodes/simulations/flowField.js';
import { createFlockingField }          from './nodes/simulations/flocking.js';
import { createReactionDiffusionField } from './nodes/simulations/reactionDiffusion.js';

// modifiers
import { createGravityField }           from './nodes/modifiers/gravity.js';
import { createWindField }              from './nodes/modifiers/wind.js';
import { createDragField }              from './nodes/modifiers/drag.js';
import { createVortexField }            from './nodes/modifiers/vortex.js';
import { createMagneticField }          from './nodes/modifiers/magnetic.js';
import { createExplodeField }           from './nodes/modifiers/explode.js';
import { createCollisionField }         from './nodes/modifiers/collision.js';
import { createAtomiseField }           from './nodes/modifiers/atomise.js';
import { createTurbulenceField }        from './nodes/modifiers/turbulence.js';
import { createShiverField }            from './nodes/modifiers/shiver.js';

// utility
import { createBlendField }             from './nodes/utility/blend.js';
import { createMaskField }              from './nodes/utility/mask.js';
import { createMathOperatorField }      from './nodes/utility/math.js';
import { createLogicField }             from './nodes/utility/logic.js';
import { createSelectionField }         from './nodes/utility/selection.js';

// airbot
import { AIRBOT_NODE_DEF } from '../airbot/airbotNodeDef.js';

// ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––

function createGroupInputField(params, context) {
    return context?.groupInputField ?? nullField;
}
function createGroupInputBField(params, context) {
    return context?.groupInputFieldB ?? nullField;
}

// composite: carries embedded subgraph {nodeInstances, wires}

function createCompositeField(params, context, inputField) {
    return inputField ?? nullField;
}

/* recursive compile; outer inputs thread in via groupInput/groupInputB boundary nodes */
export function resolveCompositeField(instance, inputField, inputFieldB, context) {
    const subgraph = instance?.subgraph;
    if (!subgraph) return nullField;

    // bake cache read here; kinetic.svelte.js clears it when the subgraph changes
    if (instance.baked && instance.bakedCache) {
        return bakedFieldFromCache(instance.bakedCache);
    }

    const innerContext = {
        ...context,
        groupInputField:  inputField ?? null,
        groupInputFieldB: inputFieldB ?? null,
    };
    const compiled = compileGraph(subgraph.nodeInstances, subgraph.wires, innerContext, resolveField);
    const groupField = compiled.outputs.group ?? nullField;

    const nestedTargets = context._nestedOutputTargets ?? (context._nestedOutputTargets = new Map());
    for (const [target, field] of Object.entries(compiled.outputs)) {
        if (target === 'group') continue;
        const list = nestedTargets.get(target) ?? [];
        list.push(field);
        nestedTargets.set(target, list);
    }

    if (!compiled.statefulFields.length) {
        return groupField; // no stateful nodes inside: pass straight through
    }

    let lastTick = 0;
    return {
        kind: 'stateful',
        advance(dt, ctx) {
            lastTick = ctx?.currentTick ?? lastTick;
            for (const f of compiled.statefulFields) f.advance(dt, ctx);
        },
        sample(x, y) {
            return groupField.kind === 'stateful'
                ? groupField.sample(x, y)
                : groupField.sample(x, y, lastTick);
        },
    };
}


function createOutputField(params, context, inputField) {
    return inputField ?? nullField;
}

// registry

const CATEGORY_COLOURS = {
    generator:  'var(--kinetic-node-generator)',
    shape:      'var(--kinetic-node-shape)',
    transform:  'var(--kinetic-node-transform)',
    colour:     'var(--kinetic-node-colour)',
    temporal:   'var(--kinetic-node-temporal)',
    utility:    'var(--kinetic-node-utility)',
    simulation: 'var(--kinetic-node-simulation)',
    modifier:   'var(--kinetic-node-modifier)',
}

export const NODE_DEFS = {

// generators
    
    clipImport: {
        id: 'clipImport', labelKey: 'kinetic.node.clipImport.label', icon: 'clipImport', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.clipImport.hint',
        params: {
            clipData:    { type: 'clipImport', labelKey: 'kinetic.param.clipImport.clipData.label', default: null },
            timeStretch: {
                type: 'float', labelKey: 'kinetic.param.clipImport.timeStretch.label', default: 1.0, min: 0.1, max: 4.0, decimals: 2, unit: '×',
                animatable: true,
            },
            transpose: {
                type: 'int', labelKey: 'kinetic.param.clipImport.transpose.label', default: 0, min: -64, max: 64,
                animatable: true,
            },
            ...repetitionParams,
            infinite: { ...repetitionParams.infinite, default: false },
            repetitions: { ...repetitionParams.repetitions, default: 1 },
        },
        createField: createClipImportField,
    },

    text: {
        id: 'text', labelKey: 'kinetic.node.text.label', icon: 'text', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.text.hint',
        params: {
            text: { type: 'text', labelKey: 'kinetic.param.text.text.label', default: 'AEROLUX', maxLength: 128, hintKey: 'kinetic.param.text.text.hint' },
            font: { type: 'select', labelKey: 'kinetic.param.text.font.label', default: 'sans', options: [
                { value: 'sans', labelKey: 'kinetic.param.text.font.option.sans' }, { value: 'serif', labelKey: 'kinetic.param.text.font.option.serif' },
                { value: 'mono', labelKey: 'kinetic.param.text.font.option.mono' }, { value: 'bold', labelKey: 'kinetic.param.text.font.option.bold' },
            ] },
            layout: { type: 'select', labelKey: 'kinetic.param.text.layout.label', default: 'single', options: [
                { value: 'single', labelKey: 'kinetic.param.text.layout.option.single' },
                { value: 'wrap', labelKey: 'kinetic.param.text.layout.option.wrap' },
                { value: 'manual', labelKey: 'kinetic.param.text.layout.option.manual' },
            ] },
            behaviour: { type: 'select', labelKey: 'kinetic.param.text.behaviour.label', default: 'static', options: [
                { value: 'static', labelKey: 'kinetic.param.text.behaviour.option.static' },
                { value: 'scroll', labelKey: 'kinetic.param.text.behaviour.option.scroll' },
                { value: 'bounce', labelKey: 'kinetic.param.text.behaviour.option.bounce' },
                { value: 'flashLetters', labelKey: 'kinetic.param.text.behaviour.option.flashLetters' },
                { value: 'flashWords', labelKey: 'kinetic.param.text.behaviour.option.flashWords' },
                { value: 'typewriter', labelKey: 'kinetic.param.text.behaviour.option.typewriter' },
                { value: 'reveal', labelKey: 'kinetic.param.text.behaviour.option.reveal' },
                { value: 'pulse', labelKey: 'kinetic.param.text.behaviour.option.pulse' },
                { value: 'wave', labelKey: 'kinetic.param.text.behaviour.option.wave' },
            ] },
            direction: {
                type: 'segmented', labelKey: 'kinetic.param.text.direction.label', default: 'left',
                showWhen: { key: 'behaviour', includes: ['scroll', 'bounce', 'reveal', 'wave'] },
                options: [
                    { value: 'left', labelKey: 'kinetic.param.text.direction.option.left', icon: '←' },
                    { value: 'right', labelKey: 'kinetic.param.text.direction.option.right', icon: '→' },
                    { value: 'up', labelKey: 'kinetic.param.text.direction.option.up', icon: '↑' },
                    { value: 'down', labelKey: 'kinetic.param.text.direction.option.down', icon: '↓' },
                ],
            },
            size: { type: 'float', labelKey: 'kinetic.param.text.size.label', default: 0.22, min: 0.05, max: 2.5, decimals: 2 },
            width: { type: 'float', labelKey: 'kinetic.param.text.width.label', default: 1, min: 0.2, max: 4, decimals: 2 },
            height: { type: 'float', labelKey: 'kinetic.param.text.height.label', default: 1, min: 0.2, max: 4, decimals: 2 },
            letterSpacing: { type: 'float', labelKey: 'kinetic.param.text.letterSpacing.label', default: 1, min: -0.5, max: 3, decimals: 2 },
            italic: { type: 'toggle', labelKey: 'kinetic.param.text.italic.label', default: false },
            rows: { type: 'int', labelKey: 'kinetic.param.text.rows.label', default: 2, min: 1, max: 7, showWhen: { key: 'layout', equals: 'wrap' } },
            speed: { type: 'float', labelKey: 'kinetic.param.text.speed.label', default: 2, min: 0.05, max: 12, decimals: 2, unit: 'u/s', showWhen: { key: 'behaviour', includes: ['scroll', 'bounce'] } },
            flashRate: { type: 'float', labelKey: 'kinetic.param.text.flashRate.label', default: 2, min: 0.1, max: 12, decimals: 1, unit: 'Hz', showWhen: { key: 'behaviour', includes: ['flashLetters', 'flashWords', 'pulse', 'wave'] } },
            revealRate: { type: 'float', labelKey: 'kinetic.param.text.revealRate.label', default: 12, min: 0.5, max: 60, decimals: 0, unit: 'chars/s', showWhen: { key: 'behaviour', includes: ['typewriter', 'reveal'] } },
            linePause: {
                type: 'float', labelKey: 'kinetic.param.text.linePause.label', default: 0.35, min: 0, max: 5, decimals: 2, unit: 's',
                showWhen: { key: 'behaviour', includes: ['typewriter', 'reveal'] },
                hintKey: 'kinetic.param.text.linePause.hint',
            },
            loopPause: {
                type: 'float', labelKey: 'kinetic.param.text.loopPause.label', default: 0.35, min: 0, max: 5, decimals: 2, unit: 's',
                showWhen: { key: 'behaviour', includes: ['scroll', 'bounce'] },
                hintKey: 'kinetic.param.text.loopPause.hint',
            },
            originX: { type: 'float', labelKey: 'kinetic.param.text.originX.label', default: 4.5, min: -40, max: 40, decimals: 2 },
            originY: { type: 'float', labelKey: 'kinetic.param.text.originY.label', default: 4.5, min: -40, max: 40, decimals: 2 },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.text.colour.label', default: { mode: 'palette', index: 1 } },
            ...repetitionParams,
        },
        createField: createTextField,
    },

    sweep: {
        id: 'sweep', labelKey: 'kinetic.node.sweep.label', icon: 'sweep', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.sweep.hint',
        params: {
            angleDegrees: {
                type: 'knob', labelKey: 'kinetic.param.sweep.angleDegrees.label', default: 0, min: -180, max: 180,
                unit: '°', wrap: true, decimals: 0,
                hintKey: 'kinetic.param.sweep.angleDegrees.hint',
            },
            speed: {
                type: 'float', labelKey: 'kinetic.param.sweep.speed.label', default: 0.05, min: -1, max: 1, decimals: 3,
                animatable: true,
                hintKey: 'kinetic.param.sweep.speed.hint',
            },
            bandWidth: {
                type: 'float', labelKey: 'kinetic.param.sweep.bandWidth.label', default: 1, min: 0.1, max: 20, decimals: 2,
                hintKey: 'kinetic.param.sweep.bandWidth.hint',
                animatable: true,
            },
            period: {
                type: 'float', labelKey: 'kinetic.param.sweep.period.label', default: 4, min: 0.1, max: 40, decimals: 2,
                hintKey: 'kinetic.param.sweep.period.hint',
            },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.sweep.colour.label', default: { mode: 'palette', index: 1 } },
            ...repetitionParams,
        },
        createField: createSweepField,
    },

    ripple: {
        id: 'ripple', labelKey: 'kinetic.node.ripple.label', icon: 'ripple', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.ripple.hint',
        params: {
            originX:        { type: 'float', labelKey: 'kinetic.param.ripple.originX.label', default: 4.5, min: -50, max: 50, decimals: 2 },
            originY:        { type: 'float', labelKey: 'kinetic.param.ripple.originY.label', default: 4.5, min: -50, max: 50, decimals: 2 },
            speed:          {
                type: 'float', labelKey: 'kinetic.param.ripple.speed.label', default: 0.08, min: 0.005, max: 1, decimals: 3,
                animatable: true,
                hintKey: 'kinetic.param.ripple.speed.hint',
            },
            ringWidth:      { type: 'float', labelKey: 'kinetic.param.ripple.ringWidth.label', default: 1.2, min: 0.1, max: 10, decimals: 2, hintKey: 'kinetic.param.ripple.ringWidth.hint' },
            rippleInterval: { type: 'int', labelKey: 'kinetic.param.ripple.rippleInterval.label', default: 96, min: 4, max: 768, unit: 'ticks', hintKey: 'kinetic.param.ripple.rippleInterval.hint' },
            rippleCount:    { type: 'int', labelKey: 'kinetic.param.ripple.rippleCount.label', default: 4, min: 1, max: 10, hintKey: 'kinetic.param.ripple.rippleCount.hint' },
            decay:          { type: 'float', labelKey: 'kinetic.param.ripple.decay.label', default: 0.7, min: 0.1, max: 0.99, decimals: 2, hintKey: 'kinetic.param.ripple.decay.hint' },
            colour:         { type: 'colourOrGradient', labelKey: 'kinetic.param.ripple.colour.label', default: { mode: 'palette', index: 1 } },
            ...repetitionParams,
        },
        createField: createRippleField,
    },

    spiral: {
        id: 'spiral', labelKey: 'kinetic.node.spiral.label', icon: 'spiral', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.spiral.hint',
        params: {
            centerX:      { type: 'float', labelKey: 'kinetic.param.spiral.centerX.label', default: 4.5, min: -50, max: 50, decimals: 2, sectionKey: 'kinetic.param.spiral.centerX.section' },
            centerY:      { type: 'float', labelKey: 'kinetic.param.spiral.centerY.label', default: 4.5, min: -50, max: 50, decimals: 2, sectionKey: 'kinetic.param.spiral.centerY.section' },
            angularSpeed: {
                type: 'float', labelKey: 'kinetic.param.spiral.angularSpeed.label', default: 1, min: -360, max: 360, decimals: 1, unit: '°/tick',
                animatable: true,
                hintKey: 'kinetic.param.spiral.angularSpeed.hint', sectionKey: 'kinetic.param.spiral.angularSpeed.section',
            },
            tightness:    { type: 'float', labelKey: 'kinetic.param.spiral.tightness.label', default: 1.2, min: 0.1, max: 5, decimals: 2, hintKey: 'kinetic.param.spiral.tightness.hint', sectionKey: 'kinetic.param.spiral.tightness.section' },
            armWidth:     { type: 'float', labelKey: 'kinetic.param.spiral.armWidth.label', default: 0.6, min: 0.05, max: 3.14, decimals: 2, unit: 'rad', hintKey: 'kinetic.param.spiral.armWidth.hint', sectionKey: 'kinetic.param.spiral.armWidth.section' },
            clockwise:    { type: 'toggle', labelKey: 'kinetic.param.spiral.clockwise.label', default: true },
            ...repetitionParams,
            colour:       { type: 'colourOrGradient', labelKey: 'kinetic.param.spiral.colour.label', default: { mode: 'palette', index: 1 } },
        },
        createField: createSpiralField,
    },

    noise: {
        id: 'noise', labelKey: 'kinetic.node.noise.label', icon: 'noise', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.noise.hint',
        params: {
            speed:         {
                type: 'float', labelKey: 'kinetic.param.noise.speed.label', default: 0.01, min: -0.2, max: 0.2, decimals: 4, unit: 'cycles/tick',
                animatable: true,
                hintKey: 'kinetic.param.noise.speed.hint',
            },
            phaseRange:    { type: 'float', labelKey: 'kinetic.param.noise.phaseRange.label', default: 1, min: 0, max: 1, decimals: 2, hintKey: 'kinetic.param.noise.phaseRange.hint' },
            seed:          { type: 'int', labelKey: 'kinetic.param.noise.seed.label', default: 0, min: 0, max: 999999, hintKey: 'kinetic.param.noise.seed.hint' },
            minBrightness: { type: 'float', labelKey: 'kinetic.param.noise.minBrightness.label', default: 0.15, min: 0, max: 1, decimals: 2 },
            colour:        { type: 'colourOrGradient', labelKey: 'kinetic.param.noise.colour.label', default: { mode: 'palette', index: 1 } },
            ...repetitionParams,
        },
        createField: createNoiseField,
    },

    waveform: {
        id: 'waveform', labelKey: 'kinetic.node.waveform.label', icon: 'waveform', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.waveform.hint',
        params: {
            angleDegrees: { type: 'knob', labelKey: 'kinetic.param.waveform.angleDegrees.label', default: 0, min: -180, max: 180, unit: '°', wrap: true, decimals: 0 },
            speed:        {
                type: 'float', labelKey: 'kinetic.param.waveform.speed.label', default: 0.05, min: -1, max: 1, decimals: 3,
                animatable: true,
                hintKey: 'kinetic.param.waveform.speed.hint',
            },
            frequency:    { type: 'float', labelKey: 'kinetic.param.waveform.frequency.label', default: 0.3, min: 0.01, max: 5, decimals: 2, unit: 'cycles/unit' },
            waveType:     {
                type: 'select', labelKey: 'kinetic.param.waveform.waveType.label', default: 'sine',
                options: [
                    { value: 'sine', labelKey: 'kinetic.param.waveform.waveType.option.sine' },
                    { value: 'triangle', labelKey: 'kinetic.param.waveform.waveType.option.triangle' },
                    { value: 'square', labelKey: 'kinetic.param.waveform.waveType.option.square' },
                ],
            },
            amplitude:    { type: 'float', labelKey: 'kinetic.param.waveform.amplitude.label', default: 1, min: 0, max: 1, decimals: 2, hintKey: 'kinetic.param.waveform.amplitude.hint' },
            colour:       { type: 'colourOrGradient', labelKey: 'kinetic.param.waveform.colour.label', default: { mode: 'palette', index: 1 } },
            ...repetitionParams,
        },
        createField: createWaveformField,
    },

    flash: {
        id: 'flash', labelKey: 'kinetic.node.flash.label', icon: 'flash', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.flash.hint',
        params: {
            interval:      { type: 'int', labelKey: 'kinetic.param.flash.interval.label', default: 96, min: 4, max: 768, unit: 'ticks', hintKey: 'kinetic.param.flash.interval.hint' },
            decayTicks:    { type: 'int', labelKey: 'kinetic.param.flash.decayTicks.label', default: 30, min: 1, max: 480, unit: 'ticks', hintKey: 'kinetic.param.flash.decayTicks.hint' },
            stagger:       {
                type: 'select', labelKey: 'kinetic.param.flash.stagger.label', default: 'none',
                options: [
                    { value: 'none', labelKey: 'kinetic.param.flash.stagger.option.none' },
                    { value: 'row', labelKey: 'kinetic.param.flash.stagger.option.row' },
                    { value: 'column', labelKey: 'kinetic.param.flash.stagger.option.column' },
                ],
            },
            staggerAmount: { type: 'int', labelKey: 'kinetic.param.flash.staggerAmount.label', default: 4, min: 0, max: 96, unit: 'ticks/index', hintKey: 'kinetic.param.flash.staggerAmount.hint' },
            colour:        { type: 'colourOrGradient', labelKey: 'kinetic.param.flash.colour.label', default: { mode: 'palette', index: 1 } },
            ...repetitionParams,
        },
        createField: createFlashField,
    },

    flower: {
        id: 'flower', labelKey: 'kinetic.node.flower.label', icon: 'flower', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.flower.hint',
        params: {
            originX: { type: 'float', labelKey: 'kinetic.param.flower.originX.label', default: 4.5, min: -20, max: 20, decimals: 2 },
            originY: { type: 'float', labelKey: 'kinetic.param.flower.originY.label', default: 4.5, min: -20, max: 20, decimals: 2 },
            petals: { type: 'int', labelKey: 'kinetic.param.flower.petals.label', default: 6, min: 2, max: 16 },
            filled: { type: 'toggle', labelKey: 'kinetic.param.flower.filled.label', default: true, hintKey: 'kinetic.param.flower.filled.hint' },
            petalWidth: { type: 'float', labelKey: 'kinetic.param.flower.petalWidth.label', default: 0.35, min: 0.05, max: 3, decimals: 2, hintKey: 'kinetic.param.flower.petalWidth.hint' },
            maxRadius: { type: 'float', labelKey: 'kinetic.param.flower.maxRadius.label', default: 4, min: 0.5, max: 30, decimals: 2 },
            growthSpeed: { type: 'float', labelKey: 'kinetic.param.flower.growthSpeed.label', default: 1.2, min: 0.05, max: 20, decimals: 2, unit: 'units/s' },
            rotationSpeedDeg: { type: 'float', labelKey: 'kinetic.param.flower.rotationSpeedDeg.label', default: 6, min: -360, max: 360, decimals: 1, unit: '°/s' },
            bloomMode: {
                type: 'select', labelKey: 'kinetic.param.flower.bloomMode.label', default: 'continuous',
                options: [
                    { value: 'continuous', labelKey: 'kinetic.param.flower.bloomMode.option.continuous' },
                    { value: 'cyclic', labelKey: 'kinetic.param.flower.bloomMode.option.cyclic' },
                ],
            },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.flower.colour.label', default: { mode: 'palette', index: 1 } },
            ...repetitionParams,
        },
        createField: createFlowerField,
    },

    rainfall: {
        id: 'rainfall', labelKey: 'kinetic.node.rainfall.label', icon: 'rainfall', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.rainfall.hint',
        params: {
            fallSpeed: { type: 'float', labelKey: 'kinetic.param.rainfall.fallSpeed.label', default: 6, min: 0.1, max: 40, decimals: 2, unit: 'units/s' },
            dropLength: { type: 'float', labelKey: 'kinetic.param.rainfall.dropLength.label', default: 1.5, min: 0.1, max: 15, decimals: 2 },
            density: { type: 'float', labelKey: 'kinetic.param.rainfall.density.label', default: 0.3, min: 0, max: 1, decimals: 2, hintKey: 'kinetic.param.rainfall.density.hint' },
            directionDeg: { type: 'knob', labelKey: 'kinetic.param.rainfall.directionDeg.label', default: 90, min: -180, max: 180, unit: '°', wrap: true, decimals: 0, hintKey: 'kinetic.param.rainfall.directionDeg.hint' },
            loopLength: { type: 'float', labelKey: 'kinetic.param.rainfall.loopLength.label', default: 20, min: 2, max: 100, decimals: 1, hintKey: 'kinetic.param.rainfall.loopLength.hint' },
            seed: { type: 'int', labelKey: 'kinetic.param.rainfall.seed.label', default: 0, min: 0, max: 9999 },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.rainfall.colour.label', default: { mode: 'palette', index: 1 } },
            ...repetitionParams,
        },
        createField: createRainfallField,
    },
    
    checkerboard: {
        id: 'checkerboard', labelKey: 'kinetic.node.checkerboard.label', icon: 'checkerboard', color: CATEGORY_COLOURS.generator,
        category: 'generator', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.checkerboard.hint',
        params: {
            cellSize: { type: 'float', labelKey: 'kinetic.param.checkerboard.cellSize.label', default: 1, min: 0.1, max: 20, decimals: 2 },
            originX: { type: 'float', labelKey: 'kinetic.param.checkerboard.originX.label', default: 0, min: -20, max: 20, decimals: 2 },
            originY: { type: 'float', labelKey: 'kinetic.param.checkerboard.originY.label', default: 0, min: -20, max: 20, decimals: 2 },
            rotation: { type: 'knob', labelKey: 'kinetic.param.checkerboard.rotation.label', default: 0, min: -180, max: 180, unit: '°', wrap: true, decimals: 0 },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.checkerboard.colour.label', default: { mode: 'palette', index: 1 } },
        },
        createField: createCheckerboardField,
    },

    noteNode: {
        id: 'noteNode', labelKey: 'kinetic.node.noteNode.label', icon: 'noteNode', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.noteNode.hint',
        params: {
            pattern: { type: 'notePattern', labelKey: 'kinetic.param.noteNode.pattern.label', default: defaultNotePattern() },
            defaultColour: { type: 'colourOrGradient', labelKey: 'kinetic.param.noteNode.defaultColour.label', default: { mode: 'palette', index: 8 } },
        },
        createField: createNoteField,
    },

    spline: {
        id: 'spline', labelKey: 'kinetic.node.spline.label', icon: 'spline', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: null, kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.spline.hint',
        params: {
            spline: { type: 'splinePoints', labelKey: 'kinetic.param.spline.spline.label', default: defaultSpline() },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.spline.colour.label', default: { mode: 'palette', index: 1 } },
            colourMode: {
                type: 'select', labelKey: 'kinetic.param.spline.colourMode.label', default: 'flat',
                options: [{ value: 'flat', labelKey: 'kinetic.param.spline.colourMode.option.flat' }, { value: 'alongPath', labelKey: 'kinetic.param.spline.colourMode.option.alongPath' }],
            },
            widthMultiplier: {
                type: 'float', labelKey: 'kinetic.param.spline.widthMultiplier.label', default: 1, min: 0.05, max: 8, decimals: 2, animatable: true,
            },
            dashLength: { type: 'float', labelKey: 'kinetic.param.spline.dashLength.label', default: 0, min: 0, max: 20, decimals: 2, hintKey: 'kinetic.param.spline.dashLength.hint' },
            gapLength:  { type: 'float', labelKey: 'kinetic.param.spline.gapLength.label', default: 0, min: 0, max: 20, decimals: 2 },
            dashPhase:  { type: 'float', labelKey: 'kinetic.param.spline.dashPhase.label', default: 0, min: -100, max: 100, decimals: 2, animatable: true },
            direction: {
                type: 'select', labelKey: 'kinetic.param.spline.direction.label', default: 'forward',
                options: [{ value: 'forward', labelKey: 'kinetic.param.spline.direction.option.forward' }, { value: 'reverse', labelKey: 'kinetic.param.spline.direction.option.reverse' }],
            },
            progressMode: {
                type: 'select', labelKey: 'kinetic.param.spline.progressMode.label', default: 'manual',
                options: [
                    { value: 'manual', labelKey: 'kinetic.param.spline.progressMode.option.manual' },
                    { value: 'autoReveal', labelKey: 'kinetic.param.spline.progressMode.option.autoReveal' },
                    { value: 'sequential', labelKey: 'kinetic.param.spline.progressMode.option.sequential' },
                ],
            },
            spawnInterval: {
                type: 'float', labelKey: 'kinetic.param.spline.spawnInterval.label', default: 24, min: 1, max: 480, decimals: 0, unit: 'ticks',
                hintKey: 'kinetic.param.spline.spawnInterval.hint', showWhen: { key: 'progressMode', equals: 'sequential' },
            },
            turnOffMode: {
                type: 'select', labelKey: 'kinetic.param.spline.turnOffMode.label', default: 'gradient',
                options: [
                    { value: 'interval', labelKey: 'kinetic.param.spline.turnOffMode.option.interval' },
                    { value: 'gradient', labelKey: 'kinetic.param.spline.turnOffMode.option.gradient' },
                    { value: 'never', labelKey: 'kinetic.param.spline.turnOffMode.option.never' },
                ], showWhen: { key: 'progressMode', equals: 'sequential' },
            },
            turnOffTicks: { type: 'float', labelKey: 'kinetic.param.spline.turnOffTicks.label', default: 24, min: 1, max: 480, decimals: 0, unit: 'ticks', showWhen: [{ key: 'progressMode', equals: 'sequential' }, { key: 'turnOffMode', equals: 'interval' }] },
            progress: { type: 'float', labelKey: 'kinetic.param.spline.progress.label', default: 1, min: 0, max: 1, decimals: 2, animatable: true, hintKey: 'kinetic.param.spline.progress.hint' },
            revealSpeed: {
                type: 'float', labelKey: 'kinetic.param.spline.revealSpeed.label', default: 1, min: 0.01, max: 20, decimals: 2,
                animatable: true, hintKey: 'kinetic.param.spline.revealSpeed.hint', showWhen: { key: 'progressMode', equals: 'autoReveal' },
            },
            clumpSize: {
                type: 'int', labelKey: 'kinetic.param.spline.clumpSize.label', default: 1, min: 1, max: 32, showWhen: { key: 'progressMode', equals: 'sequential' },
                hintKey: 'kinetic.param.spline.clumpSize.hint',
            },
            tension: { type: 'float', labelKey: 'kinetic.param.spline.tension.label', default: 0, min: -1, max: 1, decimals: 2, animatable: true, hintKey: 'kinetic.param.spline.tension.hint' },
        },
        createField: createSplineField,
    },

    // shapes

    circle: {
        id: 'circle', labelKey: 'kinetic.node.circle.label', icon: 'circle', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.circle.hint',
        params: { size: { type: 'float', labelKey: 'kinetic.param.circle.size.label', default: 4, min: 0.2, max: 30, decimals: 2 }, ...shapeSharedParams },
        createField: createCircleField,
    },

    ellipse: {
        id: 'ellipse', labelKey: 'kinetic.node.ellipse.label', icon: 'ellipse', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.ellipse.hint',
        params: {
            width: { type: 'float', labelKey: 'kinetic.param.ellipse.width.label', default: 5, min: 0.2, max: 40, decimals: 2 },
            height: { type: 'float', labelKey: 'kinetic.param.ellipse.height.label', default: 3, min: 0.2, max: 40, decimals: 2 },
            ...shapeSharedParams,
        },
        createField: createEllipseField,
    },

    square: {
        id: 'square', labelKey: 'kinetic.node.square.label', icon: 'square', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.square.hint',
        params: { size: { type: 'float', labelKey: 'kinetic.param.square.size.label', default: 4, min: 0.2, max: 30, decimals: 2 }, ...shapeSharedParams },
        createField: createSquareField,
    },

    rectangle: {
        id: 'rectangle', labelKey: 'kinetic.node.rectangle.label', icon: 'rectangle', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.rectangle.hint',
        params: {
            width: { type: 'float', labelKey: 'kinetic.param.rectangle.width.label', default: 5, min: 0.2, max: 40, decimals: 2 },
            height: { type: 'float', labelKey: 'kinetic.param.rectangle.height.label', default: 3, min: 0.2, max: 40, decimals: 2 },
            ...shapeSharedParams,
        },
        createField: createRectangleField,
    },

    triangle: {
        id: 'triangle', labelKey: 'kinetic.node.triangle.label', icon: 'triangle', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.triangle.hint',
        params: {
            size: { type: 'float', labelKey: 'kinetic.param.triangle.size.label', default: 4, min: 0.2, max: 30, decimals: 2 },
            triangleType: {
                type: 'select', labelKey: 'kinetic.param.triangle.triangleType.label', default: 'equilateral',
                options: [
                    { value: 'equilateral', labelKey: 'kinetic.param.triangle.triangleType.option.equilateral' },
                    { value: 'isosceles', labelKey: 'kinetic.param.triangle.triangleType.option.isosceles' },
                    { value: 'right', labelKey: 'kinetic.param.triangle.triangleType.option.right' },
                ],
            },
            apexWidthRatio: { type: 'float', labelKey: 'kinetic.param.triangle.apexWidthRatio.label', default: 1, min: 0.05, max: 2, decimals: 2, hintKey: 'kinetic.param.triangle.apexWidthRatio.hint' },
            ...shapeSharedParams,
        },
        createField: createTriangleField,
    },

    star: {
        id: 'star', labelKey: 'kinetic.node.star.label', icon: 'star', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.star.hint',
        params: {
            size: { type: 'float', labelKey: 'kinetic.param.star.size.label', default: 4, min: 0.2, max: 30, decimals: 2 },
            points: { type: 'int', labelKey: 'kinetic.param.star.points.label', default: 5, min: 3, max: 12 },
            innerRadiusRatio: { type: 'float', labelKey: 'kinetic.param.star.innerRadiusRatio.label', default: 0.5, min: 0.1, max: 0.95, decimals: 2, hintKey: 'kinetic.param.star.innerRadiusRatio.hint' },
            ...shapeSharedParams,
        },
        createField: createStarField,
    },

    polygon: {
        id: 'polygon', labelKey: 'kinetic.node.polygon.label', icon: 'polygon', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.polygon.hint',
        params: {
            size: { type: 'float', labelKey: 'kinetic.param.polygon.size.label', default: 4, min: 0.2, max: 30, decimals: 2 },
            sides: { type: 'int', labelKey: 'kinetic.param.polygon.sides.label', default: 6, min: 3, max: 16 },
            ...shapeSharedParams,
        },
        createField: createPolygonField,
    },

    x: {
        id: 'x', labelKey: 'kinetic.node.x.label', icon: 'x', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.x.hint',
        params: {
            armLength: { type: 'float', labelKey: 'kinetic.param.x.armLength.label', default: 3, min: 0.2, max: 30, decimals: 2 },
            armWidth: { type: 'float', labelKey: 'kinetic.param.x.armWidth.label', default: 1, min: 0.05, max: 10, decimals: 2 },
            ...shapeSharedParams,
        },
        createField: createXField,
    },

    plus: {
        id: 'plus', labelKey: 'kinetic.node.plus.label', icon: 'plus', color: CATEGORY_COLOURS.shape,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.plus.hint',
        params: {
            armLength: { type: 'float', labelKey: 'kinetic.param.plus.armLength.label', default: 3, min: 0.2, max: 30, decimals: 2 },
            armWidth: { type: 'float', labelKey: 'kinetic.param.plus.armWidth.label', default: 1, min: 0.05, max: 10, decimals: 2 },
            ...shapeSharedParams,
        },
        createField: createPlusField,
    },

    heart: {
        id: 'heart', labelKey: 'kinetic.node.heart.label', icon: 'heart', color: CATEGORY_COLOURS.generator,
        category: 'generator', subcategory: 'shape', kind: 'stateless', role: 'generator',
        hasInput: false, isMultiInput: false,
        hintKey: 'kinetic.node.heart.hint',
        params: {
            size: { type: 'float', labelKey: 'kinetic.param.heart.size.label', default: 9, min: 0.2, max: 30, decimals: 2 },
            ...shapeSharedParams,
        },
        createField: createHeartField,
    },

// transforms

    rotate: {
        id: 'rotate', labelKey: 'kinetic.node.rotate.label', icon: 'rotate', color: CATEGORY_COLOURS.transform,
        category: 'transform', subcategory: null, kind: 'stateless', role: 'transform',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.rotate.hint',
        params: {
            degrees: {
                type: 'knob', labelKey: 'kinetic.param.rotate.degrees.label', default: 0, min: -180, max: 180,
                unit: '°', wrap: true, decimals: 1,
                animatable: true,
            },
            pivotX: { type: 'float', labelKey: 'kinetic.param.rotate.pivotX.label', default: 0, min: -50, max: 50, decimals: 2, },
            pivotY: { type: 'float', labelKey: 'kinetic.param.rotate.pivotY.label', default: 0, min: -50, max: 50, decimals: 2, },
        },
        createField: createRotateField,
    },

    shift: {
        id: 'shift', labelKey: 'kinetic.node.shift.label', icon: 'shift', color: CATEGORY_COLOURS.transform,
        category: 'transform', subcategory: null, kind: 'stateless', role: 'transform',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.shift.hint',
        params: {
            shiftX: {
                type: 'float', labelKey: 'kinetic.param.shift.shiftX.label', default: 0, min: -100, max: 100,
                unit: 'pad units', decimals: 1,
                animatable: true,
            },
            shiftY: {
                type: 'float', labelKey: 'kinetic.param.shift.shiftY.label', default: 0, min: -100, max: 100,
                unit: 'pad units', decimals: 1,
                animatable: true,
            }
        },
        createField: createShiftField,
    },    

    scale: {
        id: 'scale', labelKey: 'kinetic.node.scale.label', icon: 'scale', color: CATEGORY_COLOURS.transform,
        category: 'transform', subcategory: null, kind: 'stateless', role: 'transform',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.scale.hint',
        params: {
            scale:  { type: 'float', labelKey: 'kinetic.param.scale.scale.label', default: 1, min: 0.05, max: 8, decimals: 2, animatable: true },
            pivotX: { type: 'float', labelKey: 'kinetic.param.scale.pivotX.label', default: 0, min: -50, max: 50, decimals: 2 },
            pivotY: { type: 'float', labelKey: 'kinetic.param.scale.pivotY.label', default: 0, min: -50, max: 50, decimals: 2 },
        },
        createField: createScaleField,
    },

    mirror: {
        id: 'mirror', labelKey: 'kinetic.node.mirror.label', icon: 'mirror', color: CATEGORY_COLOURS.transform,
        category: 'transform', subcategory: null, kind: 'stateless', role: 'transform',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.mirror.hint',
        inspectorPreview: 'mirror',
        params: {
            mode: {
                type: 'segmented', labelKey: 'kinetic.param.mirror.mode.label', default: 'horizontal',
                options: [
                    { value: 'horizontal', labelKey: 'kinetic.param.mirror.mode.option.horizontal', icon: '⇆' },
                    { value: 'vertical',   labelKey: 'kinetic.param.mirror.mode.option.vertical',   icon: '⇅' },
                    { value: 'radial',     labelKey: 'kinetic.param.mirror.mode.option.radial',     icon: '✳' },
                ],
            },
            keep: {
                type: 'segmented', labelKey: 'kinetic.param.mirror.keep.label', default: 'low',
                showWhen: { key: 'mode', equals: 'radial' },
                options: [
                    { value: 'low',  labelKey: 'kinetic.param.mirror.keep.option.low' },
                    { value: 'high', labelKey: 'kinetic.param.mirror.keep.option.high' },
                ],
                hintKey: 'kinetic.param.mirror.keep.hint',
            },
            divisions: {
                type: 'int', labelKey: 'kinetic.param.mirror.divisions.label', default: 6, min: 2, max: 24, step: 2,
                showWhen: { key: 'mode', equals: 'radial' },
                hintKey: 'kinetic.param.mirror.divisions.hint',
            },
            axisAngle: {
                type: 'knob', labelKey: 'kinetic.param.mirror.axisAngle.label', default: 0, min: -180, max: 180,
                unit: '°', wrap: true, decimals: 0,
                showWhen: { key: 'mode', equals: 'radial' },
                animatable: true,
                hintKey: 'kinetic.param.mirror.axisAngle.hint',
            },
            pivotX: { type: 'float', labelKey: 'kinetic.param.mirror.pivotX.label', default: 4.5, min: -20, max: 20, decimals: 2, animatable: true },
            pivotY: { type: 'float', labelKey: 'kinetic.param.mirror.pivotY.label', default: 4.5, min: -20, max: 20, decimals: 2, animatable: true },
        },
        createField: createMirrorField,
    },

    flip: {
        id: 'flip', labelKey: 'kinetic.node.flip.label', icon: 'flip', color: CATEGORY_COLOURS.transform,
        category: 'transform', subcategory: null, kind: 'stateless', role: 'transform',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.flip.hint',
        params: {
            flipX: {
                type: 'toggle', labelKey: 'kinetic.param.flip.flipX.label', default: true,
                hintKey: 'kinetic.param.flip.flipX.hint',
            },
            flipY: {
                type: 'toggle', labelKey: 'kinetic.param.flip.flipY.label', default: false,
                hintKey: 'kinetic.param.flip.flipY.hint',
            },
            diagonal: {
                type: 'select', labelKey: 'kinetic.param.flip.diagonal.label', default: 'none',
                hintKey: 'kinetic.param.flip.diagonal.hint',
                options: [
                    { value: 'none', labelKey: 'kinetic.param.flip.diagonal.option.none' },
                    { value: 'main', labelKey: 'kinetic.param.flip.diagonal.option.main' },
                    { value: 'anti', labelKey: 'kinetic.param.flip.diagonal.option.anti' },
                ],
            },
            pivotX: { type: 'float', labelKey: 'kinetic.param.flip.pivotX.label', default: 4.5, min: -50, max: 50, decimals: 2, animatable: true },
            pivotY: { type: 'float', labelKey: 'kinetic.param.flip.pivotY.label', default: 4.5, min: -50, max: 50, decimals: 2, animatable: true },
        },
        createField: createFlipField,
    },

// colour

    hueShift: {
        id: 'hueShift', labelKey: 'kinetic.node.hueShift.label', icon: 'hueShift', color: CATEGORY_COLOURS.colour,
        category: 'colour', subcategory: null, kind: 'stateless', role: 'colour',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.hueShift.hint',
        params: {
            degrees: {
                type: 'knob', labelKey: 'kinetic.param.hueShift.degrees.label', default: 0, min: -180, max: 180,
                unit: '°', wrap: true, decimals: 0,
                animatable: true,
            },
        },
        createField: createHueShiftField,
    },

    brightness: {
        id: 'brightness', labelKey: 'kinetic.node.brightness.label', icon: 'brightness', color: CATEGORY_COLOURS.colour,
        category: 'colour', subcategory: null, kind: 'stateless', role: 'colour',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.brightness.hint',
        params: {
            brightness: {
                type: 'knob', labelKey: 'kinetic.param.brightness.brightness.label', default: 1.0, min: 0, max: 1,
                unit: 'x', decimals: 2, wrap: false,
                animatable: true,
            },
        },
        createField: createBrightnessField,
    },   

    satMult: {
        id: 'satMult', labelKey: 'kinetic.node.satMult.label', icon: 'satMult', color: CATEGORY_COLOURS.colour,
        category: 'colour', subcategory: null, kind: 'stateless', role: 'colour',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.satMult.hint',
        params: {
            multiplier: {
                type: 'knob', labelKey: 'kinetic.param.satMult.multiplier.label', default: 100, min: 0, max: 200,
                unit: '%', wrap: false, decimals: 1,
                hintKey: 'kinetic.param.satMult.multiplier.hint',
                animatable: true,
            },
        },
        createField: createSatMultField,
    },

    contrast: {
        id: 'contrast', labelKey: 'kinetic.node.contrast.label', icon: 'contrast', color: CATEGORY_COLOURS.colour,
        category: 'colour', subcategory: null, kind: 'stateless', role: 'colour',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.contrast.hint',
        params: {
            multiplier: {
                type: 'knob', labelKey: 'kinetic.param.contrast.multiplier.label', default: 100, min: 0, max: 200,
                unit: '%', wrap: false, decimals: 1,
                hintKey: 'kinetic.param.contrast.multiplier.hint',
                animatable: true,
            },
        },
        createField: createContrastField,
    },

    invert: {
        id: 'invert', labelKey: 'kinetic.node.invert.label', icon: 'invert', color: CATEGORY_COLOURS.colour,
        category: 'colour', subcategory: null, kind: 'stateless', role: 'colour',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.invert.hint',
        params: {
            intensity: {
                type: 'knob', labelKey: 'kinetic.param.invert.intensity.label', default: 0, min: 0, max: 100,
                unit: '%', wrap: false, decimals: 1,
                hintKey: 'kinetic.param.invert.intensity.hint',
                animatable: true,
            },
        },
        createField: createInvertField,
    },

    gamma: {
        id: 'gamma', labelKey: 'kinetic.node.gamma.label',  icon: 'gamma',  color: CATEGORY_COLOURS.colour,
        category: 'colour', subcategory: null, kind: 'stateless',  role: 'colour', 
        hasInput: true,  isMultiInput: false,
        hintKey: 'kinetic.node.gamma.hint',
        params: {
            gamma: {
                type: 'knob', labelKey: 'kinetic.param.gamma.gamma.label', default: 1.0, min: 0.1, max: 3.0,
                unit: '',
                wrap: false,
                decimals: 2,
                hintKey: 'kinetic.param.gamma.gamma.hint',
                animatable: true,
            }
        },
        createField: createGammaField,
    },

    posterise: {
        id: 'posterise', labelKey: 'kinetic.node.posterise.label', icon: 'posterise', color: CATEGORY_COLOURS.colour,
        category: 'colour', subcategory: null, kind: 'stateless', role: 'colour',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.posterise.hint',
        params: {
            level: {
                type: 'knob', labelKey: 'kinetic.param.posterise.level.label', default: 100, min: 1, max: 100,
                unit: '%', wrap: false, decimals: 1,
                hintKey: 'kinetic.param.posterise.level.hint',
                animatable: true,
            },
        },
        createField: createPosteriseField,
    },

    quantise: {
        id: 'quantise', labelKey: 'kinetic.node.quantise.label', icon: 'quantise', color: CATEGORY_COLOURS.colour,
        category: 'colour', subcategory: null, kind: 'stateless', role: 'colour',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.quantise.hint',
        params: {
            quantiseStrength: {
                type: 'knob', labelKey: 'kinetic.param.quantise.quantiseStrength.label', default: 0.5, min: 0.0, max: 1.0,
                unit: '', wrap: false, decimals: 2,
                hintKey: 'kinetic.param.quantise.quantiseStrength.hint',
                animatable: true,
            }
        },
        createField: createQuantiseField,
    },

// temporal

    timeRemap: {
        id: 'timeRemap', labelKey: 'kinetic.node.timeRemap.label', icon: 'timeRemap', color: CATEGORY_COLOURS.temporal,
        category: 'temporal', subcategory: null, kind: 'stateless', role: 'temporal',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.timeRemap.hint',
        params: {
            period:      { type: 'int', labelKey: 'kinetic.param.timeRemap.period.label', default: 192, min: 4, max: 1920, unit: 'ticks' },
            curveType:   {
                type: 'select', labelKey: 'kinetic.param.timeRemap.curveType.label', default: 'pinch',
                options: [
                    { value: 'linear', labelKey: 'kinetic.param.timeRemap.curveType.option.linear' },
                    { value: 'easeIn', labelKey: 'kinetic.param.timeRemap.curveType.option.easeIn' },
                    { value: 'easeOut', labelKey: 'kinetic.param.timeRemap.curveType.option.easeOut' },
                    { value: 'easeInOut', labelKey: 'kinetic.param.timeRemap.curveType.option.easeInOut' },
                    { value: 'pinch', labelKey: 'kinetic.param.timeRemap.curveType.option.pinch' },
                ],
            },
            pinchAmount: {
                type: 'float', labelKey: 'kinetic.param.timeRemap.pinchAmount.label', default: 0.5, min: -10, max: 10, decimals: 2,
                animatable: true,
                showWhen: { key: 'curveType', equals: 'pinch' },
                hintKey: 'kinetic.param.timeRemap.pinchAmount.hint',
            },
        },
        createField: createTimeRemapField,
    },

    pingPong: {
        id: 'pingPong', labelKey: 'kinetic.node.pingPong.label', icon: 'pingPong', color: CATEGORY_COLOURS.temporal,
        category: 'temporal', subcategory: null, kind: 'stateless', role: 'temporal',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.pingPong.hint',
        params: {
            period: { type: 'int', labelKey: 'kinetic.param.pingPong.period.label', default: 192, min: 4, max: 1920, unit: 'ticks', hintKey: 'kinetic.param.pingPong.period.hint' },
        },
        createField: createPingPongField,
    },

    loop: {
        id: 'loop', labelKey: 'kinetic.node.loop.label', icon: 'loop', color: CATEGORY_COLOURS.temporal,
        category: 'temporal', subcategory: null, kind: 'stateless', role: 'temporal',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.loop.hint',
        params: {
            loopLength: { type: 'int', labelKey: 'kinetic.param.loop.loopLength.label', default: 192, min: 4, max: 1920, unit: 'ticks' },
            startTick:  { type: 'int', labelKey: 'kinetic.param.loop.startTick.label', default: 0, min: 0, max: 1920 },
        },
        createField: createLoopField,
    },

    delay: {
        id: 'delay', labelKey: 'kinetic.node.delay.label', icon: 'delay', color: CATEGORY_COLOURS.temporal,
        category: 'temporal', subcategory: null, kind: 'stateless', role: 'temporal',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.delay.hint',
        params: {
            delayTicks: {
                type: 'int', labelKey: 'kinetic.param.delay.delayTicks.label', default: 48, min: 0, max: 1920, unit: 'ticks',
                animatable: true,
            },
        },
        createField: createDelayField,
    },

    clockScale: {
        id: 'clockScale', labelKey: 'kinetic.node.clockScale.label', icon: 'clockScale', color: CATEGORY_COLOURS.temporal,
        category: 'temporal', subcategory: null, kind: 'stateless', role: 'temporal',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.clockScale.hint',
        params: {
            factor: {
                type: 'float', labelKey: 'kinetic.param.clockScale.factor.label', default: 1, min: -4, max: 4, decimals: 2,
                animatable: true,
                hintKey: 'kinetic.param.clockScale.factor.hint',
            },
        },
        createField: createClockScaleField,
    },

// utility

    blend: {
        id: 'blend', labelKey: 'kinetic.node.blend.label', icon: 'blend', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: true, isMultiInput: true,
        hintKey: 'kinetic.node.blend.hint',
        params: {
            mode: {
                type: 'select', labelKey: 'kinetic.param.blend.mode.label', default: 'normal',
                options: [
                    { value: 'normal', labelKey: 'kinetic.param.blend.mode.option.normal' },
                    { value: 'add', labelKey: 'kinetic.param.blend.mode.option.add' },
                    { value: 'subtract', labelKey: 'kinetic.param.blend.mode.option.subtract' },
                    { value: 'multiply', labelKey: 'kinetic.param.blend.mode.option.multiply' },
                    { value: 'divide', labelKey: 'kinetic.param.blend.mode.option.divide' },
                    { value: 'max', labelKey: 'kinetic.param.blend.mode.option.max' },
                ],
            },
            opacity: { type: 'float', labelKey: 'kinetic.param.blend.opacity.label', default: 1, min: 0, max: 1, decimals: 2 },
        },
        createField: createBlendField,
    },

    mask: {
        id: 'mask', labelKey: 'kinetic.node.mask.label', icon: 'mask', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: true, isMultiInput: true,
        hintKey: 'kinetic.node.mask.hint',
        params: {},
        createField: createMaskField,
    },

    math: {
        id: 'math', labelKey: 'kinetic.node.math.label', icon: 'math', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: true, isMultiInput: true,
        hintKey: 'kinetic.node.math.hint',
        params: {
            operation: {
                type: 'select', labelKey: 'kinetic.param.math.operation.label', default: 'add', min: -180, max: 180,
                unit: '°', wrap: true,
                options: [
                    { value: 'add', labelKey: 'kinetic.param.math.operation.option.add' },
                    { value: 'sub', labelKey: 'kinetic.param.math.operation.option.sub' },
                    { value: 'mul', labelKey: 'kinetic.param.math.operation.option.mul' },
                    { value: 'div', labelKey: 'kinetic.param.math.operation.option.div' },
                    { value: 'mod', labelKey: 'kinetic.param.math.operation.option.mod' },
                    { value: 'clamp', labelKey: 'kinetic.param.math.operation.option.clamp' },
                    { value: 'remap', labelKey: 'kinetic.param.math.operation.option.remap' },
                    { value: 'lerp', labelKey: 'kinetic.param.math.operation.option.lerp' },
                ],
            },
            minVal: {
                type: 'knob', labelKey: 'kinetic.param.math.minVal.label', default: 0, min: 0, max: 63, unit: 'RGB',
                showWhen: { key: 'operation', equals: 'clamp' },
            },
            maxVal: {
                type: 'knob', labelKey: 'kinetic.param.math.maxVal.label', default: 63, min: 0, max: 63, unit: 'RGB',
                showWhen: { key: 'operation', equals: 'clamp' },
            },
            lowVal: {
                type: 'knob', labelKey: 'kinetic.param.math.lowVal.label', default: 0, min: 0, max: 63, unit: 'RGB',
                showWhen: { key: 'operation', equals: 'remap' },
            },
            highVal: {
                type: 'knob', labelKey: 'kinetic.param.math.highVal.label', default: 63, min: 0, max: 63, unit: 'RGB',
                showWhen: { key: 'operation', equals: 'remap' },
            },
        },
        createField: createMathOperatorField,
    },

    logic: {
        id: 'logic', labelKey: 'kinetic.node.logic.label', icon: 'logic', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: true, isMultiInput: true,
        hintKey: 'kinetic.node.logic.hint',
        params: {
            operation: {
                type: 'select',
                labelKey: 'kinetic.param.logic.operation.label',
                default: 'and',
                options: [
                    { value: 'and', labelKey: 'kinetic.param.logic.operation.option.and' },
                    { value: 'or', labelKey: 'kinetic.param.logic.operation.option.or' },
                    { value: 'not', labelKey: 'kinetic.param.logic.operation.option.not' },
                    { value: 'xor', labelKey: 'kinetic.param.logic.operation.option.xor' },
                    { value: 'compare', labelKey: 'kinetic.param.logic.operation.option.compare' },
                ],
            },
            compareMode: {
                type: 'select',
                labelKey: 'kinetic.param.logic.compareMode.label',
                showWhen: { key: 'operation', equals: 'compare' },
                default: 'eq',
                options: [
                    { value: 'eq', labelKey: 'kinetic.param.logic.compareMode.option.eq' },
                    { value: 'gt', labelKey: 'kinetic.param.logic.compareMode.option.gt' },
                    { value: 'lt', labelKey: 'kinetic.param.logic.compareMode.option.lt' },
                    { value: 'gte', labelKey: 'kinetic.param.logic.compareMode.option.gte' },
                    { value: 'lte', labelKey: 'kinetic.param.logic.compareMode.option.lte' },
                ],
            },
        },
        createField: createLogicField,
    },    

    selection: {
        id: 'selection', labelKey: 'kinetic.node.selection.label', icon: 'selection', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: true, isMultiInput: true,
        hintKey: 'kinetic.node.selection.hint',
        params: {
            mode: {
                type: 'select', labelKey: 'kinetic.param.selection.mode.label', default: 'switch',
                options: [
                    { value: 'switch', labelKey: 'kinetic.param.selection.mode.option.switch' },
                    { value: 'blend', labelKey: 'kinetic.param.selection.mode.option.blend' },
                ],
            },
            threshold: {
                type: 'knob', labelKey: 'kinetic.param.selection.threshold.label', default: 0, min: 0, max: 63,
                unit: 'RGB',
                animatable: true,
            },
            opacity: {
                type: 'knob', labelKey: 'kinetic.param.selection.opacity.label', default: 0.5, min: 0, max: 1,
                unit: '1.0',
                animatable: true,
            },
        },
        createField: createSelectionField,
    },    

// simulation

    trail: {
        id: 'trail', labelKey: 'kinetic.node.trail.label', icon: 'trail', color: CATEGORY_COLOURS.simulation,
        category: 'simulation', subcategory: null, kind: 'stateful', role: 'simulation',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.trail.hint',
        params: {
            decay:      { type: 'float', labelKey: 'kinetic.param.trail.decay.label', default: 0.85, min: 0.5, max: 0.99, decimals: 2 },
            resolution: { type: 'int',   labelKey: 'kinetic.param.trail.resolution.label', default: 9, min: 4, max: 20 },
        },
        createField: createTrailField,
    },

    gameOfLife: {
        id: 'gameOfLife', labelKey: 'kinetic.node.gameOfLife.label', icon: 'gameOfLife', color: CATEGORY_COLOURS.simulation,
        category: 'simulation', subcategory: null, kind: 'stateful', role: 'simulation',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.gameOfLife.hint',
        params: {
            resolution:     { type: 'int',   labelKey: 'kinetic.param.gameOfLife.resolution.label', default: 9,    min: 4, max: 20 },
            density:        { type: 'float', labelKey: 'kinetic.param.gameOfLife.density.label',    default: 0.35, min: 0, max: 1, decimals: 2, hintKey: 'kinetic.param.gameOfLife.density.hint' },
            seed:           { type: 'int',   labelKey: 'kinetic.param.gameOfLife.seed.label',            default: 0,    min: 0, max: 9999, hintKey: 'kinetic.param.gameOfLife.seed.hint' },
            stepsPerSecond: { type: 'float', labelKey: 'kinetic.param.gameOfLife.stepsPerSecond.label', default: 6,    min: 0.5, max: 30, decimals: 1 },
            wrapEdges:      { type: 'toggle', labelKey: 'kinetic.param.gameOfLife.wrapEdges.label', default: true, hintKey: 'kinetic.param.gameOfLife.wrapEdges.hint' },
            colour: {
                type: 'colourOrGradient', labelKey: 'kinetic.param.gameOfLife.colour.label',
                default: { mode: 'palette', index: 1 },
                hintKey: 'kinetic.param.gameOfLife.colour.hint',
            },
        },
        createField: createGameOfLifeField,
    },

    diffusion: {
        id: 'diffusion', labelKey: 'kinetic.node.diffusion.label', icon: 'diffusion', color: CATEGORY_COLOURS.simulation,
        category: 'simulation', subcategory: null, kind: 'stateful', role: 'simulation',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.diffusion.hint',
        params: {
            resolution:     { type: 'int',   labelKey: 'kinetic.param.diffusion.resolution.label',  default: 9,    min: 4, max: 20 },
            diffusionRate:  { type: 'float', labelKey: 'kinetic.param.diffusion.diffusionRate.label',      default: 0.15, min: 0, max: 0.24, decimals: 2, hintKey: 'kinetic.param.diffusion.diffusionRate.hint' },
            decay:          { type: 'float', labelKey: 'kinetic.param.diffusion.decay.label',   default: 0.92, min: 0.5, max: 0.999, decimals: 3 },
            injectAmount:   { type: 'float', labelKey: 'kinetic.param.diffusion.injectAmount.label',    default: 1.0,  min: 0, max: 2, decimals: 2 },
            stepsPerSecond: { type: 'float', labelKey: 'kinetic.param.diffusion.stepsPerSecond.label',        default: 20,   min: 1, max: 60, decimals: 0 },
            colour: {
                type: 'colourOrGradient', labelKey: 'kinetic.param.diffusion.colour.label',
                default: { mode: 'palette', index: 1 },
            },
        },
        createField: createDiffusionField,
    },
    
    attractor: {
        id: 'attractor', labelKey: 'kinetic.node.attractor.label', icon: 'attractor', color: CATEGORY_COLOURS.simulation,
        category: 'simulation', subcategory: null, kind: 'stateful', role: 'simulation',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.attractor.hint',
        params: {
            originX:        { type: 'float', labelKey: 'kinetic.param.attractor.originX.label', default: 4.5, min: -50, max: 50, decimals: 2 },
            originY:        { type: 'float', labelKey: 'kinetic.param.attractor.originY.label', default: 4.5, min: -50, max: 50, decimals: 2 },
            resolution:     { type: 'int',   labelKey: 'kinetic.param.attractor.resolution.label', default: 9, min: 4, max: 20 },
            count:          { type: 'int',   labelKey: 'kinetic.param.attractor.count.label',  default: 16, min: 1, max: 60 },
            strength:       { type: 'float', labelKey: 'kinetic.param.attractor.strength.label', default: 8, min: 0, max: 50, decimals: 1 },
            damping:        { type: 'float', labelKey: 'kinetic.param.attractor.damping.label', default: 0.9, min: 0.5, max: 0.999, decimals: 3, hintKey: 'kinetic.param.attractor.damping.hint' },
            decay:          { type: 'float', labelKey: 'kinetic.param.attractor.decay.label', default: 0.92, min: 0.5, max: 0.99, decimals: 2 },
            seed:           { type: 'int',   labelKey: 'kinetic.param.attractor.seed.label', default: 0, min: 0, max: 9999 },
            stepsPerSecond: { type: 'float', labelKey: 'kinetic.param.attractor.stepsPerSecond.label', default: 30, min: 1, max: 60, decimals: 0 },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.attractor.colour.label', default: { mode: 'palette', index: 1 } },
        },
        createField: createAttractorField,
    },

    flowField: {
        id: 'flowField', labelKey: 'kinetic.node.flowField.label', icon: 'flowField', color: CATEGORY_COLOURS.simulation,
        category: 'simulation', subcategory: null, kind: 'stateful', role: 'simulation',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.flowField.hint',
        params: {
            resolution:     { type: 'int',   labelKey: 'kinetic.param.flowField.resolution.label', default: 9, min: 4, max: 20 },
            noiseScale:     { type: 'float', labelKey: 'kinetic.param.flowField.noiseScale.label', default: 3, min: 0.5, max: 10, decimals: 1, hintKey: 'kinetic.param.flowField.noiseScale.hint' },
            swirlSpeed:     { type: 'float', labelKey: 'kinetic.param.flowField.swirlSpeed.label', default: 0.002, min: 0, max: 0.05, decimals: 4, hintKey: 'kinetic.param.flowField.swirlSpeed.hint' },
            pushFraction:   { type: 'float', labelKey: 'kinetic.param.flowField.pushFraction.label', default: 0.6, min: 0.1, max: 1, decimals: 2, hintKey: 'kinetic.param.flowField.pushFraction.hint' },
            decay:          { type: 'float', labelKey: 'kinetic.param.flowField.decay.label', default: 0.92, min: 0.5, max: 0.99, decimals: 2 },
            seed:           { type: 'int',   labelKey: 'kinetic.param.flowField.seed.label', default: 0, min: 0, max: 9999 },
            stepsPerSecond: { type: 'float', labelKey: 'kinetic.param.flowField.stepsPerSecond.label', default: 20, min: 1, max: 60, decimals: 0 },
        },
        createField: createFlowFieldField,
    },

    flocking: {
        id: 'flocking', labelKey: 'kinetic.node.flocking.label', icon: 'flocking', color: CATEGORY_COLOURS.simulation,
        category: 'simulation', subcategory: null, kind: 'stateful', role: 'simulation',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.flocking.hint',
        params: {
            resolution:         { type: 'int',   labelKey: 'kinetic.param.flocking.resolution.label', default: 9, min: 4, max: 20 },
            count:              { type: 'int',   labelKey: 'kinetic.param.flocking.count.label', default: 12, min: 2, max: 60 },
            maxSpeed:           { type: 'float', labelKey: 'kinetic.param.flocking.maxSpeed.label', default: 3, min: 0.5, max: 10, decimals: 2 },
            separationRadius:   { type: 'float', labelKey: 'kinetic.param.flocking.separationRadius.label', default: 1.5, min: 0.2, max: 6, decimals: 2 },
            separationStrength: { type: 'float', labelKey: 'kinetic.param.flocking.separationStrength.label', default: 1.2, min: 0, max: 5, decimals: 2 },
            alignmentStrength:  { type: 'float', labelKey: 'kinetic.param.flocking.alignmentStrength.label', default: 0.6, min: 0, max: 5, decimals: 2 },
            cohesionStrength:   { type: 'float', labelKey: 'kinetic.param.flocking.cohesionStrength.label', default: 0.4, min: 0, max: 5, decimals: 2 },
            decay:              { type: 'float', labelKey: 'kinetic.param.flocking.decay.label', default: 0.9, min: 0.5, max: 0.99, decimals: 2 },
            wrapEdges:          { type: 'toggle', labelKey: 'kinetic.param.flocking.wrapEdges.label', default: true },
            seed:               { type: 'int',   labelKey: 'kinetic.param.flocking.seed.label', default: 0, min: 0, max: 9999 },
            stepsPerSecond:     { type: 'float', labelKey: 'kinetic.param.flocking.stepsPerSecond.label', default: 20, min: 1, max: 60, decimals: 0 },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.flocking.colour.label', default: { mode: 'palette', index: 1 } },
        },
        createField: createFlockingField,
    },

    reactionDiffusion: {
        id: 'reactionDiffusion', labelKey: 'kinetic.node.reactionDiffusion.label', icon: 'reactionDiffusion', color: CATEGORY_COLOURS.simulation,
        category: 'simulation', subcategory: null, kind: 'stateful', role: 'simulation',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.reactionDiffusion.hint',
        params: {
            resolution:        { type: 'int',   labelKey: 'kinetic.param.reactionDiffusion.resolution.label', default: 12, min: 4, max: 20 },
            feedRate:          { type: 'float', labelKey: 'kinetic.param.reactionDiffusion.feedRate.label',  default: 0.037, min: 0.01, max: 0.09, decimals: 4 },
            killRate:          { type: 'float', labelKey: 'kinetic.param.reactionDiffusion.killRate.label',  default: 0.06,  min: 0.03, max: 0.08, decimals: 4 },
            diffusionA:        { type: 'float', labelKey: 'kinetic.param.reactionDiffusion.diffusionA.label', default: 1.0, min: 0.1, max: 2, decimals: 2 },
            diffusionB:        { type: 'float', labelKey: 'kinetic.param.reactionDiffusion.diffusionB.label', default: 0.5, min: 0.1, max: 2, decimals: 2 },
            seedDensity:       { type: 'float', labelKey: 'kinetic.param.reactionDiffusion.seedDensity.label', default: 0.02, min: 0, max: 0.3, decimals: 3, hintKey: 'kinetic.param.reactionDiffusion.seedDensity.hint' },
            injectAmount:      { type: 'float', labelKey: 'kinetic.param.reactionDiffusion.injectAmount.label', default: 1.0, min: 0, max: 2, decimals: 2 },
            wrapEdges:         { type: 'toggle', labelKey: 'kinetic.param.reactionDiffusion.wrapEdges.label', default: true },
            seed:              { type: 'int',   labelKey: 'kinetic.param.reactionDiffusion.seed.label', default: 0, min: 0, max: 9999 },
            stepsPerSecond:    { type: 'float', labelKey: 'kinetic.param.reactionDiffusion.stepsPerSecond.label', default: 30, min: 1, max: 60, decimals: 0 },
            iterationsPerStep: { type: 'int',   labelKey: 'kinetic.param.reactionDiffusion.iterationsPerStep.label', default: 4, min: 1, max: 12 },
            colour: { type: 'colourOrGradient', labelKey: 'kinetic.param.reactionDiffusion.colour.label', default: { mode: 'palette', index: 1 } },
        },
        createField: createReactionDiffusionField,
    },

// modifiers

    gravity: {
        id: 'gravity', labelKey: 'kinetic.node.gravity.label', icon: 'gravity', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateful', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.gravity.hint',
        params: {
            accel: { type: 'float', labelKey: 'kinetic.param.gravity.accel.label', default: 20, min: 0, max: 100, decimals: 1 },
            directionDeg: { type: 'knob', labelKey: 'kinetic.param.gravity.directionDeg.label', default: 90, min: -180, max: 180, unit: '°', wrap: true, decimals: 0, hintKey: 'kinetic.param.gravity.directionDeg.hint' },
            ...modifierSharedParams, ...edgeParams('none'),
        },
        createField: createGravityField,
    },

    wind: {
        id: 'wind', labelKey: 'kinetic.node.wind.label', icon: 'wind', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateful', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.wind.hint',
        params: {
            strength: { type: 'float', labelKey: 'kinetic.param.wind.strength.label', default: 15, min: 0, max: 100, decimals: 1 },
            directionDeg: { type: 'knob', labelKey: 'kinetic.param.wind.directionDeg.label', default: 0, min: -180, max: 180, unit: '°', wrap: true, decimals: 0 },
            gust: { type: 'float', labelKey: 'kinetic.param.wind.gust.label', default: 0.3, min: 0, max: 1, decimals: 2, hintKey: 'kinetic.param.wind.gust.hint' },
            ...modifierSharedParams, ...edgeParams('none'),
        },
        createField: createWindField,
    },

    drag: {
        id: 'drag', labelKey: 'kinetic.node.drag.label', icon: 'drag', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateful', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.drag.hint',
        params: {
            coefficient: { type: 'float', labelKey: 'kinetic.param.drag.coefficient.label', default: 0.8, min: 0, max: 5, decimals: 2 },
            ...modifierSharedParams, ...edgeParams('none'),
        },
        createField: createDragField,
    },

    vortex: {
        id: 'vortex', labelKey: 'kinetic.node.vortex.label', icon: 'vortex', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateful', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.vortex.hint',
        params: {
            centerX: { type: 'float', labelKey: 'kinetic.param.vortex.centerX.label', default: 4.5, min: -20, max: 20, decimals: 2 },
            centerY: { type: 'float', labelKey: 'kinetic.param.vortex.centerY.label', default: 4.5, min: -20, max: 20, decimals: 2 },
            strength: { type: 'float', labelKey: 'kinetic.param.vortex.strength.label', default: 12, min: -60, max: 60, decimals: 1, hintKey: 'kinetic.param.vortex.strength.hint' },
            ...modifierSharedParams, ...edgeParams('none'),
        },
        createField: createVortexField,
    },

    magnetic: {
        id: 'magnetic', labelKey: 'kinetic.node.magnetic.label', icon: 'magnetic', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateful', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.magnetic.hint',
        params: {
            mode: { type: 'select', labelKey: 'kinetic.param.magnetic.mode.label', default: 'point', options: [
                { value: 'point', labelKey: 'kinetic.param.magnetic.mode.option.point' },
                { value: 'poles', labelKey: 'kinetic.param.magnetic.mode.option.poles' },
            ] },
            originX: { type: 'float', labelKey: 'kinetic.param.magnetic.originX.label', default: 4.5, min: -20, max: 20, decimals: 2 },
            originY: { type: 'float', labelKey: 'kinetic.param.magnetic.originY.label', default: 4.5, min: -20, max: 20, decimals: 2 },
            strength: { type: 'float', labelKey: 'kinetic.param.magnetic.strength.label', default: 25, min: 0, max: 150, decimals: 1 },
            falloff: { type: 'select', labelKey: 'kinetic.param.magnetic.falloff.label', default: 'inverseSquare', options: [
                { value: 'linear', labelKey: 'kinetic.param.magnetic.falloff.option.linear' },
                { value: 'inverseSquare', labelKey: 'kinetic.param.magnetic.falloff.option.inverseSquare' },
            ] },
            polarity: { type: 'select', labelKey: 'kinetic.param.magnetic.polarity.label', default: 'attract', options: [
                { value: 'attract', labelKey: 'kinetic.param.magnetic.polarity.option.attract' },
                { value: 'repel', labelKey: 'kinetic.param.magnetic.polarity.option.repel' },
            ] },
            poleAngleDeg: { type: 'knob', labelKey: 'kinetic.param.magnetic.poleAngleDeg.label', default: 0, min: -180, max: 180, unit: '°', wrap: true, decimals: 0 },
            poleGap: { type: 'float', labelKey: 'kinetic.param.magnetic.poleGap.label', default: 4, min: 0.5, max: 20, decimals: 2 },
            ...modifierSharedParams, ...edgeParams('none'),
        },
        createField: createMagneticField,
    },

    explode: {
        id: 'explode', labelKey: 'kinetic.node.explode.label', icon: 'explode', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateful', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.explode.hint',
        params: {
            originX: { type: 'float', labelKey: 'kinetic.param.explode.originX.label', default: 4.5, min: -20, max: 20, decimals: 2 },
            originY: { type: 'float', labelKey: 'kinetic.param.explode.originY.label', default: 4.5, min: -20, max: 20, decimals: 2 },
            impulseStrength: { type: 'float', labelKey: 'kinetic.param.explode.impulseStrength.label', default: 30, min: 0, max: 150, decimals: 1 },
            triggerTick: { type: 'int', labelKey: 'kinetic.param.explode.triggerTick.label', default: 0, min: 0, max: 1920 },
            lifespan: { type: 'float', labelKey: 'kinetic.param.explode.lifespan.label', default: 2, min: 0.1, max: 20, decimals: 1, unit: 's' },
            decay: { type: 'float', labelKey: 'kinetic.param.explode.decay.label', default: 0.9, min: 0, max: 0.999, decimals: 3, hintKey: 'kinetic.param.explode.decay.hint' },
            ...modifierSharedParams, ...edgeParams('none'),
        },
        createField: createExplodeField,
    },

    collision: {
        id: 'collision', labelKey: 'kinetic.node.collision.label', icon: 'collision', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateful', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.collision.hint',
        params: {
            radius: { type: 'float', labelKey: 'kinetic.param.collision.radius.label', default: 0.4, min: 0.05, max: 3, decimals: 2 },
            restitution: { type: 'float', labelKey: 'kinetic.param.collision.restitution.label', default: 0.7, min: 0, max: 1, decimals: 2 },
            ...modifierSharedParams, ...edgeParams('none'),
        },
        createField: createCollisionField,
    },

    atomise: {
        id: 'atomise', labelKey: 'kinetic.node.atomise.label', icon: 'atomise', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateful', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.atomise.hint',
        params: {
            kickStrength: { type: 'float', labelKey: 'kinetic.param.atomise.kickStrength.label', default: 4, min: 0, max: 40, decimals: 1 },
            spread: { type: 'float', labelKey: 'kinetic.param.atomise.spread.label', default: 1, min: 0, max: 1, decimals: 2, hintKey: 'kinetic.param.atomise.spread.hint' },
            lifespan: { type: 'float', labelKey: 'kinetic.param.atomise.lifespan.label', default: 1.2, min: 0.1, max: 10, decimals: 1, unit: 's' },
            seed: { type: 'int', labelKey: 'kinetic.param.atomise.seed.label', default: 0, min: 0, max: 9999 },
            ...modifierSharedParams, ...edgeParams('none'),
        },
        createField: createAtomiseField,
    },

    turbulence: {
        id: 'turbulence', labelKey: 'kinetic.node.turbulence.label', icon: 'turbulence', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateless', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.turbulence.hint',
        params: {
            amount: { type: 'float', labelKey: 'kinetic.param.turbulence.amount.label', default: 1.5, min: 0, max: 10, decimals: 2 },
            scale: { type: 'float', labelKey: 'kinetic.param.turbulence.scale.label', default: 0.5, min: 0.05, max: 5, decimals: 2 },
            speed: { type: 'float', labelKey: 'kinetic.param.turbulence.speed.label', default: 0.02, min: -1, max: 1, decimals: 3 },
            seed: { type: 'int', labelKey: 'kinetic.param.turbulence.seed.label', default: 0, min: 0, max: 9999 },
        },
        createField: createTurbulenceField,
    },

    shiver: {
        id: 'shiver', labelKey: 'kinetic.node.shiver.label', icon: 'shiver', color: CATEGORY_COLOURS.modifier,
        category: 'modifier', subcategory: null, kind: 'stateless', role: 'modifier',
        hasInput: true, isMultiInput: false,
        hintKey: 'kinetic.node.shiver.hint',
        params: {
            jitter: { type: 'float', labelKey: 'kinetic.param.shiver.jitter.label', default: 0.4, min: 0, max: 3, decimals: 2 },
            rateHz: { type: 'float', labelKey: 'kinetic.param.shiver.rateHz.label', default: 12, min: 0.5, max: 60, decimals: 1, unit: 'Hz' },
            seed: { type: 'int', labelKey: 'kinetic.param.shiver.seed.label', default: 0, min: 0, max: 9999 },
        },
        createField: createShiverField,
    },

// miscellaneous

    groupInput: {
        id: 'groupInput', labelKey: 'kinetic.node.groupInput.label', icon: 'groupInput', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: false, isMultiInput: false, internal: true,
        hintKey: 'kinetic.node.groupInput.hint',
        params: {},
        createField: createGroupInputField,
    },

    groupInputB: {
        id: 'groupInputB', labelKey: 'kinetic.node.groupInputB.label', icon: 'groupInputB', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: false, isMultiInput: false, internal: true,
        hintKey: 'kinetic.node.groupInputB.hint',
        params: {},
        createField: createGroupInputBField,
    },

    composite: {
        id: 'composite', labelKey: 'kinetic.node.composite.label', icon: 'composite', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: false, isMultiInput: false, internal: true,
        hintKey: 'kinetic.node.composite.hint',
        params: {},
        createField: createCompositeField,
    },

    output: {
        id: 'output', labelKey: 'kinetic.node.output.label', icon: 'output', color: CATEGORY_COLOURS.utility,
        category: 'utility', subcategory: null, kind: 'stateless', role: 'utility',
        hasInput: true, isMultiInput: false,
        params: {
            target: {
                type: 'select', labelKey: 'kinetic.param.output.target.label', default: 'canvas',
                options: [{ value: 'canvas', labelKey: 'kinetic.param.output.target.option.canvas' }],
            },
        },
        createField: createOutputField,
    },

// airbot

    airbot: AIRBOT_NODE_DEF,
};

// ––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––––

export function resolveField(instance, fieldA, fieldB, context) {
    if (instance?.nodeId === 'composite') {
        return resolveCompositeField(instance, fieldA, fieldB, context);
    }
    const def = NODE_DEFS[instance.nodeId];
    if (!def) return null;
    const params = instance.params ?? {};
    const resolveParam = createParamResolver(params, instance.automation);
    const integrateParam = createParamIntegrator(params, instance.automation);
    return def.createField(params, context, fieldA, fieldB, resolveParam, integrateParam, instance.instanceId);
}
