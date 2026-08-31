import type { Graph } from '../types';

const nodeId = (index: number) => String(index + 1);

export function createGridGraph(rows: number, columns: number): Graph {
    const nodes: Graph['nodes'] = [];
    const edges: Graph['edges'] = [];
    const spacing = 80;
    const startX = -((columns - 1) * spacing) / 2;
    const startY = -((rows - 1) * spacing) / 2;

    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
            nodes.push({
                id: nodeId(row * columns + column),
                x: startX + column * spacing,
                y: startY + row * spacing,
            });
        }
    }

    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < columns; column++) {
            const currentId = nodeId(row * columns + column);
            if (column + 1 < columns) {
                edges.push({ source: currentId, target: nodeId(row * columns + column + 1) });
            }
            if (row + 1 < rows) {
                edges.push({ source: currentId, target: nodeId((row + 1) * columns + column) });
            }
        }
    }

    return { nodes, edges };
}

export function createCycleGraph(size: number): Graph {
    const nodes = Array.from({ length: size }, (_, index) => ({ id: nodeId(index) }));
    const edges = size < 2
        ? []
        : Array.from({ length: size }, (_, index) => ({
            source: nodeId(index),
            target: nodeId((index + 1) % size),
        }));

    return { nodes, edges };
}

export function createHouseGraph(): Graph {
    return {
        nodes: Array.from({ length: 5 }, (_, index) => ({ id: nodeId(index) })),
        edges: [
            { source: '1', target: '2' },
            { source: '2', target: '3' },
            { source: '3', target: '4' },
            { source: '4', target: '5' },
            { source: '5', target: '1' },
            { source: '1', target: '3' },
        ],
    };
}

export function createRandomGraph(size: number, random: () => number = Math.random): Graph {
    const nodes = Array.from({ length: size }, (_, index) => ({ id: nodeId(index) }));
    const edges: Graph['edges'] = [];
    const seenEdges = new Set<string>();
    const addEdge = (firstIndex: number, secondIndex: number) => {
        if (firstIndex === secondIndex) return;
        const low = Math.min(firstIndex, secondIndex);
        const high = Math.max(firstIndex, secondIndex);
        const key = `${low}-${high}`;
        if (seenEdges.has(key)) return;

        seenEdges.add(key);
        edges.push({ source: nodeId(firstIndex), target: nodeId(secondIndex) });
    };

    for (let index = 1; index < size; index++) {
        addEdge(Math.floor(random() * index), index);
    }

    const additionalEdges = Math.floor(size * 0.3);
    for (let index = 0; index < additionalEdges; index++) {
        addEdge(Math.floor(random() * size), Math.floor(random() * size));
    }

    return { nodes, edges };
}
