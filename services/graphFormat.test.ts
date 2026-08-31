import { describe, expect, it } from 'vitest';
import type { Graph } from '../types';
import { formatEdgeList, haveSameGraphStructure, parseEdgeList } from './graphFormat';

describe('edge-list formatting', () => {
    it('parses numeric edges and isolated numeric nodes', () => {
        expect(parseEdgeList('1-2, 2-3, 4')).toEqual({
            nodes: [{ id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }],
            edges: [{ source: '1', target: '2' }, { source: '2', target: '3' }],
        });
    });

    it('deduplicates undirected edges in either orientation', () => {
        expect(parseEdgeList('1-2, 2-1, 1-2').edges).toEqual([
            { source: '1', target: '2' },
        ]);
    });

    it('round-trips isolated nodes', () => {
        const graph: Graph = {
            nodes: [{ id: '1' }, { id: '2' }, { id: '3' }],
            edges: [{ source: '1', target: '2' }],
        };

        expect(parseEdgeList(formatEdgeList(graph))).toEqual(graph);
    });

    it('compares undirected graph structure independently of edge orientation', () => {
        const first = parseEdgeList('1-2, 2-3');
        const second = parseEdgeList('3-2, 2-1');

        expect(haveSameGraphStructure(first, second)).toBe(true);
    });
});
