// src/lib/aerolux/kinetic/kinetic-state.js
// MAIN ENGINE FILE
// undo/redo tracker for kinetic

import { t } from '../../../stores/locale.svelte.js';

const MAX_UNDO    = 40;
const MAX_HISTORY = 12;

export function createUndoEngine({ 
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
    }

    function undo() {
        if (!undoStack.length) {
            onToast(t('toasts.kinetic.nothingToUndo'), 'info', 1200);
            return;
        }
        redoStack.push(getSnapshot());
        applySnapshot(undoStack.pop());
        afterRestore?.();
        onToast(t('toasts.kinetic.undone'), 'info', 1000);
        return true;
    }

    function redo() {
        if (!redoStack.length) {
            onToast(t('toasts.kinetic.nothingToRedo'), 'info', 1200);
            return false;
        }
        undoStack.push(getSnapshot());
        applySnapshot(redoStack.pop());
        afterRestore?.();
        onToast(t('toasts.kinetic.redone'), 'info', 1000);
        return true;
    }

    function canUndo() { return undoStack.length > 0; }
    function canRedo() { return redoStack.length > 0; }

    // session history

    function pushHistory(entry) {
        history.unshift(entry);
        if (history.length > MAX_HISTORY) history.pop();
        onHistoryChange([...history]);
    }

    function clearHistory() {
        history = [];
        onHistoryChange?.([]);
    }

    function clear() {
        undoStack = [];
        redoStack = [];
        history = [];
        onHistoryChange?.([]);
        onStackChange?.();
    }

    function getHistory() {
        return [...history];
    }

    // public API

    return { 
        pushUndo, 
        undo, 
        redo, 
        canUndo, 
        canRedo, 
        pushHistory,
        clearHistory,
        clear,
        getHistory, 
    };
}
