<!-- src/components/velocity/PythonPanel.svelte -->
<script>
import { onMount } from 'svelte';
import { editor } from '../../stores/velocity.svelte.js';
import { initPythonPanel } from '../../lib/aerolux/velocity/python-panel.js';
import { toHex } from '../../lib/aerolux/velocity/palette.js';
import { showToast } from '../../lib/aerolux/toast.js';
import { playSound } from '../../lib/aerolux/sound.js';
import { t } from '../../stores/locale.svelte.js';

onMount(() => {
    return initPythonPanel({
        getEditorState: () => ({
            stops:    editor.stops,
            steps:    editor.steps,
            algorithm: editor.algorithm,
            easing:   editor.easing,
            hslDir:   editor.hslDir,
            tint:     editor.tint,
            envelope: editor.envelope,
        }),
        getPalette: () => editor.palette,
        toHex,
        showToast,
        playSound,
    });
});
</script>

<div id="auto-python-panel">
  <p class="al-hint-text" style="margin-bottom:12px">
    {t('velocity.pythonHint')}
  </p>

  <div style="display:flex;align-items:center;gap:8px;margin-bottom:14px;flex-wrap:wrap">
    <span class="al-label" style="margin:0;min-width:100px">{t('velocity.outputFolder')}</span>
    <input type="text" id="py-out-dir" class="al-text-input" value="aerolux_output" style="max-width:200px" />
  </div>

  <div class="al-card" style="margin-bottom:12px;padding:12px 14px">
    <p class="al-label" style="margin-bottom:8px">{t('velocity.baseFile')}</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">

      <div>
        <p class="al-label">{t('velocity.fileName')}</p>
        <input type="text" id="py-job-name" class="al-text-input" style="font-size: 10px; margin: 0 0 5px;" value="my_gradient" />
      </div>

      <div>
        <p class="al-label">{t('velocity.algorithm')}</p>
        <select id="py-algo" class="al-select">
          <option value="current">{t('velocity.currentFromEditor')}</option>
          <option value="rgb">{t('velocity.algorithmRgbNearest')}</option>
          <option value="lab">{t('velocity.algorithmPerceptualLab')}</option>
          <option value="hsl">{t('velocity.algorithmHslPath')}</option>
          <option value="vivid">{t('velocity.algorithmVivid')}</option>
          <option value="stepped">{t('velocity.algorithmStepped')}</option>
        </select>
      </div>

      <div>
        <p class="al-label">{t('velocity.easing')}</p>
        <select id="py-easing" class="al-select">
          <option value="current">{t('velocity.currentFromEditor')}</option>
          <option value="linear">{t('velocity.easingLinear')}</option>
          <option value="ease_in">{t('velocity.easingEaseIn')}</option>
          <option value="ease_out">{t('velocity.easingEaseOut')}</option>
          <option value="s_curve">{t('velocity.easingSCurve')}</option>
          <option value="cubic_in">{t('velocity.easingCubicIn')}</option>
          <option value="cubic_out">{t('velocity.easingCubicOut')}</option>
          <option value="sine_in">{t('velocity.easingSineIn')}</option>
          <option value="sine_out">{t('velocity.easingSineOut')}</option>
          <option value="sine_both">{t('velocity.easingSineBoth')}</option>
          <option value="expo_in">{t('velocity.easingExpoIn')}</option>
          <option value="expo_out">{t('velocity.easingExpoOut')}</option>
          <option value="bounce">{t('velocity.easingBounce')}</option>
          <option value="elastic">{t('velocity.easingElastic')}</option>
        </select>
      </div>

      <div>
        <p class="al-label">{t('velocity.hslDirection')}</p>
        <select id="py-hsl-dir" class="al-select">
          <option value="current">{t('velocity.currentFromEditor')}</option>
          <option value="shortest">{t('velocity.directionShortest')}</option>
          <option value="longest">{t('velocity.directionLongest')}</option>
        </select>
      </div>

      <div>
        <p class="al-label">{t('velocity.steps')}</p>
        <input type="number" id="py-steps" class="al-text-input"
          min="2" max="32" value="" placeholder={t('velocity.currentPlaceholder')} style="width:70px;font-size: 10px; margin: 0 0 5px;" />
      </div>

    </div>
  </div>

  <div class="al-card" style="margin-bottom:12px;padding:12px 14px">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
      <p class="al-label" style="margin:0">{t('velocity.tint')}</p>
      <select id="py-tint-mode" class="al-select" style="max-width:160px">
        <option value="none">{t('velocity.none')}</option>
        <option value="current">{t('velocity.currentFromEditor')}</option>
        <option value="white">{t('velocity.white')}</option>
        <option value="black">{t('velocity.black')}</option>
        <option value="custom">{t('velocity.customHex')}</option>
      </select>
    </div>
    <div id="py-tint-options" style="display:none;gap:10px;flex-wrap:wrap;align-items:center">
      <div>
        <p class="al-label">{t('velocity.colour')}</p>
        <input type="text" id="py-tint-hex" class="al-text-input"
        placeholder="#ff8800" style="max-width:110px" />
      </div>
      <div>
        <p class="al-label">{t('velocity.strength')}</p>
        <input type="number" id="py-tint-str" class="al-num-input"
          min="0" max="100" value="30" style="width:60px" />
        <span class="al-dim">%</span>
      </div>
      <div>
        <p class="al-label">{t('velocity.fade')}</p>
        <select id="py-tint-fade" class="al-select" style="max-width:120px">
          <option value="none">{t('velocity.none')}</option>
          <option value="in">{t('velocity.envFadeIn')}</option>
          <option value="out">{t('velocity.envFadeOut')}</option>
          <option value="centre">{t('velocity.tintCentreBell')}</option>
        </select>
      </div>
    </div>
  </div>

  <div class="al-card" style="margin-bottom:12px;padding:12px 14px">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
      <p class="al-label" style="margin:0">{t('velocity.brightnessEnvelope')}</p>
      <select id="py-env-shape" class="al-select" style="max-width:160px">
        <option value="none">{t('velocity.none')}</option>
        <option value="fade_in">{t('velocity.envFadeIn')}</option>
        <option value="fade_out">{t('velocity.envFadeOut')}</option>
        <option value="fade_both">{t('velocity.pyEnvFadeBoth')}</option>
        <option value="bell">{t('velocity.pyEnvBell')}</option>
        <option value="valley">{t('velocity.pyEnvValley')}</option>
      </select>
    </div>
    <div id="py-env-options" style="display:none;gap:10px;flex-wrap:wrap;align-items:center">
      <div>
        <p class="al-label">{t('velocity.attack')}</p>
        <input type="number" id="py-env-attack" class="al-num-input"
          min="0" max="100" value="25" style="width:60px" />
        <span class="al-dim">%</span>
      </div>
      <div>
        <p class="al-label">{t('velocity.release')}</p>
        <input type="number" id="py-env-release" class="al-num-input"
          min="0" max="100" value="25" style="width:60px" />
        <span class="al-dim">%</span>
      </div>
      <div>
        <p class="al-label">{t('velocity.floor')}</p>
        <input type="number" id="py-env-floor" class="al-num-input"
          min="0" max="100" value="0" style="width:60px" />
        <span class="al-dim">%</span>
      </div>
    </div>
  </div>

  <div class="al-card" style="margin-bottom:12px;padding:12px 14px">
    <p class="al-label" style="margin-bottom:10px">{t('velocity.variationPacks')}</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px">

      <label class="al-checkbox-label" style="flex-direction:column;align-items:flex-start;gap:4px">
        <div style="display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="py-var-hue" />
          <span style="font-size:12px">{t('velocity.hueRotation')}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center;padding-left:20px">
          <span class="al-dim">{t('velocity.count')}</span>
          <input type="number" id="py-var-hue-count" class="al-num-input"
            min="2" max="36" value="12" style="width:48px" />
          <span class="al-dim">{t('velocity.stepDegrees')}</span>
          <input type="number" id="py-var-hue-step" class="al-num-input"
            min="1" max="180" value="30" style="width:48px" />
        </div>
      </label>

      <label class="al-checkbox-label" style="flex-direction:column;align-items:flex-start;gap:4px">
        <div style="display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="py-var-sat" />
          <span style="font-size:12px">{t('velocity.saturationSweep')}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center;padding-left:20px;flex-wrap:wrap">
          <span class="al-dim">{t('velocity.values')}</span>
          <input type="text" id="py-var-sat-vals" class="al-text-input"
            value="1.0, 0.6, 0.3, 0.05" style="max-width:160px;font-size:11px" />
        </div>
      </label>

      <label class="al-checkbox-label" style="flex-direction:column;align-items:flex-start;gap:4px">
        <div style="display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="py-var-lum" />
          <span style="font-size:12px">{t('velocity.luminanceSweep')}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center;padding-left:20px;flex-wrap:wrap">
          <span class="al-dim">{t('velocity.values')}</span>
          <input type="text" id="py-var-lum-vals" class="al-text-input"
          value="1.4, 1.0, 0.6, 0.3" style="max-width:160px;font-size:11px" />
        </div>
      </label>

      <label class="al-checkbox-label" style="flex-direction:column;align-items:flex-start;gap:4px">
        <div style="display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="py-var-steps" />
          <span style="font-size:12px">{t('velocity.lengthSweep')}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center;padding-left:20px;flex-wrap:wrap">
          <span class="al-dim">{t('velocity.lengths')}</span>
          <input type="text" id="py-var-steps-vals" class="al-text-input"
            value="4, 8, 12, 16" style="max-width:140px;font-size:11px" />
        </div>
      </label>

      <label class="al-checkbox-label" style="display:flex;align-items:center;gap:6px">
        <input type="checkbox" id="py-var-algo" />
        <span style="font-size:12px">{t('velocity.algorithmComparison')}</span>
      </label>

      <label class="al-checkbox-label" style="display:flex;align-items:center;gap:6px">
        <input type="checkbox" id="py-var-easing" />
        <span style="font-size:12px">{t('velocity.easingComparison')}</span>
      </label>

      <label class="al-checkbox-label" style="flex-direction:column;align-items:flex-start;gap:4px">
        <div style="display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="py-var-tint-str" />
          <span style="font-size:12px">{t('velocity.tintStrengthSweep')}</span>
        </div>
        <div style="display:flex;gap:6px;align-items:center;padding-left:20px;flex-wrap:wrap">
          <span class="al-dim">{t('velocity.strengthsPercent')}</span>
          <input type="text" id="py-var-tint-str-vals" class="al-text-input"
            value="10, 25, 50, 75" style="max-width:140px;font-size:11px" />
        </div>
      </label>

      <label class="al-checkbox-label" style="flex-direction:column;align-items:flex-start;gap:4px">
        <div style="display:flex;align-items:center;gap:6px">
          <input type="checkbox" id="py-var-env" />
          <span style="font-size:12px">{t('velocity.envelopeSuite')}</span>
        </div>
      </label>

    </div>
  </div>

  <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
    <span class="al-label" style="margin:0">{t('velocity.estimatedOutput')}</span>
    <span id="py-estimate" class="al-dim">—</span>
  </div>

  <div style="display:flex;gap:8px;flex-wrap:wrap">
    <button class="al-btn al-btn-blue" id="auto-gen-script-btn">⬇ {t('velocity.generatePython')}</button>
    <label class="al-checkbox-label" style="font-size:12px;display:flex;align-items:center;gap:6px">
      <input type="checkbox" id="py-include-examples" />
      <span>{t('velocity.includeExamples')}</span>
    </label>
  </div>
</div>