import { analyzeZeroForcing, analyzeCompetitivePropagation, analyzeSimultaneousCompetitivePropagation, analyzeBalancedCompetitivePropagation, analyzeManualCompetitivePropagation, analyzeManualBalancedCompetitivePropagation, analyzeManualSimultaneousCompetitivePropagation } from './graphService';
import type { Graph, AnalysisMode } from '../types';

type WorkerMessage =
    | { type: 'CALCULATE_ZERO_FORCING'; graph: Graph; mode: Omit<AnalysisMode, 'competitive' | 'simultaneousCompetitive' | 'competitiveBalanced' | 'manualDisjoint' | 'manualBalanced'>; id: number }
    | { type: 'CALCULATE_COMPETITIVE'; graph: Graph; id: number }
    | { type: 'CALCULATE_SIMULTANEOUS_COMPETITIVE'; graph: Graph; id: number }
    | { type: 'CALCULATE_COMPETITIVE_BALANCED'; graph: Graph; id: number }
    | { type: 'CALCULATE_MANUAL_COMPETITIVE'; graph: Graph; setBlue: string[]; setRed: string[]; id: number }
    | { type: 'CALCULATE_MANUAL_SIMULTANEOUS_COMPETITIVE'; graph: Graph; setBlue: string[]; setRed: string[]; id: number }
    | { type: 'CALCULATE_MANUAL_BALANCED_COMPETITIVE'; graph: Graph; setBlue: string[]; setRed: string[]; id: number };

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
        } else if (type === 'CALCULATE_SIMULTANEOUS_COMPETITIVE') {
            const { graph } = e.data;
            const results = analyzeSimultaneousCompetitivePropagation(graph);
            if (results.results.length === 0) {
                throw new Error("No disjoint efficient sets could be found for simultaneous competitive propagation. Try a different graph or starter mode.");
            }
            self.postMessage({ type: 'SUCCESS_COMPETITIVE', results, id });
        } else if (type === 'CALCULATE_COMPETITIVE_BALANCED') {
            const { graph } = e.data;
            const results = analyzeBalancedCompetitivePropagation(graph);
            if (results.results.length === 0) {
                throw new Error("No balanced pairs could be found where the combined red/blue starters form a valid zero-forcing set. This can happen when the graph has too few vertices after odd Z rounding or no valid unions at that size.");
            }
            self.postMessage({ type: 'SUCCESS_COMPETITIVE', results, id });
        } else if (type === 'CALCULATE_MANUAL_COMPETITIVE') {
            const { graph, setBlue, setRed } = e.data;
            const results = analyzeManualCompetitivePropagation(graph, setBlue, setRed);
            self.postMessage({ type: 'SUCCESS_COMPETITIVE', results, id });
        } else if (type === 'CALCULATE_MANUAL_SIMULTANEOUS_COMPETITIVE') {
            const { graph, setBlue, setRed } = e.data;
            const results = analyzeManualSimultaneousCompetitivePropagation(graph, setBlue, setRed);
            self.postMessage({ type: 'SUCCESS_COMPETITIVE', results, id });
        } else if (type === 'CALCULATE_MANUAL_BALANCED_COMPETITIVE') {
            const { graph, setBlue, setRed } = e.data;
            const results = analyzeManualBalancedCompetitivePropagation(graph, setBlue, setRed);
            if (results.results.length === 0) {
                throw new Error("No manual balanced pairs could be formed where the combined Blue and Red starters are a valid zero-forcing set.");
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
