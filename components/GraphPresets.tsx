import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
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
    const buttonRef = useRef<HTMLButtonElement>(null);
    const menuRef = useRef<HTMLDivElement>(null);
    const [menuPosition, setMenuPosition] = useState<{ left: number; top: number; maxHeight?: number }>({ left: 8, top: 8 });

    useLayoutEffect(() => {
        const button = buttonRef.current;
        const menu = menuRef.current;
        if (!isOpen || !button || !menu) return;

        const margin = 8;
        const gap = 8;
        const anchor = button.getBoundingClientRect();
        const naturalHeight = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
        const roomBelow = Math.max(0, window.innerHeight - anchor.bottom - gap - margin);
        const roomAbove = Math.max(0, anchor.top - gap - margin);
        const openAbove = roomBelow < naturalHeight && roomAbove > roomBelow;
        const maxHeight = openAbove ? roomAbove : roomBelow;
        const height = Math.min(naturalHeight, maxHeight);
        const top = openAbove ? anchor.top - gap - height : anchor.bottom + gap;

        setMenuPosition({
            left: Math.max(margin, Math.min(anchor.left, document.documentElement.clientWidth - menu.offsetWidth - margin)),
            top: Math.max(margin, Math.min(top, window.innerHeight - height - margin)),
            maxHeight,
        });
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;

        const closeMenu = () => setIsOpen(false);
        const handleClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) {
                closeMenu();
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                closeMenu();
                buttonRef.current?.focus({ preventScroll: true });
            }
        };
        const handleScroll = (event: Event) => {
            if (!(event.target instanceof Node) || !menuRef.current?.contains(event.target)) closeMenu();
        };

        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleKeyDown);
        window.addEventListener('resize', closeMenu);
        window.addEventListener('scroll', handleScroll, true);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('resize', closeMenu);
            window.removeEventListener('scroll', handleScroll, true);
        };
    }, [isOpen]);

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
        <div className="relative">
            <button
                ref={buttonRef}
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
                className="lab-mono flex items-center gap-1.5 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 bg-transparent hover:bg-black/5 dark:hover:bg-white/5 border border-[var(--lab-line)] rounded-[2px] transition-colors whitespace-nowrap"
            >
                Presets
                <ChevronDown className={`h-2.5 w-2.5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {createPortal(<AnimatePresence initial={false}>
                {isOpen && (
                    <motion.div
                        ref={menuRef}
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.12 }}
                        style={menuPosition}
                        className="fixed w-52 max-w-[calc(100%-16px)] overflow-y-auto overscroll-contain bg-[var(--lab-panel)] border border-[var(--lab-line)] rounded-[2px] shadow-[3px_3px_0_rgba(55,44,31,0.14)] z-[100]"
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
            </AnimatePresence>, document.body)}
        </div>
    );
};
