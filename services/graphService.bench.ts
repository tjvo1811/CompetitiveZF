import { bench, describe } from 'vitest';
import type { Graph } from '../types';
import { createGridGraph } from './graphPresets';
import { analyzeCompetitivePropagation, analyzeZeroForcing } from './graphService';

const benchmarkOptions = {
    time: 0,
    iterations: 3,
    warmupTime: 0,
    warmupIterations: 1,
};

function createPathGraph(size: number): Graph {
    return {
        nodes: Array.from({ length: size }, (_, index) => ({ id: String(index + 1) })),
        edges: Array.from({ length: size - 1 }, (_, index) => ({
            source: String(index + 1),
            target: String(index + 2),
        })),
    };
}

function createMatchingGraph(size: number): Graph {
    return {
        nodes: Array.from({ length: size }, (_, index) => ({ id: String(index + 1) })),
        edges: Array.from({ length: size / 2 }, (_, index) => ({
            source: String(index * 2 + 1),
            target: String(index * 2 + 2),
        })),
    };
}

describe('graph analysis', () => {
    const path18 = createPathGraph(18);
    const grid5x5 = createGridGraph(5, 5);
    const matching20 = createMatchingGraph(20);

    bench('18-node path minimum-time search', () => {
        const result = analyzeZeroForcing(path18, 'minimumTime');
        if (result.results.length !== 34) throw new Error('Unexpected path result count');
    }, benchmarkOptions);

    bench('5x5 grid minimum-set search', () => {
        const result = analyzeZeroForcing(grid5x5, 'minimumSet');
        if (result.results.length !== 724) throw new Error('Unexpected grid result count');
    }, benchmarkOptions);

    bench('20-node matching automatic competitive search', () => {
        const result = analyzeCompetitivePropagation(matching20);
        if (result.results.length !== 1024) throw new Error('Unexpected matching result count');
    }, benchmarkOptions);
});
