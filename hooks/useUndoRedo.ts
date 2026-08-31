import { useState, useCallback } from 'react';
import type { Graph } from '../types';

interface UseUndoRedoReturn {
    state: Graph;
    setState: (newState: Graph) => void;
    undo: () => void;
    redo: () => void;
    canUndo: boolean;
    canRedo: boolean;
    reset: (initialState: Graph) => void;
    clearHistory: () => void;
}

export const useUndoRedo = (
    initialState: Graph,
    maxHistory: number = 50
): UseUndoRedoReturn => {
    const [timeline, setTimeline] = useState({
        history: [initialState],
        currentIndex: 0,
    });

    const setState = useCallback((newState: Graph) => {
        setTimeline(prev => {
            const newHistory = prev.history.slice(0, prev.currentIndex + 1);
            newHistory.push(newState);
            if (newHistory.length > maxHistory) {
                const trimmedHistory = newHistory.slice(-maxHistory);
                return {
                    history: trimmedHistory,
                    currentIndex: trimmedHistory.length - 1,
                };
            }
            return {
                history: newHistory,
                currentIndex: newHistory.length - 1,
            };
        });
    }, [maxHistory]);

    const undo = useCallback(() => {
        setTimeline(prev => prev.currentIndex === 0
            ? prev
            : { ...prev, currentIndex: prev.currentIndex - 1 });
    }, []);

    const redo = useCallback(() => {
        setTimeline(prev => prev.currentIndex >= prev.history.length - 1
            ? prev
            : { ...prev, currentIndex: prev.currentIndex + 1 });
    }, []);

    const reset = useCallback((newInitialState: Graph) => {
        setTimeline({ history: [newInitialState], currentIndex: 0 });
    }, []);

    const clearHistory = useCallback(() => {
        setTimeline(prev => ({
            history: [prev.history[prev.currentIndex]],
            currentIndex: 0,
        }));
    }, []);

    const { history, currentIndex } = timeline;

    return {
        state: history[currentIndex],
        setState,
        undo,
        redo,
        canUndo: currentIndex > 0,
        canRedo: currentIndex < history.length - 1,
        reset,
        clearHistory,
    };
};
