// src/lib/aerolux/velocity/keyboard.js
import { t } from '../../../stores/locale.svelte.js';

export function initKeyboardShortcuts({
  undo,
  redo,
  focusSwatch,
  getHoveredSwatchIdx,
  getGridCols,
  getSwatchEls,
  setPickingTint,
  showToast,
  getOutputText,
}) {
  const handleKeyDown = e => {
    const tag = document.activeElement.tagName;

    const typingInText = tag === 'TEXTAREA' ||
      (tag === 'INPUT' || tag === 'TEXTAREA' || ['ai-prompt','auto-ai-prompt-input'].includes(document.activeElement.id));

    if (!typingInText && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();
      const cols     = getGridCols();
      const swatches = getSwatchEls();
      if (!swatches.length) return;
      const cur  = getHoveredSwatchIdx();
      let next   = cur;
      if (e.key === 'ArrowRight') next = cur + 1;
      if (e.key === 'ArrowLeft')  next = cur - 1;
      if (e.key === 'ArrowDown')  next = cur + cols;
      if (e.key === 'ArrowUp')    next = cur - cols;
      focusSwatch(next);
      return;
    }

    if (!typingInText && e.key === 'Enter') {
      const swatches = getSwatchEls();
      const target   = swatches[getHoveredSwatchIdx()];
      if (target && !target.classList.contains('al-sw-disabled')) {
        e.preventDefault();
        target.click();
        return;
      }
    }

    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape') {
      document.getElementById('help-modal')?.classList.remove('open');
      setPickingTint(false);
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'z') { e.preventDefault(); undo(); }
      if (e.key === 'y' || e.key === 'Y') { e.preventDefault(); redo(); }
      if (e.key === 'c') {
        if (window.getSelection()?.toString()) return;
        const output = getOutputText();
        if (!output) return;
        e.preventDefault();
        navigator.clipboard.writeText(output).then(
          () => showToast(t('toasts.copiedToClipboard'), 'success', 1500),
          () => {}
        );
      }
    }

    if (e.key === 'r' || e.key === 'R') document.getElementById('randomise-btn')?.click();
    if (e.key === 'Delete')             document.getElementById('stop-del-btn')?.click();
  };
  document.addEventListener('keydown', handleKeyDown);
  return () => document.removeEventListener('keydown', handleKeyDown);
}
