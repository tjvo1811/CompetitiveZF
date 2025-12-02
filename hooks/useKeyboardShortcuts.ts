import { useEffect, useCallback, useRef } from 'react';

export interface KeyboardShortcut {
    key: string;
    ctrl?: boolean;
    shift?: boolean;
    alt?: boolean;
    meta?: boolean;
    description: string;
    action: () => void;
    enabled?: boolean;
}

interface UseKeyboardShortcutsOptions {
    shortcuts: KeyboardShortcut[];
    enabled?: boolean;
}

export const useKeyboardShortcuts = ({
    shortcuts,
    enabled = true,
}: UseKeyboardShortcutsOptions) => {
    const shortcutsRef = useRef(shortcuts);

    // Update ref when shortcuts change
    useEffect(() => {
        shortcutsRef.current = shortcuts;
    }, [shortcuts]);

    const handleKeyDown = useCallback((event: KeyboardEvent) => {
        if (!enabled) return;

        // Don't trigger shortcuts when typing in input fields
        const target = event.target as HTMLElement;
        if (
            target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable
        ) {
            // Allow some shortcuts even in input fields (like Ctrl+Z)
            const allowedInInputs = ['z', 'Z'];
            if (!allowedInInputs.includes(event.key) || !event.ctrlKey && !event.metaKey) {
                return;
            }
        }

        for (const shortcut of shortcutsRef.current) {
            if (shortcut.enabled === false) continue;

            const keyMatches = event.key.toLowerCase() === shortcut.key.toLowerCase();
            const ctrlMatches = !!shortcut.ctrl === (event.ctrlKey || event.metaKey);
            const shiftMatches = !!shortcut.shift === event.shiftKey;
            const altMatches = !!shortcut.alt === event.altKey;

            if (keyMatches && ctrlMatches && shiftMatches && altMatches) {
                event.preventDefault();
                event.stopPropagation();
                shortcut.action();
                break;
            }
        }
    }, [enabled]);

    useEffect(() => {
        if (!enabled) return;

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [enabled, handleKeyDown]);

    return { shortcuts: shortcutsRef.current };
};

// Helper function to format shortcut for display
export const formatShortcut = (shortcut: KeyboardShortcut): string => {
    const parts: string[] = [];

    if (shortcut.ctrl || shortcut.meta) {
        parts.push(navigator.platform.includes('Mac') ? '⌘' : 'Ctrl');
    }
    if (shortcut.shift) {
        parts.push('⇧');
    }
    if (shortcut.alt) {
        parts.push(navigator.platform.includes('Mac') ? '⌥' : 'Alt');
    }

    parts.push(shortcut.key.toUpperCase());

    return parts.join('+');
};
