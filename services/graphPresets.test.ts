import { describe, expect, it } from 'vitest';
import { formatEdgeList } from './graphFormat';
import { createCycleGraph, createGridGraph, createHouseGraph, createRandomGraph } from './graphPresets';

function expectSequentialNumericIds(size: number, ids: string[]) {
    expect(ids).toEqual(Array.from({ length: size }, (_, index) => String(index + 1)));
}

describe('graph presets', () => {
    it('uses numeric IDs for grid nodes and edge-list output', () => {
        const graph = createGridGraph(3, 3);

        expectSequentialNumericIds(9, graph.nodes.map(node => node.id));
        expect(formatEdgeList(graph)).not.toMatch(/grid|row|col|[a-z]/i);
        expect(graph.edges).toHaveLength(12);
    });

    it('uses numeric IDs for cycle and house presets', () => {
        const cycle = createCycleGraph(8);
        const house = createHouseGraph();

        expectSequentialNumericIds(8, cycle.nodes.map(node => node.id));
        expectSequentialNumericIds(5, house.nodes.map(node => node.id));
        expect(cycle.edges.at(-1)).toEqual({ source: '8', target: '1' });
    });

    it('uses numeric IDs and creates a connected random graph', () => {
        const graph = createRandomGraph(6, () => 0);

        expectSequentialNumericIds(6, graph.nodes.map(node => node.id));
        expect(graph.edges).toHaveLength(5);
        expect(graph.edges.every(edge => /^\d+$/.test(edge.source) && /^\d+$/.test(edge.target))).toBe(true);
    });
});
