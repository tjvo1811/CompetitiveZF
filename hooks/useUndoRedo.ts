import { useState, useCallback, useRef } from 'react';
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
    const [history, setHistory] = useState<Graph[]>([initialState]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const isUndoRedoAction = useRef(false);

    const setState = useCallback((newState: Graph) => {
        if (isUndoRedoAction.current) {
            isUndoRedoAction.current = false;
            return;
        }

        setHistory((prev) => {
            // Remove any future states if we're not at the end
            const newHistory = prev.slice(0, currentIndex + 1);

            // Add new state
            newHistory.push(newState);

            // Limit history size
            if (newHistory.length > maxHistory) {
                return newHistory.slice(newHistory.length - maxHistory);
            }

            return newHistory;
        });

        setCurrentIndex((prev) => {
            const newIndex = prev + 1;
            return newIndex >= maxHistory ? maxHistory - 1 : newIndex;
        });
    }, [currentIndex, maxHistory]);

    const undo = useCallback(() => {
        if (currentIndex > 0) {
            isUndoRedoAction.current = true;
            setCurrentIndex((prev) => prev - 1);
        }
    }, [currentIndex]);

    const redo = useCallback(() => {
        if (currentIndex < history.length - 1) {
            isUndoRedoAction.current = true;
            setCurrentIndex((prev) => prev + 1);
        }
    }, [currentIndex, history.length]);

    const reset = useCallback((newInitialState: Graph) => {
        setHistory([newInitialState]);
        setCurrentIndex(0);
    }, []);

    const clearHistory = useCallback(() => {
        const currentState = history[currentIndex];
        setHistory([currentState]);
        setCurrentIndex(0);
    }, [history, currentIndex]);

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
