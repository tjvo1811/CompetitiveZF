import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Graph } from '../types';
import { createCycleGraph, createGridGraph, createHouseGraph, createRandomGraph } from '../services/graphPresets';

interface GraphPresetsProps {
    onSelectGraph: (graph: Graph) => void;
}

export const GraphPresets: React.FC<GraphPresetsProps> = ({ onSelectGraph }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [randomNodeCount, setRandomNodeCount] = useState(10);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleGridSelect = (size: number) => {
        const graph = createGridGraph(size, size);
        onSelectGraph(graph);
        setIsOpen(false);
    };

    const handleCycleSelect = () => {
        const graph = createCycleGraph(8);
        onSelectGraph(graph);
        setIsOpen(false);
    };

    const handleHouseSelect = () => {
        const graph = createHouseGraph();
        onSelectGraph(graph);
        setIsOpen(false);
    };

    const handleRandomSelect = () => {
        const graph = createRandomGraph(randomNodeCount);
        onSelectGraph(graph);
        setIsOpen(false);
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="lab-mono flex items-center gap-1.5 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 bg-transparent hover:bg-black/5 dark:hover:bg-white/5 border border-[var(--lab-line)] rounded-[2px] transition-colors whitespace-nowrap"
            >
                Presets
                <ChevronDown className={`h-2.5 w-2.5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence initial={false}>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.12 }}
                        className="absolute top-full left-0 mt-2 w-52 bg-[var(--lab-panel)] border border-[var(--lab-line)] rounded-[2px] shadow-[3px_3px_0_rgba(55,44,31,0.14)] z-[100]"
                    >
                        <div className="p-1">
                            <button onClick={() => handleGridSelect(3)} className="lab-mono w-full px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5">3×3 Grid</button>
                            <button onClick={() => handleGridSelect(4)} className="lab-mono w-full px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5">4×4 Grid</button>
                            <button onClick={() => handleGridSelect(5)} className="lab-mono w-full px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5">5×5 Grid</button>
                            <button onClick={handleCycleSelect} className="lab-mono w-full px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5">Cycle · 8 Nodes</button>
                            <button onClick={handleHouseSelect} className="lab-mono w-full px-3 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5">House · 5 Nodes</button>
                            <div className="mt-1 border-t border-[var(--lab-line)] px-3 pb-2 pt-2">
                                <div className="mb-1.5 flex items-center justify-between">
                                    <span className="lab-mono text-[10px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">Random Graph</span>
                                    <span className="lab-mono text-[10px] text-slate-500 dark:text-slate-400">{randomNodeCount} Nodes</span>
                                </div>
                                <input
                                    type="range"
                                    min="2"
                                    max="20"
                                    value={randomNodeCount}
                                    onChange={(e) => setRandomNodeCount(Number(e.target.value))}
                                    className="w-full accent-st-red-600"
                                    aria-label="Number of random graph nodes"
                                />
                                <button onClick={handleRandomSelect} className="lab-run-button mt-2 w-full px-3 py-1.5 text-[10px] font-bold text-white transition-all">Generate Random</button>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};
