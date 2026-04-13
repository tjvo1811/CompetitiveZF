import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import * as d3 from 'd3';
import type { Graph, AnalysisMode, GameState, NodeColor, CompetitiveResultDetail } from '../types';
import { MaximizeIcon, MinimizeIcon, PlusIcon, MinusIcon, PlayIcon, XIcon, CameraIcon, ChevronLeftIcon, ChevronRightIcon } from './IconComponents';
import { exportCurrentGraph } from '../utils/exportGraph';
import { useGraphSimulation, SimulationNode } from '../hooks/useGraphSimulation';
import { useGraphInteractionWithTooltip } from '../hooks/useGraphInteraction';
import FloatingToolbar from './FloatingToolbar';
import ContextMenu, { getNodeContextActions, getEdgeContextActions, ContextMenuAction } from './ContextMenu';
import { getAllPossibleMoves } from '../services/graphService';

type ActiveCompetitiveColor = Exclude<NodeColor, 'purple'>;

interface GraphDisplayProps {
    graph: Graph;
    coloredNodes: Set<string>;
    highlightedNodes: Set<string>;
    isAnimating: boolean;
    inputMode: 'manual' | 'image' | 'visual';
    visualEditorTool: 'select' | 'addNode' | 'addEdge' | 'remove';
    setVisualEditorTool: (tool: 'select' | 'addNode' | 'addEdge' | 'remove') => void;
    onGraphUpdate: (graph: Graph) => void;
    analysisMode: AnalysisMode;
    competitiveStarterMode: 'automatic' | 'manual';
    gameState: GameState | null;
    initialBlue: Set<string>;
    initialRed: Set<string>;
    playModeState: { isActive: boolean; currentStep: number; userPath: GameState[] } | null;
    setPlayModeState: React.Dispatch<React.SetStateAction<{ isActive: boolean; currentStep: number; userPath: GameState[] } | null>>;
    selectedCompetitivePair: CompetitiveResultDetail | null | undefined;
    selectedPathIndex: number;
    manualSelectionTarget: NodeColor;
    onManualSetNodeToggle: (nodeId: string) => void;
    transparentBg: boolean;
    onTransparentBgChange: (value: boolean) => void;
    svgRefCallback?: (ref: SVGSVGElement | null) => void;
    onExportPlayModeSteps: (history: GameState[]) => Promise<void>;
}

const GraphDisplay: React.FC<GraphDisplayProps> = ({
    graph,
    coloredNodes,
    highlightedNodes,
    isAnimating,
    inputMode,
    visualEditorTool,
    setVisualEditorTool,
    onGraphUpdate,
    analysisMode,
    competitiveStarterMode,
    gameState,
    initialBlue,
    initialRed,
    playModeState,
    setPlayModeState,
    selectedCompetitivePair,
    selectedPathIndex,
    manualSelectionTarget,
    onManualSetNodeToggle,
    transparentBg,
    onTransparentBgChange,
    svgRefCallback,
    onExportPlayModeSteps
}) => {
    const svgRef = useRef<SVGSVGElement>(null);
    const tooltipRef = useRef<HTMLDivElement>(null);
    const [isExpanded, setIsExpanded] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
    const [isExportingPlaySteps, setIsExportingPlaySteps] = useState(false);

    useEffect(() => {
        svgRefCallback?.(svgRef.current);
        return () => svgRefCallback?.(null);
    }, [svgRefCallback]);
    
    // Context menu state
    const [contextMenu, setContextMenu] = useState<{
        isOpen: boolean;
        position: { x: number; y: number };
        actions: ContextMenuAction[];
    }>({ isOpen: false, position: { x: 0, y: 0 }, actions: [] });
    const isLegacyManualCompetitiveMode = analysisMode === 'manualDisjoint' || analysisMode === 'manualBalanced';
    const isManualCompetitiveMode =
        isLegacyManualCompetitiveMode ||
        ((analysisMode === 'competitive' || analysisMode === 'simultaneousCompetitive' || analysisMode === 'competitiveBalanced') && competitiveStarterMode === 'manual');
    const isCompetitiveLikeMode =
        analysisMode === 'competitive' ||
        analysisMode === 'simultaneousCompetitive' ||
        analysisMode === 'competitiveBalanced' ||
        isManualCompetitiveMode;
    const supportsPlayMode = analysisMode !== 'simultaneousCompetitive';

    // Build neighbors cache for play mode
    const neighborsCache = useMemo(() => {
        const cache = new Map<string, Set<string>>();
        graph.nodes.forEach(node => {
            const neighbors = new Set<string>();
            graph.edges.forEach(edge => {
                if (edge.source === node.id) neighbors.add(edge.target);
                else if (edge.target === node.id) neighbors.add(edge.source);
            });
            cache.set(node.id, neighbors);
        });
        return cache;
    }, [graph]);

    // Check if game is over
    const isGameOver = useMemo(() => {
        if (!playModeState?.isActive || !gameState || !isCompetitiveLikeMode) {
            return false;
        }

        // Check if all nodes are colored
        const allColored = graph.nodes.every(node => gameState.has(node.id));
        
        // Check for stalemate (consecutive passes)
        // If current step is >= 2, check if last two states are identical
        if (playModeState.userPath.length >= 3) {
            const lastState = playModeState.userPath[playModeState.userPath.length - 1];
            const prevState = playModeState.userPath[playModeState.userPath.length - 2];
            const prevPrevState = playModeState.userPath[playModeState.userPath.length - 3];
            
            // Stalemate: last two states are identical (both players passed)
            const statesEqual = (s1: GameState, s2: GameState) => {
                if (s1.size !== s2.size) return false;
                for (const [key, value] of s1.entries()) {
                    if (s2.get(key) !== value) return false;
                }
                return true;
            };
            
            if (statesEqual(lastState, prevState) && statesEqual(prevState, prevPrevState)) {
                return true; // Stalemate detected
            }
        }
        
        return allColored;
    }, [playModeState, gameState, graph, isCompetitiveLikeMode]);

    // Calculate current player and possible moves for play mode
    const playModeInfo = useMemo(() => {
        if (!supportsPlayMode || !playModeState?.isActive || !gameState || !isCompetitiveLikeMode || isGameOver) {
            return null;
        }

        // Determine current player: step 0 = Red, step 1 = Blue, step 2 = Red, etc.
        const currentPlayer: ActiveCompetitiveColor = playModeState.currentStep % 2 === 0 ? 'red' : 'blue';
        
        // Get all possible moves for current player
        const moves = getAllPossibleMoves(currentPlayer, gameState, graph, neighborsCache);
        
        // Filter out pass moves
        const actualMoves = moves.filter(m => !m.move.includes('passes'));
        
        // Extract target nodes from moves (nodes that would be colored)
        const possibleTargets = new Set<string>();
        actualMoves.forEach(move => {
            // Find which node changed color (compare current state with next state)
            for (const [nodeId, color] of move.nextState.entries()) {
                const currentColor = gameState.get(nodeId);
                // Node is being colored by current player (either uncolored -> colored, or opponent -> current player)
                if (color === currentPlayer && currentColor !== color) {
                    possibleTargets.add(nodeId);
                }
            }
        });

        return {
            currentPlayer,
            moves: actualMoves,
            possibleTargets,
            hasNoMoves: actualMoves.length === 0
        };
    }, [playModeState, gameState, graph, neighborsCache, isCompetitiveLikeMode, isGameOver]);

    // Handle starting play mode
    const handleStartPlayMode = useCallback(() => {
        if (!selectedCompetitivePair) return;
        
        // Initialize user path with initial game state from the competitive pair
        const initialState: GameState = new Map();
        selectedCompetitivePair.setBlue.forEach(id => initialState.set(id, 'blue'));
        selectedCompetitivePair.setRed.forEach(id => initialState.set(id, 'red'));
        
        const initialPath: GameState[] = [new Map(initialState)];
        setPlayModeState({
            isActive: true,
            currentStep: 0,
            userPath: initialPath
        });
    }, [selectedCompetitivePair, setPlayModeState]);

    // Handle stopping play mode
    const handleStopPlayMode = useCallback(() => {
        setPlayModeState(null);
    }, [setPlayModeState]);

    // Handle making a move in play mode
    const handleMakeMove = useCallback((targetNodeId: string) => {
        if (!playModeState || !playModeInfo || !playModeInfo.moves.length || !gameState || isGameOver) return;

        // Find the move that colors this target node
        const selectedMove = playModeInfo.moves.find(move => {
            const currentColor = gameState.get(targetNodeId);
            const nextColor = move.nextState.get(targetNodeId);
            // Check if this move colors the target node with the current player's color
            return nextColor === playModeInfo.currentPlayer && currentColor !== nextColor;
        });

        if (!selectedMove) return;

        // Update user path with new state
        const newPath = [...playModeState.userPath, new Map(selectedMove.nextState)];
        setPlayModeState({
            ...playModeState,
            currentStep: playModeState.currentStep + 1,
            userPath: newPath
        });
    }, [playModeState, playModeInfo, gameState, setPlayModeState, isGameOver]);

    // Handle skip turn
    const handleSkipTurn = useCallback(() => {
        if (!playModeState || !gameState || isGameOver) return;

        // Skip turn means no state change, just advance step
        const newPath = [...playModeState.userPath, new Map(gameState)];
        setPlayModeState({
            ...playModeState,
            currentStep: playModeState.currentStep + 1,
            userPath: newPath
        });
    }, [playModeState, gameState, setPlayModeState, isGameOver]);

    // 1. Initialize Simulation
    const { selectionsRef, lastClickPosition } = useGraphSimulation(svgRef, graph);

    // 2. Initialize Interaction
    const { edgeStartNode } = useGraphInteractionWithTooltip(
        selectionsRef,
        tooltipRef,
        graph,
        inputMode,
        visualEditorTool,
        onGraphUpdate,
        lastClickPosition
    );

    // 3. Handle Color and Style Updates
    useEffect(() => {
        const circles = selectionsRef.current.nodeElements?.select("circle");
        if (!circles) return;

        const fillFunction = (d: SimulationNode) => {
            // Play mode highlighting: yellow for possible moves (only if game not over)
            if (playModeState?.isActive && playModeInfo?.possibleTargets.has(d.id) && !isGameOver) {
                return '#fbbf24'; // yellow-400 for possible moves
            }

            if (isCompetitiveLikeMode && gameState) {
                const color = gameState.get(d.id);
                if (color === 'blue') return '#2563eb'; // blue-600
                if (color === 'red') return '#dc2626'; // red-600
                if (color === 'purple') return '#9333ea'; // purple-600
                return '#e5e7eb'; // uncolored: gray-200
            }

            if (isManualCompetitiveMode) {
                if (initialBlue.has(d.id)) return '#2563eb';
                if (initialRed.has(d.id)) return '#dc2626';
                return '#e5e7eb';
            }

            // Standard mode coloring
            const isInitialBuildState = !isAnimating && highlightedNodes.size === 0 && coloredNodes.size === 0;
            if (edgeStartNode?.id === d.id) return "#ef4444"; // red-500 for selection
            if (isAnimating) {
                if (coloredNodes.has(d.id)) return "#334155";
                return inputMode === 'visual' ? '#ffffff' : '#fca5a5';
            } else {
                if (highlightedNodes.has(d.id)) return "#dc2626"; // red-600
                if (coloredNodes.has(d.id)) return "#334155";
                if (inputMode === 'visual' || isInitialBuildState) return '#ffffff'; // white while building graph
                return '#fca5a5';
            }
        };

        const pulseFunction = (d: SimulationNode) => {
            // Blinking yellow for play mode possible moves (only if game not over)
            if (playModeState?.isActive && playModeInfo?.possibleTargets.has(d.id) && !isGameOver) {
                return true;
            }
            if (isCompetitiveLikeMode) {
                return initialBlue.has(d.id) || initialRed.has(d.id);
            }
            return !isAnimating && highlightedNodes.has(d.id);
        };

        circles.classed("animate-pulse-strong", pulseFunction);
        circles.transition().duration(200).attr("fill", fillFunction);
    }, [coloredNodes, highlightedNodes, isAnimating, edgeStartNode, graph, analysisMode, gameState, initialBlue, initialRed, selectionsRef, playModeState, playModeInfo, isGameOver, isCompetitiveLikeMode, inputMode]);

    const handleZoomIn = () => {
        const { svg, zoomHandler } = selectionsRef.current;
        if (svg && zoomHandler) {
            svg.transition().duration(250).call(zoomHandler.scaleBy, 1.2);
        }
    };

    const handleZoomOut = () => {
        const { svg, zoomHandler } = selectionsRef.current;
        if (svg && zoomHandler) {
            svg.transition().duration(250).call(zoomHandler.scaleBy, 1 / 1.2);
        }
    };

    const handleClearGraph = () => {
        if (window.confirm("Are you sure you want to remove the whole graph? This action cannot be undone.")) {
            onGraphUpdate({ nodes: [], edges: [] });
        }
    };

    const handleDownloadGraph = useCallback(async () => {
        if (!svgRef.current || isExporting) return;
        setIsExporting(true);
        try {
            await exportCurrentGraph(svgRef.current, {
                transparent: transparentBg,
                filename: 'graph.png',
            });
        } catch (e) {
            console.error('Export failed:', e);
        } finally {
            setIsExporting(false);
        }
    }, [transparentBg, isExporting]);

    const handleExportPlaySteps = useCallback(async () => {
        if (!playModeState?.isActive || !isGameOver || playModeState.userPath.length === 0 || isExportingPlaySteps) {
            return;
        }
        setIsExportingPlaySteps(true);
        try {
            await onExportPlayModeSteps(playModeState.userPath);
        } finally {
            setIsExportingPlaySteps(false);
        }
    }, [playModeState, isGameOver, isExportingPlaySteps, onExportPlayModeSteps]);

    const closeContextMenu = useCallback(() => {
        setContextMenu(prev => ({ ...prev, isOpen: false }));
    }, []);

    const handleDeleteNode = useCallback((nodeId: string) => {
        const newNodes = graph.nodes.filter(n => n.id !== nodeId);
        const newEdges = graph.edges.filter(e => e.source !== nodeId && e.target !== nodeId);
        onGraphUpdate({ nodes: newNodes, edges: newEdges });
    }, [graph, onGraphUpdate]);

    const handleStartEdgeFromNode = useCallback((nodeId: string) => {
        // Switch to addEdge tool and set the starting node
        setVisualEditorTool('addEdge');
        // The edgeStartNode will be set by clicking the node again
    }, [setVisualEditorTool]);

    const handleSelectNode = useCallback((nodeId: string) => {
        setVisualEditorTool('select');
    }, [setVisualEditorTool]);

    const handleDeleteEdge = useCallback((edgeKey: string) => {
        const [sourceId, targetId] = edgeKey.split('->');
        const newEdges = graph.edges.filter(e =>
            !(e.source === sourceId && e.target === targetId) &&
            !(e.source === targetId && e.target === sourceId)
        );
        onGraphUpdate({ ...graph, edges: newEdges });
    }, [graph, onGraphUpdate]);

    // Setup click handlers for play mode
    useEffect(() => {
        const { nodeElements } = selectionsRef.current;
        if (!nodeElements) return;

        if (playModeState?.isActive && playModeInfo && !isGameOver) {
            // In play mode, handle clicks on possible move targets
            nodeElements.on('click', (event: MouseEvent, d: SimulationNode) => {
                event.stopPropagation();
                if (playModeInfo.possibleTargets.has(d.id)) {
                    handleMakeMove(d.id);
                }
            });

            // Change cursor for possible moves
            nodeElements.style('cursor', (d: SimulationNode) => 
                playModeInfo.possibleTargets.has(d.id) ? 'pointer' : 'default'
            );

            return () => {
                nodeElements.on('click', null);
                nodeElements.style('cursor', null);
            };
        } else if (isManualCompetitiveMode) {
            nodeElements.on('click', (event: MouseEvent, d: SimulationNode) => {
                event.stopPropagation();
                onManualSetNodeToggle(d.id);
            });
            nodeElements.style('cursor', 'pointer');
            return () => {
                nodeElements.on('click', null);
                nodeElements.style('cursor', null);
            };
        } else if (playModeState?.isActive) {
            // Disable clicks when game is over
            nodeElements.on('click', null);
            nodeElements.style('cursor', 'default');
        }
    }, [playModeState, playModeInfo, handleMakeMove, selectionsRef, isGameOver, isManualCompetitiveMode, onManualSetNodeToggle, manualSelectionTarget]);

    // Setup right-click context menu on nodes
    useEffect(() => {
        const { nodeElements, linkGroup } = selectionsRef.current;
        if (!nodeElements || !linkGroup) return;

        // Disable context menu in play mode
        if (playModeState?.isActive) {
            nodeElements.on('contextmenu', null);
            linkGroup.selectAll('line').on('contextmenu', null);
            return;
        }

        // Only enable context menu in visual mode
        if (inputMode !== 'visual') {
            nodeElements.on('contextmenu', null);
            linkGroup.selectAll('line').on('contextmenu', null);
            return;
        }

        // Node context menu
        nodeElements.on('contextmenu', (event: MouseEvent, d: SimulationNode) => {
            event.preventDefault();
            event.stopPropagation();
            
            const actions = getNodeContextActions(
                d.id,
                handleDeleteNode,
                handleStartEdgeFromNode,
                handleSelectNode
            );
            
            setContextMenu({
                isOpen: true,
                position: { x: event.clientX, y: event.clientY },
                actions,
            });
        });

        // Edge context menu
        linkGroup.selectAll('line').on('contextmenu', (event: MouseEvent, d: any) => {
            event.preventDefault();
            event.stopPropagation();
            
            const sourceId = typeof d.source === 'string' ? d.source : d.source.id;
            const targetId = typeof d.target === 'string' ? d.target : d.target.id;
            const edgeKey = `${sourceId}->${targetId}`;
            
            const actions = getEdgeContextActions(edgeKey, handleDeleteEdge);
            
            setContextMenu({
                isOpen: true,
                position: { x: event.clientX, y: event.clientY },
                actions,
            });
        });

        return () => {
            nodeElements.on('contextmenu', null);
            linkGroup.selectAll('line').on('contextmenu', null);
        };
    }, [inputMode, selectionsRef, handleDeleteNode, handleStartEdgeFromNode, handleSelectNode, handleDeleteEdge, playModeState]);

    return (
        <div className={isExpanded ? "fixed inset-0 bg-slate-50 dark:bg-slate-900 z-50" : "w-full h-full absolute inset-0 bg-slate-50 dark:bg-slate-900 overflow-hidden"}>
            <svg ref={svgRef} className="graph-canvas"></svg>
            <div
                ref={tooltipRef}
                className="absolute opacity-0 pointer-events-none bg-slate-900 text-white text-xs rounded-md px-2 py-1 shadow-lg transition-opacity duration-200 z-20"
            ></div>
            <div className="absolute top-2 right-2 flex flex-col space-y-2">
                {/* Play Mode Button - only show in competitive mode when disjoint set is selected */}
                {supportsPlayMode && isCompetitiveLikeMode && selectedCompetitivePair && !playModeState?.isActive && (
                    <button
                        onClick={handleStartPlayMode}
                        className="p-2 bg-yellow-500/90 dark:bg-yellow-600/90 backdrop-blur-sm rounded-md shadow-md hover:bg-yellow-500 dark:hover:bg-yellow-600 transition text-white"
                        aria-label="Start Play Mode"
                        title="Start Play Mode - Test choices interactively"
                    >
                        <PlayIcon className="h-5 w-5" />
                    </button>
                )}
                
                {/* Stop Play Mode Button */}
                {playModeState?.isActive && (
                    <button
                        onClick={handleStopPlayMode}
                        className="p-2 bg-red-500/90 dark:bg-red-600/90 backdrop-blur-sm rounded-md shadow-md hover:bg-red-500 dark:hover:bg-red-600 transition text-white"
                        aria-label="Stop Play Mode"
                        title="Stop Play Mode"
                    >
                        <XIcon className="h-5 w-5" />
                    </button>
                )}

                <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="p-2 bg-white/80 dark:bg-slate-700/80 backdrop-blur-sm rounded-md shadow-md hover:bg-white dark:hover:bg-slate-600 transition"
                    aria-label={isExpanded ? 'Collapse View' : 'Expand View'}
                >
                    {isExpanded ? <MinimizeIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" /> : <MaximizeIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />}
                </button>
            </div>
            
            {/* Play Mode Info Panel */}
            {playModeState?.isActive && (
                <div className="absolute top-2 left-2 bg-white/90 dark:bg-slate-800/90 backdrop-blur-sm rounded-md shadow-lg p-3 max-w-xs">
                    {isGameOver ? (
                        <div className="space-y-2">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                    Play Mode
                                </span>
                                <span className="text-xs px-2 py-1 rounded bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 font-semibold">
                                    Game Over
                                </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                                {graph.nodes.every(node => gameState?.has(node.id)) 
                                    ? 'All nodes have been colored!' 
                                    : 'Stalemate - no more moves possible'}
                            </p>
                            <button
                                onClick={handleExportPlaySteps}
                                disabled={isExportingPlaySteps || playModeState.userPath.length === 0}
                                className="w-full px-3 py-1.5 text-xs bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-200 rounded hover:bg-yellow-200 dark:hover:bg-yellow-900/50 transition disabled:opacity-50"
                                title="Export your exact play-mode path as ZIP"
                            >
                                {isExportingPlaySteps ? 'Exporting...' : 'Export Your Play Steps as ZIP'}
                            </button>
                        </div>
                    ) : playModeInfo ? (
                        <>
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                    Play Mode
                                </span>
                                <span className={`text-xs px-2 py-1 rounded ${
                                    playModeInfo.currentPlayer === 'red' 
                                        ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300' 
                                        : 'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                                }`}>
                                    {playModeInfo.currentPlayer === 'red' ? 'Red' : 'Blue'} Turn
                                </span>
                            </div>
                            {playModeInfo.hasNoMoves ? (
                                <div className="space-y-2">
                                    <p className="text-xs text-slate-600 dark:text-slate-400">
                                        No possible moves available
                                    </p>
                                    <button
                                        onClick={handleSkipTurn}
                                        className="w-full px-3 py-1.5 text-xs bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded hover:bg-slate-300 dark:hover:bg-slate-600 transition"
                                    >
                                        Skip Turn
                                    </button>
                                </div>
                            ) : (
                                <p className="text-xs text-slate-600 dark:text-slate-400">
                                    Click on highlighted yellow nodes to make a move
                                </p>
                            )}
                        </>
                    ) : null}
                </div>
            )}
            <div className="absolute bottom-4 right-4 flex items-end gap-2">
                <div className="flex items-center gap-2">
                    <div
                        className={`flex items-center gap-2 overflow-hidden transition-all duration-200 ${
                            isExportMenuOpen ? 'max-w-xs opacity-100' : 'max-w-0 opacity-0 pointer-events-none'
                        }`}
                        aria-hidden={!isExportMenuOpen}
                    >
                        <label
                            className="flex items-center gap-1.5 px-2 py-1.5 bg-white/80 dark:bg-slate-700/80 backdrop-blur-sm rounded-md shadow-md cursor-pointer select-none"
                            title="Transparent background for exports"
                        >
                            <input
                                type="checkbox"
                                checked={transparentBg}
                                onChange={(e) => onTransparentBgChange(e.target.checked)}
                                disabled={!isExportMenuOpen}
                                className="h-3.5 w-3.5 rounded border-slate-300 text-red-600 focus:ring-red-500"
                            />
                            <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                Transparent
                            </span>
                        </label>
                        <button
                            onClick={handleDownloadGraph}
                            disabled={!isExportMenuOpen || isExporting || graph.nodes.length === 0}
                            className="p-2 bg-white/80 dark:bg-slate-700/80 backdrop-blur-sm rounded-md shadow-md hover:bg-white dark:hover:bg-slate-600 transition disabled:opacity-40"
                            aria-label="Download Graph as PNG"
                            title="Download graph as PNG"
                        >
                            <CameraIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />
                        </button>
                    </div>
                    <button
                        onClick={() => setIsExportMenuOpen(prev => !prev)}
                        className="p-2 bg-white/80 dark:bg-slate-700/80 backdrop-blur-sm rounded-md shadow-md hover:bg-white dark:hover:bg-slate-600 transition"
                        aria-label={isExportMenuOpen ? 'Hide photo export options' : 'Show photo export options'}
                        title={isExportMenuOpen ? 'Hide photo export options' : 'Show photo export options'}
                        aria-expanded={isExportMenuOpen}
                    >
                        {isExportMenuOpen ? (
                            <ChevronRightIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />
                        ) : (
                            <ChevronLeftIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />
                        )}
                    </button>
                </div>
                <div className="flex flex-col space-y-2">
                    <button
                        onClick={handleZoomIn}
                        className="p-2 bg-white/80 dark:bg-slate-700/80 backdrop-blur-sm rounded-md shadow-md hover:bg-white dark:hover:bg-slate-600 transition"
                        aria-label="Zoom In"
                    >
                        <PlusIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />
                    </button>
                    <button
                        onClick={handleZoomOut}
                        className="p-2 bg-white/80 dark:bg-slate-700/80 backdrop-blur-sm rounded-md shadow-md hover:bg-white dark:hover:bg-slate-600 transition"
                        aria-label="Zoom Out"
                    >
                        <MinusIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />
                    </button>
                </div>
            </div>

            {/* Floating Toolbar for Visual Editor */}
            <FloatingToolbar
                isVisible={inputMode === 'visual'}
                activeTool={visualEditorTool}
                onToolChange={setVisualEditorTool}
                onClearGraph={handleClearGraph}
            />

            {/* Context Menu */}
            <ContextMenu
                isOpen={contextMenu.isOpen}
                position={contextMenu.position}
                onClose={closeContextMenu}
                actions={contextMenu.actions}
            />
        </div>
    );
};

export default GraphDisplay;