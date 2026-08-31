import type { Edge, Graph } from '../types';

function undirectedEdgeKey(source: string, target: string): string {
    return source < target
        ? `${source}\u0000${target}`
        : `${target}\u0000${source}`;
}

/** Parse comma-separated undirected edges ("1-2") and isolated nodes ("3"). */
export function parseEdgeList(input: string): Graph {
    const nodeIds = new Set<string>();
    const edges: Edge[] = [];
    const seenEdges = new Set<string>();

    for (const rawToken of input.split(',')) {
        const token = rawToken.trim();
        if (!token) continue;

        const separatorIndex = token.indexOf('-');
        if (separatorIndex === -1) {
            nodeIds.add(token);
            continue;
        }

        const source = token.slice(0, separatorIndex).trim();
        const target = token.slice(separatorIndex + 1).trim();
        if (!source || !target) continue;

        nodeIds.add(source);
        nodeIds.add(target);

        const edgeKey = undirectedEdgeKey(source, target);
        if (seenEdges.has(edgeKey)) continue;

        seenEdges.add(edgeKey);
        edges.push({ source, target });
    }

    return {
        nodes: Array.from(nodeIds, id => ({ id })),
        edges,
    };
}

/** Serialize a graph without losing isolated nodes. */
export function formatEdgeList(graph: Graph): string {
    const connectedNodeIds = new Set<string>();
    const edgeTokens = graph.edges.map(({ source, target }) => {
        connectedNodeIds.add(source);
        connectedNodeIds.add(target);
        return `${source}-${target}`;
    });
    const isolatedNodeIds = graph.nodes
        .map(node => node.id)
        .filter(nodeId => !connectedNodeIds.has(nodeId));

    return [...edgeTokens, ...isolatedNodeIds].join(', ');
}

export function haveSameGraphStructure(first: Graph, second: Graph): boolean {
    const firstNodeIds = new Set(first.nodes.map(node => node.id));
    const secondNodeIds = new Set(second.nodes.map(node => node.id));
    if (firstNodeIds.size !== secondNodeIds.size) return false;
    for (const nodeId of firstNodeIds) {
        if (!secondNodeIds.has(nodeId)) return false;
    }

    const firstEdges = new Set(first.edges.map(({ source, target }) => undirectedEdgeKey(source, target)));
    const secondEdges = new Set(second.edges.map(({ source, target }) => undirectedEdgeKey(source, target)));
    if (firstEdges.size !== secondEdges.size) return false;
    for (const edge of firstEdges) {
        if (!secondEdges.has(edge)) return false;
    }
    return true;
}
