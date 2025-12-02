import { analyzeZeroForcing, analyzeCompetitivePropagation } from './graphService';
import type { Graph, AnalysisMode } from '../types';

type WorkerMessage =
    | { type: 'CALCULATE_ZERO_FORCING'; graph: Graph; mode: Omit<AnalysisMode, 'competitive'>; id: number }
    | { type: 'CALCULATE_COMPETITIVE'; graph: Graph; id: number };

self.onmessage = (e: MessageEvent<WorkerMessage>) => {
    const { type, id } = e.data;

    try {
        if (type === 'CALCULATE_COMPETITIVE') {
            const { graph } = e.data;
            const results = analyzeCompetitivePropagation(graph);
            if (results.results.length === 0) {
                throw new Error("No disjoint efficient sets could be found. Try a different graph or analysis mode.");
            }
            self.postMessage({ type: 'SUCCESS_COMPETITIVE', results, id });
        } else if (type === 'CALCULATE_ZERO_FORCING') {
            const { graph, mode } = e.data;
            const results = analyzeZeroForcing(graph, mode);
            if (results.results.length === 0 && graph.nodes.length > 0) {
                throw new Error("No zero forcing set could be found for this graph. This can happen for disconnected graphs or complex structures.");
            }
            self.postMessage({ type: 'SUCCESS_ZERO_FORCING', results, id });
        }
    } catch (error: any) {
        self.postMessage({ type: 'ERROR', error: error.message || "An unexpected error occurred during calculation.", id });
    }
};
