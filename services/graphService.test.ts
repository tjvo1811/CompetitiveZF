import { describe, expect, it } from 'vitest';
import type { Graph } from '../types';
import { analyzeManualCompetitivePropagation, analyzeZeroForcing, runCompetitiveSimulation } from './graphService';

function makeGraph(nodeIds: string[], edges: Array<[string, string]>): Graph {
    return {
        nodes: nodeIds.map(id => ({ id })),
        edges: edges.map(([source, target]) => ({ source, target })),
    };
}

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

describe('analyzeZeroForcing', () => {
    it('finds both endpoint minimum sets of a path with their propagation histories', () => {
        const graph = makeGraph(['1', '2', '3', '4'], [
            ['1', '2'],
            ['2', '3'],
            ['3', '4'],
        ]);

        expect(analyzeZeroForcing(graph, 'minimumSet').results).toEqual([
            {
                set: ['1'],
                propagationTime: 3,
                history: [['1'], ['1', '2'], ['1', '2', '3'], ['1', '2', '3', '4']],
            },
            {
                set: ['4'],
                propagationTime: 3,
                history: [['4'], ['4', '3'], ['4', '3', '2'], ['4', '3', '2', '1']],
            },
        ]);
    });

    it('returns the full vertex set for an edgeless graph', () => {
        const graph = makeGraph(['1', '2', '3'], []);

        expect(analyzeZeroForcing(graph, 'efficient').results).toEqual([
            { set: ['1', '2', '3'], propagationTime: 0, history: [['1', '2', '3']] },
        ]);
    });

    it('keeps minimum-time results grouped by propagation time', () => {
        const graph = makeGraph(['1', '2', '3', '4'], [
            ['1', '2'],
            ['2', '3'],
            ['3', '4'],
        ]);

        const results = analyzeZeroForcing(graph, 'minimumTime').results;

        expect(results.map(result => result.propagationTime)).toEqual([1, 1, 2, 2, 3, 3]);
        expect(results.every(result => result.history.at(-1)?.length === 4)).toBe(true);
    });
});

describe('runCompetitiveSimulation', () => {
    it('cancels simultaneous opposing forces across the same edge', () => {
        const history = runCompetitiveSimulation(defaultGraph, ['a', 'd'], ['c', 'h']);

        expect(history).toHaveLength(4);
        expect(history[2].get('c')).toBe('blue');
        expect(history[2].get('h')).toBe('red');
        expect(history[3].get('c')).toBe('blue');
        expect(history[3].get('h')).toBe('red');
        expect(history[3].get('e')).toBe('purple');
    });

    it.each([
        {
            expected: 'red',
            initialRed: ['a', 'd', 'e'],
            initialBlue: ['b', 'c'],
        },
        {
            expected: 'blue',
            initialRed: ['b', 'c'],
            initialBlue: ['a', 'd', 'e'],
        },
    ] as const)(
        'uses the target-neighbor $expected majority instead of incoming-force totals',
        ({ expected, initialBlue, initialRed }) => {
            const graph = makeGraph(
                ['w', 'a', 'b', 'c', 'd', 'e', 'x', 'y'],
                [
                    ['a', 'w'],
                    ['b', 'w'],
                    ['c', 'w'],
                    ['d', 'w'],
                    ['d', 'x'],
                    ['e', 'w'],
                    ['e', 'y'],
                ]
            );

            const history = runCompetitiveSimulation(graph, [...initialBlue], [...initialRed]);

            // The target receives two forces from the eventual minority and only
            // one from the majority. The formal rule uses r_t(w) and b_t(w), not
            // those incoming-force totals, when both force indicators are present.
            expect(history[1].get('w')).toBe(expected);
        }
    );

    it('makes a contested target purple when its red and blue neighbor counts tie', () => {
        const graph = makeGraph(
            ['w', 'a', 'b', 'c', 'd', 'x'],
            [
                ['a', 'w'],
                ['b', 'w'],
                ['c', 'w'],
                ['d', 'w'],
                ['d', 'x'],
            ]
        );

        const history = runCompetitiveSimulation(graph, ['b', 'c'], ['a', 'd']);

        // Two blue forces and one red force reach w, but w has two neighbors of
        // each color. Thus beta_t(w) = mu_t(w) = 1 and r_t(w) = b_t(w).
        expect(history[1].get('w')).toBe('purple');
    });

    it('allows both colors to force with purple assistance', () => {
        const graph = makeGraph(
            ['p', 'red-source', 'red-helper', 'red-target', 'blue-source', 'blue-helper', 'blue-target'],
            [
                ['red-source', 'p'],
                ['red-helper', 'p'],
                ['red-helper', 'red-target'],
                ['blue-source', 'p'],
                ['blue-helper', 'p'],
                ['blue-helper', 'blue-target'],
            ]
        );

        const history = runCompetitiveSimulation(
            graph,
            ['blue-source', 'blue-helper'],
            ['red-source', 'red-helper']
        );

        expect(history).toHaveLength(3);
        expect(history[1].get('p')).toBe('purple');
        expect(history[1].has('red-target')).toBe(false);
        expect(history[1].has('blue-target')).toBe(false);
        expect(history[2].get('red-target')).toBe('red');
        expect(history[2].get('blue-target')).toBe('blue');
        expect(history[2].get('p')).toBe('purple');
    });

    it('cancels reciprocal forces that are legal through purple assistance', () => {
        const graph = makeGraph(
            ['p', 'red-source', 'red', 'blue-source', 'blue', 'white'],
            [
                ['red-source', 'p'],
                ['red', 'p'],
                ['blue-source', 'p'],
                ['blue', 'p'],
                ['red', 'blue'],
            ]
        );

        const history = runCompetitiveSimulation(
            graph,
            ['blue-source', 'blue'],
            ['red-source', 'red']
        );
        const finalState = history.at(-1)!;

        expect(history).toHaveLength(2);
        expect(finalState.get('p')).toBe('purple');
        expect(finalState.get('red')).toBe('red');
        expect(finalState.get('blue')).toBe('blue');
        expect(finalState.has('white')).toBe(false);
    });

    it('never lets a purple vertex perform a force', () => {
        const graph = makeGraph(
            ['red', 'blue', 'purple-target', 'white'],
            [
                ['red', 'purple-target'],
                ['blue', 'purple-target'],
                ['purple-target', 'white'],
            ]
        );

        const history = runCompetitiveSimulation(graph, ['blue'], ['red']);
        const finalState = history.at(-1)!;

        expect(history).toHaveLength(2);
        expect(finalState.get('purple-target')).toBe('purple');
        expect(finalState.has('white')).toBe(false);
    });

    it('uses the round-start coloring so newly colored vertices wait until the next round', () => {
        const graph = makeGraph(
            ['a', 'b', 'c', 'red-isolate'],
            [
                ['a', 'b'],
                ['b', 'c'],
            ]
        );

        const history = runCompetitiveSimulation(graph, ['a'], ['red-isolate']);

        expect(history).toHaveLength(3);
        expect(history[1].get('b')).toBe('blue');
        expect(history[1].has('c')).toBe(false);
        expect(history[2].get('c')).toBe('blue');
    });

    it('can recolor an opponent-colored target with an uncancelled ordinary force', () => {
        const graph = makeGraph(
            ['red', 'blue', 'white'],
            [
                ['red', 'blue'],
                ['blue', 'white'],
            ]
        );

        const history = runCompetitiveSimulation(graph, ['blue'], ['red']);

        expect(history[1].get('blue')).toBe('red');
        expect(history[1].has('white')).toBe(false);
        expect(history[2].get('white')).toBe('red');
    });

    it('stops immediately after the first round with no white vertices', () => {
        const graph = makeGraph(
            ['0', '1', '2', '3'],
            [
                ['0', '1'],
                ['0', '2'],
                ['0', '3'],
                ['1', '2'],
            ]
        );

        const history = runCompetitiveSimulation(graph, ['3'], ['0', '1']);

        expect(history).toHaveLength(2);
        expect(history[1].get('0')).toBe('blue');
        expect(history[1].get('2')).toBe('red');
    });

    it('stops when a labeled coloring repeats while white remains', () => {
        const graph = makeGraph(
            ['center', 'red-leaf', 'blue-leaf', 'white-leaf'],
            [
                ['center', 'red-leaf'],
                ['center', 'blue-leaf'],
                ['center', 'white-leaf'],
            ]
        );

        const history = runCompetitiveSimulation(
            graph,
            ['blue-leaf'],
            ['center', 'red-leaf']
        );

        expect(history).toHaveLength(3);
        expect(history[1].get('center')).toBe('blue');
        expect(history[2].get('center')).toBe('red');
        expect(history[2].has('white-leaf')).toBe(false);
    });
});

describe('analyzeManualCompetitivePropagation', () => {
    it('allows either initial color set to be empty', () => {
        const graph = makeGraph(
            ['a', 'b'],
            [['a', 'b']]
        );

        const blueOnly = analyzeManualCompetitivePropagation(graph, ['a'], []);
        const noStarters = analyzeManualCompetitivePropagation(graph, [], []);

        expect(blueOnly.results[0].setBlue).toEqual(['a']);
        expect(blueOnly.results[0].setRed).toEqual([]);
        expect(blueOnly.results[0].history.at(-1)?.get('b')).toBe('blue');
        expect(noStarters.results[0].history).toHaveLength(1);
        expect(noStarters.results[0].allPaths[0].fillsGraph).toBe(false);
    });
});
