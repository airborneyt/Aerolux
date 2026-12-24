// src/lib/aerolux/velocity/velocity-state.js
import { t } from '../../../stores/locale.svelte.js';

const MAX_UNDO    = 40;
const MAX_HISTORY = 12;

export function createEditorState({
  getSnapshot,
  applySnapshot,
  afterRestore,
  onToast,
  onHistoryChange,
  onStackChange,
}) {

  let undoStack = [];
  let redoStack = [];
  let history   = [];


  function pushUndo() {
    undoStack.push(getSnapshot());
    if (undoStack.length > MAX_UNDO) undoStack.shift();
    redoStack = [];
    _notifyButtonState();
  }

  function undo() {
    if (!undoStack.length) {
      onToast(t('toasts.velocity.nothingToUndo'), 'info', 1200);
      return;
    }
    redoStack.push(getSnapshot());
    applySnapshot(undoStack.pop());
    afterRestore();
    onToast(t('toasts.velocity.undone'), 'info', 1000);
    _notifyButtonState();
  }

  function redo() {
    if (!redoStack.length) {
      onToast(t('toasts.velocity.nothingToRedo'), 'info', 1200);
      return;
    }
    undoStack.push(getSnapshot());
    applySnapshot(redoStack.pop());
    afterRestore();
    onToast(t('toasts.velocity.redone'), 'info', 1000);
    _notifyButtonState();
  }

  function canUndo() { return undoStack.length > 0; }
  function canRedo() { return redoStack.length > 0; }

  function _notifyButtonState() {
    if (typeof onStackChange === 'function') onStackChange();
  }


  function pushHistory(entry) {
    history.unshift(entry);
    if (history.length > MAX_HISTORY) history.pop();
    onHistoryChange([...history]);
  }

  function clearHistory() {
    history = [];
    onHistoryChange([]);
  }

  function getHistory() {
    return [...history];
  }


  return {
    pushUndo,
    undo,
    redo,
    canUndo,
    canRedo,
    pushHistory,
    clearHistory,
    getHistory,
  };
}