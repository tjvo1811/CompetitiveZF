import { useState, useEffect } from 'react';
import type { Graph } from '../types';

const AUTO_SAVE_KEY = 'zero-forcing-graph-autosave';
const AUTO_SAVE_INTERVAL = 30000; // 30 seconds

interface SavedData {
    graph: Graph;
    timestamp: number;
}

export const useAutoSave = (
    graph: Graph,
    enabled: boolean,
    onSave?: (timestamp: number) => void
) => {
    const [lastSaved, setLastSaved] = useState<number | null>(null);

    // Auto-save effect
    useEffect(() => {
        if (!enabled) return;

        const timer = setInterval(() => {
            const timestamp = Date.now();
            const dataToSave: SavedData = {
                graph,
                timestamp,
            };

            try {
                localStorage.setItem(AUTO_SAVE_KEY, JSON.stringify(dataToSave));
                setLastSaved(timestamp);
                onSave?.(timestamp);
            } catch (error) {
                console.error('Failed to auto-save:', error);
            }
        }, AUTO_SAVE_INTERVAL);

        return () => clearInterval(timer);
    }, [graph, enabled, onSave]);

    // Load saved data
    const loadSaved = (): Graph | null => {
        try {
            const saved = localStorage.getItem(AUTO_SAVE_KEY);
            if (!saved) return null;

            const data: SavedData = JSON.parse(saved);
            return data.graph;
        } catch (error) {
            console.error('Failed to load auto-save:', error);
            return null;
        }
    };

    // Clear saved data
    const clearSaved = () => {
        try {
            localStorage.removeItem(AUTO_SAVE_KEY);
            setLastSaved(null);
        } catch (error) {
            console.error('Failed to clear auto-save:', error);
        }
    };

    // Check if there's saved data
    const hasSavedData = (): boolean => {
        try {
            const saved = localStorage.getItem(AUTO_SAVE_KEY);
            return saved !== null;
        } catch {
            return false;
        }
    };

    return {
        lastSaved,
        loadSaved,
        clearSaved,
        hasSavedData,
    };
};
