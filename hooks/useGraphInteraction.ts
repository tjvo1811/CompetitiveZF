import React, { useEffect, useState } from 'react';
import * as d3 from 'd3';
import type { Graph } from '../types';
import type { GraphSelections, SimulationNode, ResolvedSimulationLink } from './useGraphSimulation';

export function useGraphInteraction(
    selectionsRef: React.MutableRefObject<GraphSelections>,
    graph: Graph,
    inputMode: 'manual' | 'image' | 'visual',
    visualEditorTool: 'select' | 'addNode' | 'addEdge' | 'remove',
    onGraphUpdate: (graph: Graph) => void,
    lastClickPosition: React.MutableRefObject<{ x: number; y: number } | null>
) {
    const [edgeStartNode, setEdgeStartNode] = useState<SimulationNode | null>(null);
    const tooltipRef = useState(() => {
        // Create tooltip element if it doesn't exist (it should be passed or created here)
        // For now, we assume the parent component handles the tooltip rendering, 
        // but we need a ref to it. 
        // Actually, the original code used a ref to a div in the parent.
        // Let's keep the tooltip logic simple for now or pass a ref.
        // To avoid breaking changes, let's assume the tooltip is managed by the parent 
        // and we just need to update its style.
        // But wait, the original code had `tooltipRef` in the component.
        return null;
    })[0];

    // We need to accept tooltipRef from the parent to manipulate it.
    // Let's update the signature in a moment. For now, I'll assume we can select it via ID or class 
    // if we wanted to decouple, but passing the ref is better.
    // Let's add tooltipRef to arguments.
}

// Re-defining with correct signature including tooltipRef
export function useGraphInteractionWithTooltip(
    selectionsRef: React.MutableRefObject<GraphSelections>,
    tooltipRef: React.RefObject<HTMLDivElement>,
    graph: Graph,
    inputMode: 'manual' | 'image' | 'visual',
    visualEditorTool: 'select' | 'addNode' | 'addEdge' | 'remove',
    onGraphUpdate: (graph: Graph) => void,
    lastClickPosition: React.MutableRefObject<{ x: number; y: number } | null>
) {
    const [edgeStartNode, setEdgeStartNode] = useState<SimulationNode | null>(null);

    // --- Effect: Reset state on graph changes ---
    useEffect(() => {
        if (edgeStartNode && !graph.nodes.some(n => n.id === edgeStartNode.id)) {
            setEdgeStartNode(null);
        }
    }, [graph, edgeStartNode]);

    // --- Effect: Interactivity and Event Listeners ---
    useEffect(() => {
        const { svg, nodeElements, zoomHandler, dragHandler, linkGroup } = selectionsRef.current;
        const tooltip = tooltipRef.current ? d3.select(tooltipRef.current) : null;
        const linkElements = linkGroup?.selectAll<SVGLineElement, ResolvedSimulationLink>("line");

        const cleanup = () => {
            svg?.on("click", null).style('cursor', 'auto').on('wheel.zoom', null);
            nodeElements?.on("click", null).on('.drag', null).style('cursor', 'auto');
            linkElements?.on("click", null).style('cursor', 'auto');
            tooltip?.style("opacity", 0);
            nodeElements?.on("mouseover", null).on("mousemove", null).on("mouseout", null);
        };

        cleanup();
        if (!svg || !nodeElements || !zoomHandler || !dragHandler || !linkElements) return;

        if (inputMode === 'visual') {
            switch (visualEditorTool) {
                case 'addNode':
                    svg.style('cursor', 'crosshair').on('click', (event) => {
                        if (!zoomHandler) return;
                        const transform = d3.zoomTransform(svg.node()!);
                        const [wx, wy] = transform.invert(d3.pointer(event));
                        lastClickPosition.current = { x: wx, y: wy };

                        const existingIds = new Set(graph.nodes.map(n => n.id));
                        let newId = `${graph.nodes.length + 1}`;
                        let counter = 2;
                        while (existingIds.has(newId)) {
                            newId = `${graph.nodes.length + counter}`;
                            counter++;
                        }
                        onGraphUpdate({ ...graph, nodes: [...graph.nodes, { id: newId }] });
                    });
                    break;
                case 'addEdge':
                    nodeElements.style('cursor', 'crosshair').on('click', (event, d) => {
                        if (!edgeStartNode) {
                            setEdgeStartNode(d);
                        } else {
                            const edgeExists = graph.edges.some(e =>
                                (e.source === edgeStartNode.id && e.target === d.id) ||
                                (e.source === d.id && e.target === edgeStartNode.id)
                            );
                            if (edgeStartNode.id !== d.id && !edgeExists) {
                                onGraphUpdate({ ...graph, edges: [...graph.edges, { source: edgeStartNode.id, target: d.id }] });
                            }
                            setEdgeStartNode(null);
                        }
                    });
                    svg.on('click', event => {
                        if (event.target === svg.node()) setEdgeStartNode(null);
                    });
                    break;
                case 'remove':
                    nodeElements.style('cursor', 'crosshair').on('click', (event, d) => {
                        const newNodes = graph.nodes.filter(n => n.id !== d.id);
                        const newEdges = graph.edges.filter(e => e.source !== d.id && e.target !== d.id);
                        onGraphUpdate({ nodes: newNodes, edges: newEdges });
                    });
                    linkElements.style('cursor', 'crosshair').on('click', (event, d) => {
                        const sourceId = typeof d.source === 'string' ? d.source : (d.source as SimulationNode).id;
                        const targetId = typeof d.target === 'string' ? d.target : (d.target as SimulationNode).id;
                        const newEdges = graph.edges.filter(e =>
                            !(e.source === sourceId && e.target === targetId) &&
                            !(e.source === targetId && e.target === sourceId)
                        );
                        onGraphUpdate({ ...graph, edges: newEdges });
                    });
                    break;
                case 'select':
                default:
                    svg.style('cursor', 'grab').call(zoomHandler);
                    nodeElements.style('cursor', 'pointer').call(dragHandler);
                    break;
            }
        } else {
            svg.call(zoomHandler);
            nodeElements.call(dragHandler);
        }

        if (tooltip) {
            nodeElements.on("mouseover", (event, d) => {
                tooltip.style("opacity", 1).html(`ID: <strong>${d.id}</strong>`)
                    .style("left", `${event.pageX + 15}px`).style("top", `${event.pageY - 15}px`);
            }).on("mousemove", (event) => {
                tooltip.style("left", `${event.pageX + 15}px`).style("top", `${event.pageY - 15}px`);
            }).on("mouseout", () => {
                tooltip.style("opacity", 0);
            });
        }

        return cleanup;
    }, [inputMode, visualEditorTool, graph, onGraphUpdate, edgeStartNode, selectionsRef, tooltipRef, lastClickPosition]);

    return { edgeStartNode };
}
