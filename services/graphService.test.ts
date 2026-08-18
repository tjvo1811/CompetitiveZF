import { describe, expect, it } from 'vitest';
import type { Graph } from '../types';
import { runCompetitiveSimulation } from './graphService';

const defaultGraph: Graph = {
    nodes: [
        { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' },
        { id: 'e' }, { id: 'f' }, { id: 'g' }, { id: 'h' },
    ],
    edges: [
        { source: 'a', target: 'b' },
        { source: 'b', target: 'c' },
        { source: 'c', target: 'd' },
        { source: 'd', target: 'e' },
        { source: 'e', target: 'f' },
        { source: 'f', target: 'g' },
        { source: 'g', target: 'h' },
        { source: 'h', target: 'c' },
    ],
};

describe('runCompetitiveSimulation', () => {
    it('cancels simultaneous opposing forces across the same edge', () => {
        const history = runCompetitiveSimulation(defaultGraph, ['a', 'd'], ['c', 'h']);

        expect(history[2].get('c')).toBe('blue');
        expect(history[2].get('h')).toBe('red');
        expect(history[3].get('c')).toBe('blue');
        expect(history[3].get('h')).toBe('red');
        expect(history[3].get('e')).toBe('purple');
    });
});
