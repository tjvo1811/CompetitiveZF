import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MousePointerIcon, PlusCircleIcon, Share2Icon, Trash2Icon } from './IconComponents';

type VisualTool = 'select' | 'addNode' | 'addEdge' | 'remove';

interface FloatingToolbarProps {
    isVisible: boolean;
    activeTool: VisualTool;
    onToolChange: (tool: VisualTool) => void;
    onClearGraph: () => void;
}

const tools: { id: VisualTool; icon: React.FC<{ className?: string }>; label: string; shortcut: string }[] = [
    { id: 'select', icon: MousePointerIcon, label: 'Select', shortcut: 'V' },
    { id: 'addNode', icon: PlusCircleIcon, label: 'Add Node', shortcut: 'N' },
    { id: 'addEdge', icon: Share2Icon, label: 'Add Edge', shortcut: 'E' },
    { id: 'remove', icon: Trash2Icon, label: 'Remove', shortcut: 'X' },
];

const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
    isVisible,
    activeTool,
    onToolChange,
    onClearGraph,
}) => {
    return (
        <AnimatePresence>
            {isVisible && (
                <motion.div
                    initial={{ opacity: 0, y: 20, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 20, scale: 0.95 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="graph-editor-toolbar absolute bottom-6 left-1/2 -translate-x-1/2 z-10"
                >
                    <div className="flex items-center gap-1 bg-white/95 dark:bg-slate-800/95 backdrop-blur-md rounded-2xl shadow-xl border border-slate-200/50 dark:border-slate-700/50 p-1.5">
                        {/* Tool buttons */}
                        <div className="flex items-center gap-0.5">
                            {tools.map((tool) => {
                                const Icon = tool.icon;
                                const isActive = activeTool === tool.id;
                                return (
                                    <motion.button
                                        key={tool.id}
                                        onClick={() => onToolChange(tool.id)}
                                        whileHover={{ scale: 1.05 }}
                                        whileTap={{ scale: 0.95 }}
                                        className={`relative p-2.5 rounded-xl transition-colors group ${
                                            isActive
                                                ? 'bg-st-red-600 text-white shadow-md'
                                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                                        }`}
                                        aria-label={tool.label}
                                        title={`${tool.label} (${tool.shortcut})`}
                                    >
                                        <Icon className="h-5 w-5" />
                                        {/* Tooltip */}
                                        <span className="absolute -top-10 left-1/2 -translate-x-1/2 px-2 py-1 bg-slate-900 text-white text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
                                            {tool.label}
                                            <span className="ml-1.5 text-slate-400 font-mono">{tool.shortcut}</span>
                                        </span>
                                    </motion.button>
                                );
                            })}
                        </div>

                        {/* Divider */}
                        <div className="w-px h-8 bg-slate-200 dark:bg-slate-600 mx-1" />

                        {/* Clear graph button */}
                        <motion.button
                            onClick={onClearGraph}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            className="p-2.5 rounded-xl text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors group relative"
                            aria-label="Clear Graph"
                            title="Clear Graph"
                        >
                            <Trash2Icon className="h-5 w-5" />
                            <span className="absolute -top-10 left-1/2 -translate-x-1/2 px-2 py-1 bg-slate-900 text-white text-xs rounded-md opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap">
                                Clear All
                            </span>
                        </motion.button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

export default FloatingToolbar;
