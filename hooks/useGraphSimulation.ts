import { useEffect, useRef } from 'react';
import * as d3 from 'd3';
import type { Graph } from '../types';

export interface SimulationNode extends d3.SimulationNodeDatum {
    id: string;
}

export interface SimulationLink extends d3.SimulationLinkDatum<SimulationNode> {
    source: string | SimulationNode;
    target: string | SimulationNode;
}

export interface ResolvedSimulationLink extends d3.SimulationLinkDatum<SimulationNode> {
    source: SimulationNode;
    target: SimulationNode;
}

export interface GraphSelections {
    svg: d3.Selection<SVGSVGElement, unknown, null, undefined> | null;
    container: d3.Selection<SVGGElement, unknown, null, undefined> | null;
    linkGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null;
    nodeGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null;
    nodeElements: d3.Selection<d3.BaseType | SVGGElement, SimulationNode, SVGGElement, unknown> | null;
    linkElements: d3.Selection<d3.BaseType | SVGLineElement, ResolvedSimulationLink, SVGGElement, unknown> | null;
    dragHandler: d3.DragBehavior<SVGGElement, SimulationNode, SimulationNode | d3.SubjectPosition> | null;
    zoomHandler: d3.ZoomBehavior<SVGSVGElement, unknown> | null;
}

export function useGraphSimulation(
    svgRef: React.RefObject<SVGSVGElement>,
    graph: Graph
) {
    const simulationRef = useRef<d3.Simulation<SimulationNode, SimulationLink> | null>(null);
    const selectionsRef = useRef<GraphSelections>({
        svg: null,
        container: null,
        linkGroup: null,
        nodeGroup: null,
        nodeElements: null,
        linkElements: null,
        dragHandler: null,
        zoomHandler: null
    });

    // Used to track the last click position for adding nodes
    const lastClickPosition = useRef<{ x: number; y: number } | null>(null);

    // --- Effect 1: Initialization (runs only once) ---
    useEffect(() => {
        if (!svgRef.current) return;
        const svg = d3.select(svgRef.current);
        const parent = svgRef.current.parentElement;
        if (!parent) return;

        // Clear existing content if any (useful for HMR)
        svg.selectAll("*").remove();

        const container = svg.append("g");
        const linkGroup = container.append("g");
        const nodeGroup = container.append("g");

        const simulation = d3.forceSimulation<SimulationNode, SimulationLink>()
            .force("link", d3.forceLink<SimulationNode, SimulationLink>().id(d => d.id).distance(120))
            .force("charge", d3.forceManyBody().strength(-400))
            .force("center", d3.forceCenter(0, 0))
            .force("collision", d3.forceCollide().radius(40))
            .force("x", d3.forceX().strength(0.05))
            .force("y", d3.forceY().strength(0.05));

        simulationRef.current = simulation;

        simulation.on("tick", () => {
            // Apply positioning force for nodes with original positions (from image upload)
            // This allows nodes to move but pulls them back toward their original layout
            simulation.nodes().forEach((node: any) => {
                if (typeof node.originalX === 'number' && typeof node.originalY === 'number') {
                    const strength = 0.25; // Moderate strength - allows movement but pulls back
                    const alpha = (simulation as any).alpha(); // Get current alpha value
                    const dx = (node.originalX - (node.x || 0)) * strength * alpha;
                    const dy = (node.originalY - (node.y || 0)) * strength * alpha;
                    if (node.vx !== undefined) node.vx = (node.vx || 0) + dx;
                    if (node.vy !== undefined) node.vy = (node.vy || 0) + dy;
                }
            });
            
            linkGroup.selectAll<SVGLineElement, ResolvedSimulationLink>("line")
                .attr("x1", d => d.source.x!)
                .attr("y1", d => d.source.y!)
                .attr("x2", d => d.target.x!)
                .attr("y2", d => d.target.y!);

            nodeGroup.selectAll<SVGGElement, SimulationNode>("g")
                .attr("transform", d => `translate(${d.x},${d.y})`);
        });

        const zoomHandler = d3.zoom<SVGSVGElement, unknown>()
            .scaleExtent([0.1, 4])
            .on("zoom", event => container.attr("transform", event.transform));

        svg.on("dblclick.zoom", null);

        const dragHandler = d3.drag<SVGGElement, SimulationNode>()
            .on("start", (event) => {
                if (!event.active) simulation.alphaTarget(0.3).restart();
                event.subject.fx = event.subject.x;
                event.subject.fy = event.subject.y;
            })
            .on("drag", (event) => {
                event.subject.fx = event.x;
                event.subject.fy = event.y;
            })
            .on("end", (event) => {
                if (!event.active) simulation.alphaTarget(0);
                // Keep the node fixed at the new position
                // event.subject.fx = null;
                // event.subject.fy = null;
            });

        const resizeObserver = new ResizeObserver(entries => {
            for (let entry of entries) {
                const { width, height } = entry.contentRect;
                svg.attr('width', width).attr('height', height).attr('viewBox', [-width / 2, -height / 2, width, height]);
            }
        });
        resizeObserver.observe(parent);

        selectionsRef.current = {
            svg,
            container,
            linkGroup,
            nodeGroup,
            nodeElements: null,
            linkElements: null,
            dragHandler,
            zoomHandler
        };

        return () => {
            simulation.stop();
            resizeObserver.disconnect();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // --- Effect 2: Update graph data & visuals ---
    useEffect(() => {
        const { nodeGroup, linkGroup, svg, zoomHandler } = selectionsRef.current;
        const simulation = simulationRef.current;
        if (!simulation || !nodeGroup || !linkGroup || !svg || !zoomHandler) return;

        // Preserve positions of existing nodes to prevent them from jumping
        const oldNodes = new Map(nodeGroup.selectAll<SVGGElement, SimulationNode>("g").data().map((d) => [d.id, d]));
        
        // Count how many new nodes we're adding for circular spread
        let newNodeIndex = 0;
        const totalNewNodes = graph.nodes.filter(n => !oldNodes.has(n.id) && !lastClickPosition.current).length;
        const spreadRadius = Math.max(100, totalNewNodes * 25); // Radius based on node count
        
        const nodes: SimulationNode[] = graph.nodes.map((node, index) => {
            const oldNode = oldNodes.get(node.id);
            if (oldNode) {
                return Object.assign({}, oldNode, node);
            }
            
            // If node already has positions from image upload, use them as initial positions
            // (but don't fix them - allow some movement with positioning forces)
            if (typeof node.x === 'number' && typeof node.y === 'number') {
                return {
                    ...node,
                    x: node.x,
                    y: node.y,
                    // Don't set fx/fy - allow movement, but positioning forces will pull back
                };
            }
            
            // If it's a new node from the visual editor, position it where the user clicked.
            const position = lastClickPosition.current;
            if (position) {
                lastClickPosition.current = null; // Consume the position
                return {
                    ...node,
                    x: position.x,
                    y: position.y,
                    fx: position.x, // Fix it in place initially
                    fy: position.y,
                };
            }
            // Spread new nodes in a circle for better initial layout
            const angle = (2 * Math.PI * newNodeIndex) / Math.max(totalNewNodes, 1);
            const x = spreadRadius * Math.cos(angle);
            const y = spreadRadius * Math.sin(angle);
            newNodeIndex++;
            return { ...node, x, y };
        });

        const edges: SimulationLink[] = graph.edges.map(e => ({ source: e.source, target: e.target }));

        if (graph.nodes.length === 0) {
            svg.call(zoomHandler.transform, d3.zoomIdentity);
        }

        // Update simulation with new data
        simulation.nodes(nodes);
        (simulation.force("link") as d3.ForceLink<SimulationNode, SimulationLink>).links(edges);

        const linkElements = linkGroup.selectAll<SVGLineElement, ResolvedSimulationLink>("line")
            .data(edges, (d) => `${typeof d.source === 'string' ? d.source : (d.source as SimulationNode).id}-${typeof d.target === 'string' ? d.target : (d.target as SimulationNode).id}`)
            .join("line")
            .attr("class", "graph-edge")
            .attr("stroke-width", 2);

        const nodeElements = nodeGroup.selectAll<SVGGElement, SimulationNode>("g")
            .data(nodes, (d: SimulationNode) => d.id)
            .join(
                (enter) => {
                    const g = enter.append("g");
                    g.append("circle").attr("r", 12).attr("fill", "#ffffff").attr("stroke", "#000000").attr("stroke-width", 2);
                    g.append("text").text((d: SimulationNode) => d.id).attr("text-anchor", "middle").attr("dy", ".35em").attr("fill", "#000000").style("font-size", "10px").style("font-weight", "bold").style("pointer-events", "none");
                    return g;
                }
            );

        selectionsRef.current.nodeElements = nodeElements;
        selectionsRef.current.linkElements = linkElements;
        
        // Use higher alpha for new graphs to give simulation more time to spread out
        const hasNewNodes = totalNewNodes > 0;
        simulation.alpha(hasNewNodes ? 1 : 0.3).restart();
    }, [graph]);

    // --- Effect 3: Update edge colors based on dark mode ---
    useEffect(() => {
        const { linkElements } = selectionsRef.current;
        if (!linkElements) return;

        const updateEdgeColors = () => {
            const isDark = document.documentElement.classList.contains('dark');
            linkElements.attr("stroke", isDark ? "#ffffff" : "#000000");
        };

        // Update immediately
        updateEdgeColors();

        // Watch for theme changes
        const observer = new MutationObserver(updateEdgeColors);
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class']
        });

        return () => observer.disconnect();
    }, [graph]);

    return { simulationRef, selectionsRef, lastClickPosition };
}
