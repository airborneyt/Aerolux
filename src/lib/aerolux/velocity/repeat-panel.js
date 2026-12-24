// src/lib/aerolux/velocity/repeat-panel.js
import { buildGradient } from './gradient.js';
import { t } from '../../../stores/locale.svelte.js';

export function initRepeatPanel({
  getPalette,
  getLabCache,
  getEditorState,
  setAlgorithm,
  setSteps,
  getGradResult,
  pushUndo,
  updateUndoButtons,
  syncUiToState,
  renderAll,
  showToast,
}) {

  const ALGO_ORDER = ['lab', 'vivid', 'hsl', 'rgb', 'stepped'];

  function _countRepeats(result) {
    let n = 0;
    for (let i = 1; i < result.length; i++)
      if (result[i].velocity === result[i-1].velocity) n++;
    return n;
  }

  function _tryBuild(state, palette, labCache, algo, stepCount) {
    return buildGradient(
      state.stops, palette,
      algo      ?? state.algorithm,
      state.easing,
      stepCount ?? state.steps,
      state.tint, state.envelope, state.antiRepeat,
      state.hueShift, state.hslDir,
      labCache
    );
  }

  const button = document.getElementById('repeat-autofix-btn');
  if (!button) return () => {};

  const onAutoFix = () => {
    const palette  = getPalette();
    const labCache = getLabCache();
    const state    = getEditorState();

    const currentRepeats = _countRepeats(getGradResult());
    if (!currentRepeats) return;

    const candidates = ALGO_ORDER.filter(a => a !== state.algorithm);

    let bestAlgo  = null;
    let bestCount = currentRepeats;

    for (const algo of candidates) {
      const n = _countRepeats(_tryBuild(state, palette, labCache, algo));
      if (n < bestCount) {
        bestCount = n;
        bestAlgo  = algo;
        if (n === 0) break;
      }
    }

    if (bestAlgo) {
      pushUndo();
      updateUndoButtons();
      setAlgorithm(bestAlgo);
      syncUiToState();
      renderAll();
      if (bestCount === 0) {
        showToast(t('toasts.velocity.repeatsResolvedSwitched', { algorithm: bestAlgo }), 'success');
      } else {
        showToast(t('toasts.velocity.switchedAlgorithmRepeats', { algorithm: bestAlgo, count: bestCount }), 'warning', 3500);
      }
      return;
    }

    const MIN_STEPS = 2;
    if (state.steps <= MIN_STEPS) {
      showToast(t('toasts.velocity.couldNotResolveStops'), 'warning', 4000);
      return;
    }

    let trialSteps = state.steps - 1;
    while (trialSteps >= MIN_STEPS) {
      if (_countRepeats(_tryBuild(state, palette, labCache, null, trialSteps)) === 0) break;
      trialSteps--;
    }

    if (trialSteps < MIN_STEPS) {
      showToast(t('toasts.velocity.couldNotResolveStops'), 'warning', 4000);
      return;
    }

    pushUndo();
    updateUndoButtons();
    setSteps(trialSteps);
    syncUiToState();
    renderAll();
    showToast(t('toasts.velocity.repeatsResolvedSteps', { count: trialSteps }), 'success');
  };

  button.addEventListener('click', onAutoFix);
  return () => button.removeEventListener('click', onAutoFix);
}
