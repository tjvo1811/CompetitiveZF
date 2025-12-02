import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface AppState {
    // Theme
    theme: 'light' | 'dark';
    setTheme: (theme: 'light' | 'dark') => void;
    toggleTheme: () => void;

    // Sidebar
    sidebarCollapsed: boolean;
    setSidebarCollapsed: (collapsed: boolean) => void;
    toggleSidebar: () => void;

    // Tutorial
    tutorialCompleted: boolean;
    setTutorialCompleted: (completed: boolean) => void;
    tutorialStep: number;
    setTutorialStep: (step: number) => void;

    // Preferences
    animationSpeed: number; // 0.5 to 3.0
    setAnimationSpeed: (speed: number) => void;
    gridVisible: boolean;
    setGridVisible: (visible: boolean) => void;
    snapToGrid: boolean;
    setSnapToGrid: (snap: boolean) => void;
    gridSize: number; // in pixels
    setGridSize: (size: number) => void;

    // Accessibility
    highContrast: boolean;
    setHighContrast: (enabled: boolean) => void;
    reducedMotion: boolean;
    setReducedMotion: (enabled: boolean) => void;
    fontSize: 'small' | 'medium' | 'large';
    setFontSize: (size: 'small' | 'medium' | 'large') => void;
    colorScheme: 'default' | 'deuteranopia' | 'protanopia' | 'tritanopia';
    setColorScheme: (scheme: 'default' | 'deuteranopia' | 'protanopia' | 'tritanopia') => void;

    // Auto-save
    autoSaveEnabled: boolean;
    setAutoSaveEnabled: (enabled: boolean) => void;
    lastSaveTime: number | null;
    setLastSaveTime: (time: number) => void;
}

export const useAppStore = create<AppState>()(
    persist(
        (set) => ({
            // Theme
            theme: 'light',
            setTheme: (theme) => {
                set({ theme });
                if (theme === 'dark') {
                    document.documentElement.classList.add('dark');
                } else {
                    document.documentElement.classList.remove('dark');
                }
            },
            toggleTheme: () => set((state) => {
                const newTheme = state.theme === 'light' ? 'dark' : 'light';
                if (newTheme === 'dark') {
                    document.documentElement.classList.add('dark');
                } else {
                    document.documentElement.classList.remove('dark');
                }
                return { theme: newTheme };
            }),

            // Sidebar
            sidebarCollapsed: false,
            setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
            toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

            // Tutorial
            tutorialCompleted: false,
            setTutorialCompleted: (completed) => set({ tutorialCompleted: completed }),
            tutorialStep: 0,
            setTutorialStep: (step) => set({ tutorialStep: step }),

            // Preferences
            animationSpeed: 1.0,
            setAnimationSpeed: (speed) => set({ animationSpeed: Math.max(0.5, Math.min(3.0, speed)) }),
            gridVisible: false,
            setGridVisible: (visible) => set({ gridVisible: visible }),
            snapToGrid: false,
            setSnapToGrid: (snap) => set({ snapToGrid: snap }),
            gridSize: 50,
            setGridSize: (size) => set({ gridSize: Math.max(10, Math.min(100, size)) }),

            // Accessibility
            highContrast: false,
            setHighContrast: (enabled) => set({ highContrast: enabled }),
            reducedMotion: false,
            setReducedMotion: (enabled) => set({ reducedMotion: enabled }),
            fontSize: 'medium',
            setFontSize: (size) => set({ fontSize: size }),
            colorScheme: 'default',
            setColorScheme: (scheme) => set({ colorScheme: scheme }),

            // Auto-save
            autoSaveEnabled: true,
            setAutoSaveEnabled: (enabled) => set({ autoSaveEnabled: enabled }),
            lastSaveTime: null,
            setLastSaveTime: (time) => set({ lastSaveTime: time }),
        }),
        {
            name: 'zero-forcing-app-storage',
            partialize: (state) => ({
                theme: state.theme,
                tutorialCompleted: state.tutorialCompleted,
                animationSpeed: state.animationSpeed,
                gridVisible: state.gridVisible,
                snapToGrid: state.snapToGrid,
                gridSize: state.gridSize,
                highContrast: state.highContrast,
                reducedMotion: state.reducedMotion,
                fontSize: state.fontSize,
                colorScheme: state.colorScheme,
                autoSaveEnabled: state.autoSaveEnabled,
            }),
        }
    )
);

// Initialize theme on load
if (typeof window !== 'undefined') {
    const stored = localStorage.getItem('zero-forcing-app-storage');
    if (stored) {
        try {
            const parsed = JSON.parse(stored);
            if (parsed.state?.theme === 'dark') {
                document.documentElement.classList.add('dark');
            }
        } catch (e) {
            // Ignore parse errors
        }
    }
}
