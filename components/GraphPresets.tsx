import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Graph } from '../types';

interface GraphPresetsProps {
    onSelectGraph: (graph: Graph) => void;
}

// Generate grid graph
const generateGridGraph = (rows: number, cols: number): Graph => {
    const nodes: Graph['nodes'] = [];
    const edges: Graph['edges'] = [];

    // Grid spacing
    const spacing = 80;
    const startX = 400 - (cols - 1) * spacing / 2;
    const startY = 300 - (rows - 1) * spacing / 2;

    // Create nodes with initial positions
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const x = startX + c * spacing;
            const y = startY + r * spacing;
            nodes.push({ 
                id: `grid-${r}-${c}`,
                x: x,
                y: y
            });
        }
    }

    // Create edges (horizontal and vertical connections)
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const currentId = `grid-${r}-${c}`;
            
            // Right neighbor
            if (c < cols - 1) {
                edges.push({ source: currentId, target: `grid-${r}-${c + 1}` });
            }
            
            // Bottom neighbor
            if (r < rows - 1) {
                edges.push({ source: currentId, target: `grid-${r + 1}-${c}` });
            }
        }
    }

    return { nodes, edges };
};

// Generate cycle graph
const generateCycleGraph = (n: number): Graph => {
    const nodes: Graph['nodes'] = [];
    const edges: Graph['edges'] = [];

    for (let i = 0; i < n; i++) {
        nodes.push({ id: `c${i}` });
    }

    for (let i = 0; i < n; i++) {
        edges.push({ source: `c${i}`, target: `c${(i + 1) % n}` });
    }

    return { nodes, edges };
};

// Generate house graph (pentagon with a triangle on top)
const generateHouseGraph = (): Graph => {
    const nodes: Graph['nodes'] = [
        { id: 'h0' }, // Bottom left
        { id: 'h1' }, // Bottom right
        { id: 'h2' }, // Top right
        { id: 'h3' }, // Top peak
        { id: 'h4' }, // Top left
    ];

    const edges: Graph['edges'] = [
        { source: 'h0', target: 'h1' }, // Base
        { source: 'h1', target: 'h2' }, // Right wall
        { source: 'h2', target: 'h3' }, // Right roof
        { source: 'h3', target: 'h4' }, // Left roof
        { source: 'h4', target: 'h0' }, // Left wall
        { source: 'h0', target: 'h2' }, // Diagonal (optional, makes it a house)
    ];

    return { nodes, edges };
};

// Generate random graph
const generateRandomGraph = (numNodes: number): Graph => {
    const nodes: Graph['nodes'] = [];
    const edges: Graph['edges'] = [];
    const edgeSet = new Set<string>();

    // Create nodes
    for (let i = 0; i < numNodes; i++) {
        nodes.push({ id: `r${i}` });
    }

    // Generate random edges (ensure connectivity)
    // First, create a spanning tree to ensure connectivity
    for (let i = 1; i < numNodes; i++) {
        const target = Math.floor(Math.random() * i);
        const edgeKey = `r${target}-r${i}`;
        const reverseKey = `r${i}-r${target}`;
        if (!edgeSet.has(edgeKey) && !edgeSet.has(reverseKey)) {
            edges.push({ source: `r${target}`, target: `r${i}` });
            edgeSet.add(edgeKey);
            edgeSet.add(reverseKey);
        }
    }

    // Add additional random edges (about 30% more edges)
    const additionalEdges = Math.floor(numNodes * 0.3);
    for (let i = 0; i < additionalEdges; i++) {
        const source = Math.floor(Math.random() * numNodes);
        const target = Math.floor(Math.random() * numNodes);
        
        if (source !== target) {
            const edgeKey = `r${source}-r${target}`;
            const reverseKey = `r${target}-r${source}`;
            if (!edgeSet.has(edgeKey) && !edgeSet.has(reverseKey)) {
                edges.push({ source: `r${source}`, target: `r${target}` });
                edgeSet.add(edgeKey);
                edgeSet.add(reverseKey);
            }
        }
    }

    return { nodes, edges };
};

export const GraphPresets: React.FC<GraphPresetsProps> = ({ onSelectGraph }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [hoveredItem, setHoveredItem] = useState<string | null>(null);
    const [randomNodeCount, setRandomNodeCount] = useState(10);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
                setHoveredItem(null);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleGridSelect = (size: number) => {
        const graph = generateGridGraph(size, size);
        onSelectGraph(graph);
        setIsOpen(false);
        setHoveredItem(null);
    };

    const handleCycleSelect = () => {
        const graph = generateCycleGraph(8); // Default cycle of 8 nodes
        onSelectGraph(graph);
        setIsOpen(false);
        setHoveredItem(null);
    };

    const handleHouseSelect = () => {
        const graph = generateHouseGraph();
        onSelectGraph(graph);
        setIsOpen(false);
        setHoveredItem(null);
    };

    const handleRandomSelect = () => {
        const graph = generateRandomGraph(randomNodeCount);
        onSelectGraph(graph);
        setIsOpen(false);
        setHoveredItem(null);
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="flex items-center gap-1.5 px-3 py-1 text-lg font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 bg-transparent hover:bg-slate-100 dark:hover:bg-slate-800/50 border border-transparent hover:border-slate-300 dark:hover:border-slate-600 rounded-md transition-all duration-200 whitespace-nowrap"
            >
                Graph Presets
                <ChevronDown className={`h-2.5 w-2.5 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
                {isOpen && (
                    <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        transition={{ duration: 0.2 }}
                        className="absolute top-full left-0 mt-2 w-56 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg shadow-lg z-[100] overflow-visible"
                    >
                        <div className="py-1">
                            {/* Grid Graphs */}
                            <div 
                                className="relative"
                                onMouseEnter={() => setHoveredItem('grid')}
                                onMouseLeave={(e) => {
                                    // Don't close if moving to submenu
                                    const relatedTarget = e.relatedTarget as HTMLElement;
                                    if (!relatedTarget || !relatedTarget.closest('.grid-submenu')) {
                                        setHoveredItem(null);
                                    }
                                }}
                            >
                                <div className="w-full px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-between">
                                    <button 
                                        className="flex-1 text-left"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setHoveredItem(hoveredItem === 'grid' ? null : 'grid');
                                        }}
                                    >
                                        Grid Graphs
                                    </button>
                                    <button
                                        className="p-1 hover:bg-slate-200 dark:hover:bg-slate-600 rounded"
                                        onMouseEnter={() => setHoveredItem('grid')}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setHoveredItem(hoveredItem === 'grid' ? null : 'grid');
                                        }}
                                    >
                                        <ChevronDown className="h-3 w-3 rotate-[-90deg]" />
                                    </button>
                                </div>
                                
                                <AnimatePresence>
                                    {hoveredItem === 'grid' && (
                                        <motion.div
                                            initial={{ opacity: 0, x: -10 }}
                                            animate={{ opacity: 1, x: 0 }}
                                            exit={{ opacity: 0, x: -10 }}
                                            onMouseEnter={() => setHoveredItem('grid')}
                                            onMouseLeave={() => setHoveredItem(null)}
                                            className="grid-submenu absolute left-full top-0 ml-1 w-32 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg shadow-lg z-[101]"
                                        >
                                            <button
                                                onClick={() => handleGridSelect(3)}
                                                className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                                            >
                                                3×3 Grid
                                            </button>
                                            <button
                                                onClick={() => handleGridSelect(4)}
                                                className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                                            >
                                                4×4 Grid
                                            </button>
                                            <button
                                                onClick={() => handleGridSelect(5)}
                                                className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                                            >
                                                5×5 Grid
                                            </button>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>

                            {/* Cycle Graphs */}
                            <button
                                onClick={handleCycleSelect}
                                className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                            >
                                Cycle Graph
                            </button>

                            {/* House Graph */}
                            <button
                                onClick={handleHouseSelect}
                                className="w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                            >
                                House Graph
                            </button>

                            {/* Random Graph */}
                            <div 
                                className="relative"
                                onMouseEnter={() => setHoveredItem('random')}
                                onMouseLeave={(e) => {
                                    // Don't close if moving to submenu
                                    const relatedTarget = e.relatedTarget as HTMLElement;
                                    if (!relatedTarget || !relatedTarget.closest('.random-submenu')) {
                                        setHoveredItem(null);
                                    }
                                }}
                            >
                                <div className="w-full px-4 py-2 text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-between">
                                    <button 
                                        className="flex-1 text-left"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setHoveredItem(hoveredItem === 'random' ? null : 'random');
                                        }}
                                    >
                                        Random Graph
                                    </button>
                                    <button
                                        className="p-1 hover:bg-slate-200 dark:hover:bg-slate-600 rounded"
                                        onMouseEnter={() => setHoveredItem('random')}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            setHoveredItem(hoveredItem === 'random' ? null : 'random');
                                        }}
                                    >
                                        <ChevronDown className="h-3 w-3 rotate-[-90deg]" />
                                    </button>
                                </div>
                                
                                <AnimatePresence>
                                    {hoveredItem === 'random' && (
                                        <motion.div
                                            initial={{ opacity: 0, x: -10 }}
                                            animate={{ opacity: 1, x: 0 }}
                                            exit={{ opacity: 0, x: -10 }}
                                            onMouseEnter={() => setHoveredItem('random')}
                                            onMouseLeave={() => setHoveredItem(null)}
                                            className="random-submenu absolute left-full top-0 ml-1 w-64 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg shadow-lg p-4 z-[101]"
                                        >
                                            <div className="mb-3">
                                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                                                    Number of Nodes: {randomNodeCount}
                                                </label>
                                                <input
                                                    type="range"
                                                    min="2"
                                                    max="20"
                                                    value={randomNodeCount}
                                                    onChange={(e) => setRandomNodeCount(Number(e.target.value))}
                                                    className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-st-red-600"
                                                />
                                                <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 mt-1">
                                                    <span>2</span>
                                                    <span>20</span>
                                                </div>
                                            </div>
                                            <button
                                                onClick={handleRandomSelect}
                                                className="w-full px-4 py-2 text-sm font-medium text-white bg-st-red-700 hover:bg-st-red-800 rounded-lg transition-colors"
                                            >
                                                Generate
                                            </button>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};
