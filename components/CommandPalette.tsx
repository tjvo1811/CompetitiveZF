import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { AnalysisMode } from '../types';

interface Command {
    id: string;
    label: string;
    shortcut?: string;
    category: string;
    action: () => void;
}

interface CommandPaletteProps {
    isOpen: boolean;
    onClose: () => void;
    commands: Command[];
}

const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose, commands }) => {
    const [query, setQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const inputRef = useRef<HTMLInputElement>(null);
    const listRef = useRef<HTMLDivElement>(null);

    // Filter commands based on query
    const filteredCommands = useMemo(() => {
        if (!query.trim()) return commands;
        const lowerQuery = query.toLowerCase();
        return commands.filter(
            cmd => cmd.label.toLowerCase().includes(lowerQuery) || 
                   cmd.category.toLowerCase().includes(lowerQuery)
        );
    }, [commands, query]);

    // Group commands by category
    const groupedCommands = useMemo(() => {
        const groups: Record<string, Command[]> = {};
        filteredCommands.forEach(cmd => {
            if (!groups[cmd.category]) {
                groups[cmd.category] = [];
            }
            groups[cmd.category].push(cmd);
        });
        return groups;
    }, [filteredCommands]);

    // Reset selection when query changes
    useEffect(() => {
        setSelectedIndex(0);
    }, [query]);

    // Focus input when opened
    useEffect(() => {
        if (isOpen) {
            setQuery('');
            setSelectedIndex(0);
            setTimeout(() => inputRef.current?.focus(), 50);
        }
    }, [isOpen]);

    // Handle keyboard navigation
    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (e: KeyboardEvent) => {
            switch (e.key) {
                case 'ArrowDown':
                    e.preventDefault();
                    setSelectedIndex(prev => 
                        prev < filteredCommands.length - 1 ? prev + 1 : 0
                    );
                    break;
                case 'ArrowUp':
                    e.preventDefault();
                    setSelectedIndex(prev => 
                        prev > 0 ? prev - 1 : filteredCommands.length - 1
                    );
                    break;
                case 'Enter':
                    e.preventDefault();
                    if (filteredCommands[selectedIndex]) {
                        filteredCommands[selectedIndex].action();
                        onClose();
                    }
                    break;
                case 'Escape':
                    e.preventDefault();
                    onClose();
                    break;
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, filteredCommands, selectedIndex, onClose]);

    // Scroll selected item into view
    useEffect(() => {
        if (listRef.current && filteredCommands.length > 0) {
            const selectedEl = listRef.current.querySelector(`[data-index="${selectedIndex}"]`);
            selectedEl?.scrollIntoView({ block: 'nearest' });
        }
    }, [selectedIndex, filteredCommands.length]);

    const executeCommand = (command: Command) => {
        command.action();
        onClose();
    };

    let flatIndex = 0;

    return (
        <AnimatePresence>
            {isOpen && (
                <>
                    {/* Backdrop */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50"
                        onClick={onClose}
                    />

                    {/* Palette */}
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: -20 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: -20 }}
                        transition={{ duration: 0.15, ease: 'easeOut' }}
                        className="fixed top-[20%] left-1/2 -translate-x-1/2 w-full max-w-lg z-50"
                    >
                        <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                            {/* Search Input */}
                            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-700">
                                <svg
                                    className="w-5 h-5 text-slate-400"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth={2}
                                        d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                                    />
                                </svg>
                                <input
                                    ref={inputRef}
                                    type="text"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder="Type a command or search..."
                                    className="flex-1 bg-transparent text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none text-sm"
                                />
                                <kbd className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-400 bg-slate-100 dark:bg-slate-700 rounded">
                                    ESC
                                </kbd>
                            </div>

                            {/* Commands List */}
                            <div
                                ref={listRef}
                                className="max-h-80 overflow-y-auto py-2"
                            >
                                {filteredCommands.length === 0 ? (
                                    <div className="px-4 py-8 text-center text-slate-500 text-sm">
                                        No commands found
                                    </div>
                                ) : (
                                    Object.entries(groupedCommands).map(([category, cmds]) => (
                                        <div key={category}>
                                            <div className="px-4 py-1.5 text-xs font-medium text-slate-400 uppercase tracking-wider">
                                                {category}
                                            </div>
                                            {cmds.map((cmd) => {
                                                const currentIndex = flatIndex++;
                                                const isSelected = currentIndex === selectedIndex;
                                                return (
                                                    <button
                                                        key={cmd.id}
                                                        data-index={currentIndex}
                                                        onClick={() => executeCommand(cmd)}
                                                        onMouseEnter={() => setSelectedIndex(currentIndex)}
                                                        className={`w-full flex items-center justify-between px-4 py-2.5 text-sm transition-colors ${
                                                            isSelected
                                                                ? 'bg-st-red-50 dark:bg-st-red-900/20 text-st-red-700 dark:text-st-red-400'
                                                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                                                        }`}
                                                    >
                                                        <span>{cmd.label}</span>
                                                        {cmd.shortcut && (
                                                            <kbd className="text-xs font-medium text-slate-400 bg-slate-100 dark:bg-slate-700 px-1.5 py-0.5 rounded">
                                                                {cmd.shortcut}
                                                            </kbd>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    ))
                                )}
                            </div>

                            {/* Footer */}
                            <div className="flex items-center justify-between px-4 py-2 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-400">
                                <div className="flex items-center gap-4">
                                    <span className="flex items-center gap-1">
                                        <kbd className="px-1 py-0.5 bg-slate-200 dark:bg-slate-700 rounded text-[10px]">↑</kbd>
                                        <kbd className="px-1 py-0.5 bg-slate-200 dark:bg-slate-700 rounded text-[10px]">↓</kbd>
                                        <span>Navigate</span>
                                    </span>
                                    <span className="flex items-center gap-1">
                                        <kbd className="px-1 py-0.5 bg-slate-200 dark:bg-slate-700 rounded text-[10px]">↵</kbd>
                                        <span>Select</span>
                                    </span>
                                </div>
                            </div>
                        </div>
                    </motion.div>
                </>
            )}
        </AnimatePresence>
    );
};

// Hook to manage command palette state and commands
export function useCommandPalette(options: {
    onAnalyze: () => void;
    onReset: () => void;
    onToggleTheme: () => void;
    onSetInputMode: (mode: 'manual' | 'image' | 'visual') => void;
    onSetAnalysisMode: (mode: AnalysisMode) => void;
    inputMode: 'manual' | 'image' | 'visual';
    analysisMode: AnalysisMode;
}) {
    const [isOpen, setIsOpen] = useState(false);

    // Listen for Cmd+K / Ctrl+K
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                setIsOpen(prev => !prev);
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, []);

    const commands: Command[] = [
        // Actions
        {
            id: 'analyze',
            label: 'Analyze Graph',
            shortcut: 'Space',
            category: 'Actions',
            action: () => {
                options.onAnalyze();
            },
        },
        {
            id: 'reset',
            label: 'Reset Graph',
            shortcut: 'R',
            category: 'Actions',
            action: options.onReset,
        },
        {
            id: 'toggle-theme',
            label: 'Toggle Dark Mode',
            category: 'Actions',
            action: options.onToggleTheme,
        },

        // Input Modes
        {
            id: 'mode-manual',
            label: options.inputMode === 'manual' ? '✓ Manual Input' : 'Manual Input',
            category: 'Input Mode',
            action: () => options.onSetInputMode('manual'),
        },
        {
            id: 'mode-visual',
            label: options.inputMode === 'visual' ? '✓ Visual Editor' : 'Visual Editor',
            category: 'Input Mode',
            action: () => options.onSetInputMode('visual'),
        },
        {
            id: 'mode-image',
            label: options.inputMode === 'image' ? '✓ From Image' : 'From Image',
            category: 'Input Mode',
            action: () => options.onSetInputMode('image'),
        },

        // Analysis Modes
        {
            id: 'analysis-efficient',
            label: options.analysisMode === 'efficient' ? '✓ Efficient Set Analysis' : 'Efficient Set Analysis',
            category: 'Standard Analysis',
            action: () => options.onSetAnalysisMode('efficient'),
        },
        {
            id: 'analysis-minimum',
            label: options.analysisMode === 'minimumSet' ? '✓ Minimum Set Analysis' : 'Minimum Set Analysis',
            category: 'Standard Analysis',
            action: () => options.onSetAnalysisMode('minimumSet'),
        },
        {
            id: 'analysis-time',
            label: options.analysisMode === 'minimumTime' ? '✓ Minimum Time Analysis' : 'Minimum Time Analysis',
            category: 'Standard Analysis',
            action: () => options.onSetAnalysisMode('minimumTime'),
        },
        {
            id: 'analysis-competitive',
            label: options.analysisMode === 'competitive' ? '✓ Competitive Analysis' : 'Competitive Analysis',
            category: 'Competitive Analysis',
            action: () => options.onSetAnalysisMode('competitive'),
        },
        {
            id: 'analysis-competitive-balanced',
            label: options.analysisMode === 'competitiveBalanced' ? '✓ Balanced Competitive Analysis' : 'Balanced Competitive Analysis',
            category: 'Competitive Analysis',
            action: () => options.onSetAnalysisMode('competitiveBalanced'),
        },
    ];

    return {
        isOpen,
        setIsOpen,
        close: () => setIsOpen(false),
        commands,
    };
}

export default CommandPalette;

