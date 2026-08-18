import type { Graph, CalculationResult, ResultDetail, AnalysisMode, CompetitiveCalculationResult, CompetitiveResultDetail, GameState, NodeColor } from '../types';

function getNeighbors(graph: Graph, nodeId: string): Set<string> {
    const neighbors = new Set<string>();
    for (const edge of graph.edges) {
        if (edge.source === nodeId) {
            neighbors.add(edge.target);
        } else if (edge.target === nodeId) {
            neighbors.add(edge.source);
        }
    }
    return neighbors;
}

function createNeighborsCache(graph: Graph): Map<string, Set<string>> {
    const neighborsCache = new Map<string, Set<string>>();
    graph.nodes.forEach(node => {
        neighborsCache.set(node.id, getNeighbors(graph, node.id));
    });
    return neighborsCache;
}

function getPropagationHistory(graph: Graph, initialSet: Set<string>): { coloredAll: boolean; history: string[][] } {
    if (graph.nodes.length === 0) {
        return { coloredAll: true, history: [[...initialSet]] };
    }
    let blackNodes = new Set(initialSet);
    const history: string[][] = [[...blackNodes]];

    if (blackNodes.size === graph.nodes.length) {
        return { coloredAll: true, history };
    }

    for (let step = 0; step < graph.nodes.length; step++) {
        let newlyForced = new Set<string>();
        for (const blackNode of blackNodes) {
            const neighbors = getNeighbors(graph, blackNode);
            const whiteNeighbors = [...neighbors].filter(n => !blackNodes.has(n));

            if (whiteNeighbors.length === 1) {
                newlyForced.add(whiteNeighbors[0]);
            }
        }

        if (newlyForced.size === 0) {
            return { coloredAll: blackNodes.size === graph.nodes.length, history };
        }

        blackNodes = new Set([...blackNodes, ...newlyForced]);
        history.push([...blackNodes]);

        if (blackNodes.size === graph.nodes.length) {
            return { coloredAll: true, history };
        }
    }

    return { coloredAll: blackNodes.size === graph.nodes.length, history };
}

function* getCombinations<T,>(arr: T[], k: number): Generator<T[]> {
    if (k === 0) {
        yield [];
        return;
    }
    if (k > arr.length) {
        return;
    }
    for (let i = 0; i <= arr.length - k; i++) {
        const first = arr[i];
        const rest = arr.slice(i + 1);
        for (const combination of getCombinations(rest, k - 1)) {
            yield [first, ...combination];
        }
    }
}

/**
 * Finds up to two sets for each propagation time up to a given upper bound.
 * For each time, it prioritizes the sets with the smallest size.
 */
function findFastPropagationSets(graph: Graph, upperBound: number): ResultDetail[] {
    const nodeIds = graph.nodes.map(n => n.id);
    const resultsByTime = new Map<number, ResultDetail[]>();

    for (let k = 1; k <= nodeIds.length; k++) {
        for (const combo of getCombinations(nodeIds, k)) {
            const { coloredAll, history } = getPropagationHistory(graph, new Set(combo));

            if (coloredAll) {
                const propagationTime = history.length - 1;

                // Check if the time is within the valid range [1, upperBound]
                if (propagationTime > 0 && propagationTime <= upperBound) {
                    const currentResult: ResultDetail = { 
                        set: combo, 
                        propagationTime, 
                        history
                    };
                    const existingResults = resultsByTime.get(propagationTime) || [];

                    if (existingResults.length < 2) {
                        existingResults.push(currentResult);
                    } else {
                        // Array is sorted by set size, so the last element is the largest.
                        const largestExistingSetSize = existingResults[1].set.length;
                        if (currentResult.set.length < largestExistingSetSize) {
                            // Replace the largest if the new one is smaller.
                            existingResults[1] = currentResult;
                        }
                    }

                    // Sort by set size to always keep the two smallest sets.
                    existingResults.sort((a, b) => a.set.length - b.set.length);
                    resultsByTime.set(propagationTime, existingResults);
                }
            }
        }
    }

    // Flatten the map into a single array, sorted by propagation time.
    const allResults: ResultDetail[] = [];
    const sortedTimes = Array.from(resultsByTime.keys()).sort((a, b) => a - b);

    for (const time of sortedTimes) {
        const setsForTime = resultsByTime.get(time)!;
        allResults.push(...setsForTime);
    }

    return allResults;
}

/**
 * Finds all zero forcing sets of the minimum possible size (the zero forcing number).
 */
function findMinimumSetDetails(graph: Graph): ResultDetail[] {
    const nodeIds = graph.nodes.map(n => n.id);
    if (nodeIds.length === 0) return [];

    let minimumZeroForcingSets: string[][] = [];

    for (let k = 1; k <= nodeIds.length; k++) {
        for (const combo of getCombinations(nodeIds, k)) {
            const { coloredAll } = getPropagationHistory(graph, new Set(combo));
            if (coloredAll) {
                minimumZeroForcingSets.push(combo);
            }
        }
        if (minimumZeroForcingSets.length > 0) {
            break;
        }
    }

    if (minimumZeroForcingSets.length === 0 && nodeIds.length > 0) {
        // This handles disconnected graphs where only the full set works.
        const allNodesSet = nodeIds;
        const { history } = getPropagationHistory(graph, new Set(allNodesSet));
        return [{ set: allNodesSet, propagationTime: history.length - 1, history: history }];
    }

    return minimumZeroForcingSets.map(set => {
        const { history } = getPropagationHistory(graph, new Set(set));
        return {
            set,
            propagationTime: history.length - 1,
            history,
        };
    });
}

type CompetitiveForceCount = { blue: number; red: number };
type CompetitiveForce = {
    forcer: string;
    target: string;
    color: 'blue' | 'red';
};

/**
 * Counts every legal force from the coloring at the start of a round.
 * A red or blue vertex can force exactly when it has one neighbor that is not
 * already the forcer's own color. That target may be uncolored, opponent-colored,
 * or purple. Purple vertices never force. Reciprocal forces across the same edge
 * cancel before the remaining forces are counted by target.
 */
function collectCompetitiveForceCounts(
    currentGameState: GameState,
    neighborsCache: Map<string, Set<string>>
): Map<string, CompetitiveForceCount> {
    const forces: CompetitiveForce[] = [];
    const targetByForcer = new Map<string, string>();
    const forceCounts = new Map<string, CompetitiveForceCount>();

    for (const [forcer, color] of currentGameState.entries()) {
        if (color !== 'blue' && color !== 'red') continue;

        const nonMatchingNeighbors = [...(neighborsCache.get(forcer) ?? [])]
            .filter(neighborId => currentGameState.get(neighborId) !== color);

        if (nonMatchingNeighbors.length !== 1) continue;

        const target = nonMatchingNeighbors[0];
        forces.push({ forcer, target, color });
        targetByForcer.set(forcer, target);
    }

    for (const { forcer, target, color } of forces) {
        if (targetByForcer.get(target) === forcer) continue;

        const counts = forceCounts.get(target) ?? { blue: 0, red: 0 };
        counts[color] += 1;
        forceCounts.set(target, counts);
    }

    return forceCounts;
}

/**
 * Runs the competitive color-change rule in simultaneous rounds.
 * Legal forces may color an uncolored target or recolor a colored target.
 */
export function runCompetitiveSimulation(graph: Graph, initialBlue: string[], initialRed: string[]): GameState[] {
    const history: GameState[] = [];
    const initialState: GameState = new Map();
    initialBlue.forEach(id => initialState.set(id, 'blue'));
    initialRed.forEach(id => initialState.set(id, 'red'));
    history.push(new Map(initialState));

    if (graph.nodes.length === 0) {
        return history;
    }

    if (graph.nodes.every(node => initialState.has(node.id))) {
        return history;
    }

    let currentGameState = initialState;
    const neighborsCache = createNeighborsCache(graph);
    const orderedNodeIds = graph.nodes.map(node => node.id).sort((a, b) => a.localeCompare(b));
    const stateKey = (state: GameState) => orderedNodeIds
        .map(nodeId => state.get(nodeId) ?? 'white')
        .join('|');
    const seenStates = new Set([stateKey(initialState)]);

    while (true) {
        const forceCounts = collectCompetitiveForceCounts(currentGameState, neighborsCache);

        if (forceCounts.size === 0) {
            break;
        }

        const nextGameState = new Map(currentGameState);
        const targets = [...forceCounts.keys()].sort((a, b) => a.localeCompare(b));

        for (const target of targets) {
            const { blue, red } = forceCounts.get(target)!;
            const resolvedColor: NodeColor = red > blue ? 'red' : blue > red ? 'blue' : 'purple';
            nextGameState.set(target, resolvedColor);
        }

        const nextStateKey = stateKey(nextGameState);
        if (nextStateKey === stateKey(currentGameState)) {
            break;
        }

        currentGameState = nextGameState;
        history.push(new Map(currentGameState));

        if (graph.nodes.every(node => currentGameState.has(node.id))) {
            break;
        }

        if (seenStates.has(nextStateKey)) {
            break;
        }
        seenStates.add(nextStateKey);
    }

    return history;
}

function historyFillsGraph(graph: Graph, history: GameState[]): boolean {
    if (history.length === 0) return false;
    const finalState = history[history.length - 1];
    return !graph.nodes.some(node => !finalState?.has(node.id));
}

function createCompetitiveResultDetail(
    graph: Graph,
    setBlue: string[],
    setRed: string[],
    simulationRunner: (graph: Graph, initialBlue: string[], initialRed: string[]) => GameState[] = runCompetitiveSimulation
): CompetitiveResultDetail {
    const history = simulationRunner(graph, setBlue, setRed);
    return {
        setBlue,
        setRed,
        history,
        allPaths: [{
            pathId: 'Path 1',
            history,
            choices: [],
            fillsGraph: historyFillsGraph(graph, history)
        }]
    };
}

export function analyzeCompetitivePropagation(graph: Graph): CompetitiveCalculationResult {
    const allMinimumSetDetails = findMinimumSetDetails(graph);

    if (allMinimumSetDetails.length < 2) {
        return { results: [] };
    }

    // Helper to find disjoint pairs from a list of sets
    const findPairs = (sets: string[][]) => {
        const pairs: CompetitiveResultDetail[] = [];
        for (let i = 0; i < sets.length; i++) {
            for (let j = i + 1; j < sets.length; j++) {
                const setA_nodes = sets[i];
                const setB_nodes = sets[j];
                const setA = new Set(setA_nodes);
                const setB = new Set(setB_nodes);

                const intersection = new Set([...setA].filter(x => setB.has(x)));

                if (intersection.size === 0) {
                    const sortedA = [...setA_nodes].sort();
                    const sortedB = [...setB_nodes].sort();
                    pairs.push(createCompetitiveResultDetail(graph, sortedA, sortedB, runCompetitiveSimulation));
                    pairs.push(createCompetitiveResultDetail(graph, sortedB, sortedA, runCompetitiveSimulation));
                }
            }
        }
        return pairs;
    };

    // Find all disjoint pairs from ALL minimum zero-forcing sets
    const allMinimumSets = allMinimumSetDetails.map(r => r.set);
    const disjointPairs = findPairs(allMinimumSets);

    return { results: disjointPairs };
}

function normalizeManualCompetitiveSets(graph: Graph, setBlue: string[], setRed: string[]) {
    const nodeIds = new Set(graph.nodes.map(node => node.id));
    if (graph.nodes.length === 0) {
        throw new Error("Cannot run manual competitive analysis on an empty graph.");
    }

    if (setBlue.length === 0 || setRed.length === 0) {
        throw new Error("Choose at least one node for both Blue and Red sets.");
    }

    const normalizedBlue = [...new Set(setBlue)].sort();
    const normalizedRed = [...new Set(setRed)].sort();

    const invalidBlueNodes = normalizedBlue.filter(nodeId => !nodeIds.has(nodeId));
    const invalidRedNodes = normalizedRed.filter(nodeId => !nodeIds.has(nodeId));
    if (invalidBlueNodes.length > 0 || invalidRedNodes.length > 0) {
        throw new Error("Manual sets contain node IDs that are not present in the current graph.");
    }

    const intersection = normalizedBlue.filter(nodeId => normalizedRed.includes(nodeId));
    if (intersection.length > 0) {
        throw new Error(`Blue and Red must be disjoint. Overlap found: ${intersection.join(', ')}.`);
    }

    return { normalizedBlue, normalizedRed };
}

export function analyzeManualCompetitivePropagation(graph: Graph, setBlue: string[], setRed: string[]): CompetitiveCalculationResult {
    const { normalizedBlue, normalizedRed } = normalizeManualCompetitiveSets(graph, setBlue, setRed);

    return {
        results: [
            createCompetitiveResultDetail(graph, normalizedBlue, normalizedRed, runCompetitiveSimulation)
        ]
    };
}

export function analyzeZeroForcing(graph: Graph, mode: Exclude<AnalysisMode, 'competitive'>): CalculationResult {
    const nodeIds = graph.nodes.map(n => n.id);

    if (nodeIds.length === 0) {
        return { results: [{ set: [], propagationTime: 0, history: [[]] }] };
    }

    if (mode === 'minimumTime') {
        const minimumSetDetails = findMinimumSetDetails(graph);
        if (minimumSetDetails.length === 0) return { results: [] };

        const minTimeOfMinimumSet = Math.min(...minimumSetDetails.map(r => r.propagationTime));
        const upperBound = minTimeOfMinimumSet;

        if (upperBound < 1) {
            return { results: [] };
        }

        const results = findFastPropagationSets(graph, upperBound);
        return { results };
    }

    const allMinimumSetDetails = findMinimumSetDetails(graph);

    if (allMinimumSetDetails.length === 0) {
        return { results: [] };
    }

    if (mode === 'minimumSet') {
        return { results: allMinimumSetDetails };
    }

    // 'efficient' mode logic
    const minPropagationTime = Math.min(...allMinimumSetDetails.map(r => r.propagationTime));
    const efficientResults = allMinimumSetDetails.filter(r => r.propagationTime === minPropagationTime);

    return { results: efficientResults };
}
