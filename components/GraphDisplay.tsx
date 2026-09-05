import React, { useEffect, useRef, useState, useCallback } from 'react';
import type { Graph, AnalysisMode, GameState } from '../types';
import { MaximizeIcon, MinimizeIcon, PlusIcon, MinusIcon, CameraIcon, ChevronLeftIcon, ChevronRightIcon } from './IconComponents';
import { exportCurrentGraph } from '../utils/exportGraph';
import { getNodeLabelColor } from '../utils/nodeColors';
import { useGraphSimulation, SimulationNode } from '../hooks/useGraphSimulation';
import { useGraphInteraction } from '../hooks/useGraphInteraction';
import FloatingToolbar from './FloatingToolbar';
import ContextMenu, { getNodeContextActions, getEdgeContextActions, ContextMenuAction } from './ContextMenu';

interface GraphDisplayProps {
    graph: Graph;
    coloredNodes: Set<string>;
    highlightedNodes: Set<string>;
    isAnimating: boolean;
    inputMode: 'manual' | 'visual';
    visualEditorTool: 'select' | 'addNode' | 'addEdge' | 'remove';
    setVisualEditorTool: (tool: 'select' | 'addNode' | 'addEdge' | 'remove') => void;
    onGraphUpdate: (graph: Graph) => void;
    analysisMode: AnalysisMode;
    competitiveStarterMode: 'automatic' | 'manual';
    gameState: GameState | null;
    initialBlue: Set<string>;
    initialRed: Set<string>;
    onManualSetNodeToggle: (nodeId: string) => void;
    transparentBg: boolean;
    onTransparentBgChange: (value: boolean) => void;
    svgRefCallback?: (ref: SVGSVGElement | null) => void;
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
    onManualSetNodeToggle,
    transparentBg,
    onTransparentBgChange,
    svgRefCallback
}) => {
    const svgRef = useRef<SVGSVGElement>(null);
    const tooltipRef = useRef<HTMLDivElement>(null);
    const [isExpanded, setIsExpanded] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);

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
    const isManualCompetitiveMode = analysisMode === 'competitive' && competitiveStarterMode === 'manual';
    const isCompetitiveLikeMode = analysisMode === 'competitive';

    // 1. Initialize Simulation
    const { selectionsRef, lastClickPosition } = useGraphSimulation(svgRef, graph);

    // 2. Initialize Interaction
    const { edgeStartNode } = useGraphInteraction(
        selectionsRef,
        tooltipRef,
        graph,
        inputMode,
        visualEditorTool,
        onGraphUpdate,
        lastClickPosition,
        isManualCompetitiveMode
    );

    // 3. Handle Color and Style Updates
    useEffect(() => {
        const circles = selectionsRef.current.nodeElements?.select("circle");
        if (!circles) return;

        const fillFunction = (d: SimulationNode) => {
            if (isCompetitiveLikeMode && gameState) {
                const color = gameState.get(d.id);
                if (color === 'blue') return '#2f5da8';
                if (color === 'red') return '#c4473d';
                if (color === 'purple') return '#7651a8';
                return '#e7e0d2';
            }

            if (isManualCompetitiveMode) {
                if (initialBlue.has(d.id)) return '#2f5da8';
                if (initialRed.has(d.id)) return '#c4473d';
                return '#e7e0d2';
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
            if (isCompetitiveLikeMode) {
                return initialBlue.has(d.id) || initialRed.has(d.id);
            }
            return !isAnimating && highlightedNodes.has(d.id);
        };

        circles.classed("animate-pulse-strong", pulseFunction);
        circles.transition().duration(200).attr("fill", fillFunction);

        // Keep IDs legible as analysis and editor states change the node colors.
        selectionsRef.current.nodeElements?.select("text")
            .attr("fill", (d: SimulationNode) => getNodeLabelColor(fillFunction(d)));
    }, [coloredNodes, highlightedNodes, isAnimating, edgeStartNode, graph, analysisMode, gameState, initialBlue, initialRed, selectionsRef, isCompetitiveLikeMode, inputMode]);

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

    const closeContextMenu = useCallback(() => {
        setContextMenu(prev => ({ ...prev, isOpen: false }));
    }, []);

    const handleDeleteNode = useCallback((nodeId: string) => {
        const newNodes = graph.nodes.filter(n => n.id !== nodeId);
        const newEdges = graph.edges.filter(e => e.source !== nodeId && e.target !== nodeId);
        onGraphUpdate({ nodes: newNodes, edges: newEdges });
    }, [graph, onGraphUpdate]);

    const handleStartEdgeFromNode = useCallback(() => {
        // Switch to addEdge tool and set the starting node
        setVisualEditorTool('addEdge');
        // The edgeStartNode will be set by clicking the node again
    }, [setVisualEditorTool]);

    const handleSelectNode = useCallback(() => {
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

    // Setup click handlers for manual competitive starter selection.
    useEffect(() => {
        const { nodeElements } = selectionsRef.current;
        if (!nodeElements) return;

        if (isManualCompetitiveMode) {
            nodeElements.on('click', (event: MouseEvent, d: SimulationNode) => {
                event.stopPropagation();
                onManualSetNodeToggle(d.id);
            });
            nodeElements.style('cursor', 'pointer');
            return () => {
                nodeElements.on('click', null);
                nodeElements.style('cursor', null);
            };
        }
    }, [selectionsRef, isManualCompetitiveMode, onManualSetNodeToggle, graph, inputMode, visualEditorTool, edgeStartNode, onGraphUpdate]);

    // Setup right-click context menu on nodes
    useEffect(() => {
        const { nodeElements, linkGroup } = selectionsRef.current;
        if (!nodeElements || !linkGroup) return;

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
    }, [inputMode, selectionsRef, handleDeleteNode, handleStartEdgeFromNode, handleSelectNode, handleDeleteEdge]);

    return (
        <div className={isExpanded ? "graph-display lab-canvas-surface fixed inset-0 z-50 overflow-hidden" : "graph-display lab-canvas-surface w-full h-full absolute inset-0 overflow-hidden"}>
            <svg ref={svgRef} className="graph-canvas"></svg>
            <div
                ref={tooltipRef}
                role="tooltip"
                aria-hidden="true"
                className="lab-mono absolute opacity-0 pointer-events-none whitespace-nowrap max-w-[calc(100%-16px)] overflow-hidden text-ellipsis bg-[#211f1b] text-[#fffaf0] text-[11px] rounded-[2px] px-2 py-1 border border-[#c68d2c] transition-opacity duration-200 z-20"
            ></div>
            <div className="absolute top-2 right-2 flex flex-col space-y-2">
                <button
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="lab-icon-button"
                    aria-label={isExpanded ? 'Collapse View' : 'Expand View'}
                >
                    {isExpanded ? <MinimizeIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" /> : <MaximizeIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />}
                </button>
            </div>
            <div className="absolute bottom-4 right-4 flex items-end gap-2">
                <div className="flex items-center gap-2">
                    <div
                        className={`flex items-center gap-2 overflow-hidden transition-all duration-200 ${
                            isExportMenuOpen ? 'max-w-xs opacity-100' : 'max-w-0 opacity-0 pointer-events-none'
                        }`}
                        aria-hidden={!isExportMenuOpen}
                    >
                        <label
                            className="lab-icon-button gap-1.5 cursor-pointer select-none"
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
                            className="lab-icon-button disabled:opacity-40"
                            aria-label="Download Graph as PNG"
                            title="Download graph as PNG"
                        >
                            <CameraIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />
                        </button>
                    </div>
                    <button
                        onClick={() => setIsExportMenuOpen(prev => !prev)}
                        className="lab-icon-button"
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
                        className="lab-icon-button"
                        aria-label="Zoom In"
                    >
                        <PlusIcon className="h-5 w-5 text-slate-700 dark:text-slate-200" />
                    </button>
                    <button
                        onClick={handleZoomOut}
                        className="lab-icon-button"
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
