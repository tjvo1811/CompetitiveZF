import type { Graph, CalculationResult, ResultDetail, AnalysisMode, CompetitiveCalculationResult, CompetitiveResultDetail, GameState, NodeColor } from '../types';

function createNeighborsCache(graph: Graph): Map<string, Set<string>> {
    const neighborsCache = new Map<string, Set<string>>();
    for (const node of graph.nodes) {
        neighborsCache.set(node.id, new Set());
    }
    for (const { source, target } of graph.edges) {
        const sourceNeighbors = neighborsCache.get(source);
        const targetNeighbors = neighborsCache.get(target);
        sourceNeighbors?.add(target);
        targetNeighbors?.add(source);
    }
    return neighborsCache;
}

function getPropagationHistory(
    graph: Graph,
    initialSet: Set<string>,
    neighborsCache: Map<string, Set<string>>
): { coloredAll: boolean; history: string[][] } {
    if (graph.nodes.length === 0) {
        return { coloredAll: true, history: [[...initialSet]] };
    }
    let blackNodes = new Set(initialSet);
    const history: string[][] = [[...blackNodes]];

    if (blackNodes.size === graph.nodes.length) {
        return { coloredAll: true, history };
    }

    for (let step = 0; step < graph.nodes.length; step++) {
        const newlyForced = new Set<string>();
        for (const blackNode of blackNodes) {
            let onlyWhiteNeighbor: string | undefined;
            let whiteNeighborCount = 0;
            for (const neighbor of neighborsCache.get(blackNode) ?? []) {
                if (blackNodes.has(neighbor)) continue;
                onlyWhiteNeighbor = neighbor;
                whiteNeighborCount++;
                if (whiteNeighborCount > 1) break;
            }

            if (whiteNeighborCount === 1 && onlyWhiteNeighbor !== undefined) {
                newlyForced.add(onlyWhiteNeighbor);
            }
        }

        if (newlyForced.size === 0) {
            return { coloredAll: blackNodes.size === graph.nodes.length, history };
        }

        blackNodes = new Set(blackNodes);
        for (const nodeId of newlyForced) blackNodes.add(nodeId);
        history.push([...blackNodes]);

        if (blackNodes.size === graph.nodes.length) {
            return { coloredAll: true, history };
        }
    }

    return { coloredAll: blackNodes.size === graph.nodes.length, history };
}

function* getCombinations<T,>(arr: T[], k: number): Generator<T[]> {
    if (k < 0 || k > arr.length) return;

    const combination = new Array<T>(k);
    function* generate(depth: number, startIndex: number): Generator<T[]> {
        if (depth === k) {
            yield combination.slice();
            return;
        }

        const remaining = k - depth;
        for (let index = startIndex; index <= arr.length - remaining; index++) {
            combination[depth] = arr[index];
            yield* generate(depth + 1, index + 1);
        }
    }

    yield* generate(0, 0);
}

/**
 * Finds up to two sets for each propagation time up to a given upper bound.
 * For each time, it prioritizes the sets with the smallest size.
 */
function findFastPropagationSets(graph: Graph, upperBound: number): ResultDetail[] {
    const nodeIds = graph.nodes.map(n => n.id);
    const neighborsCache = createNeighborsCache(graph);
    const resultsByTime = new Map<number, ResultDetail[]>();

    for (let k = 1; k <= nodeIds.length; k++) {
        for (const combo of getCombinations(nodeIds, k)) {
            const { coloredAll, history } = getPropagationHistory(graph, new Set(combo), neighborsCache);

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

    const neighborsCache = createNeighborsCache(graph);
    const minimumZeroForcingSets: ResultDetail[] = [];

    for (let k = 1; k <= nodeIds.length; k++) {
        for (const combo of getCombinations(nodeIds, k)) {
            const { coloredAll, history } = getPropagationHistory(graph, new Set(combo), neighborsCache);
            if (coloredAll) {
                minimumZeroForcingSets.push({
                    set: combo,
                    propagationTime: history.length - 1,
                    history,
                });
            }
        }
        if (minimumZeroForcingSets.length > 0) {
            break;
        }
    }

    if (minimumZeroForcingSets.length === 0 && nodeIds.length > 0) {
        // This handles disconnected graphs where only the full set works.
        const { history } = getPropagationHistory(graph, new Set(nodeIds), neighborsCache);
        return [{ set: nodeIds, propagationTime: history.length - 1, history }];
    }

    return minimumZeroForcingSets;
}

type CompetitiveForceIndicators = { blue: boolean; red: boolean };
type CompetitiveForce = {
    forcer: string;
    target: string;
    color: 'blue' | 'red';
};

/**
 * Returns the unique target of an ordinary or purple-assisted legal force.
 * Under the ordinary rule, a forcer needs exactly one neighbor outside its own
 * color. Under the assisted rule, purple neighbors are treated as helpers, so
 * the forcer needs exactly one neighbor outside the union of its own color and
 * purple. A forcer can have at most one target across the two rules.
 */
function getCompetitiveForceTarget(
    forcer: string,
    color: 'blue' | 'red',
    currentGameState: GameState,
    neighborsCache: Map<string, Set<string>>
): string | undefined {
    let ordinaryTarget: string | undefined;
    let ordinaryTargetCount = 0;
    let assistedTarget: string | undefined;
    let assistedTargetCount = 0;

    for (const neighborId of neighborsCache.get(forcer) ?? []) {
        const neighborColor = currentGameState.get(neighborId);
        if (neighborColor !== color) {
            ordinaryTarget = neighborId;
            ordinaryTargetCount++;
        }
        if (neighborColor !== color && neighborColor !== 'purple') {
            assistedTarget = neighborId;
            assistedTargetCount++;
        }
    }

    if (ordinaryTargetCount === 1) return ordinaryTarget;
    return assistedTargetCount === 1 ? assistedTarget : undefined;
}

/**
 * Determines the red and blue force indicators from the coloring at the start
 * of a round. Reciprocal legal forces cancel before the indicators are recorded.
 * Multiple uncancelled forces of one color still produce a single indicator.
 */
function collectCompetitiveForceIndicators(
    currentGameState: GameState,
    neighborsCache: Map<string, Set<string>>
): Map<string, CompetitiveForceIndicators> {
    const forces: CompetitiveForce[] = [];
    const targetByForcer = new Map<string, string>();
    const forceIndicators = new Map<string, CompetitiveForceIndicators>();

    for (const [forcer, color] of currentGameState.entries()) {
        if (color !== 'blue' && color !== 'red') continue;

        const target = getCompetitiveForceTarget(forcer, color, currentGameState, neighborsCache);
        if (target === undefined) continue;

        forces.push({ forcer, target, color });
        targetByForcer.set(forcer, target);
    }

    for (const { forcer, target, color } of forces) {
        if (targetByForcer.get(target) === forcer) continue;

        const indicators = forceIndicators.get(target) ?? { blue: false, red: false };
        indicators[color] = true;
        forceIndicators.set(target, indicators);
    }

    return forceIndicators;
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
    let currentStateKey = stateKey(initialState);
    const seenStates = new Set([currentStateKey]);

    while (true) {
        const forceIndicators = collectCompetitiveForceIndicators(currentGameState, neighborsCache);

        if (forceIndicators.size === 0) {
            break;
        }

        const nextGameState = new Map(currentGameState);
        const targets = [...forceIndicators.keys()].sort((a, b) => a.localeCompare(b));

        for (const target of targets) {
            const { blue, red } = forceIndicators.get(target)!;
            let resolvedColor: NodeColor;

            if (red && !blue) {
                resolvedColor = 'red';
            } else if (blue && !red) {
                resolvedColor = 'blue';
            } else {
                const targetNeighbors = neighborsCache.get(target);
                let redNeighbors = 0;
                let blueNeighbors = 0;

                for (const neighbor of targetNeighbors ?? []) {
                    const neighborColor = currentGameState.get(neighbor);
                    if (neighborColor === 'red') redNeighbors += 1;
                    if (neighborColor === 'blue') blueNeighbors += 1;
                }

                resolvedColor = redNeighbors > blueNeighbors
                    ? 'red'
                    : blueNeighbors > redNeighbors
                        ? 'blue'
                        : 'purple';
            }

            nextGameState.set(target, resolvedColor);
        }

        const nextStateKey = stateKey(nextGameState);
        if (nextStateKey === currentStateKey) {
            break;
        }

        currentGameState = nextGameState;
        currentStateKey = nextStateKey;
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
                const setB = new Set(setB_nodes);
                if (!setA_nodes.some(nodeId => setB.has(nodeId))) {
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

    const normalizedBlue = [...new Set(setBlue)].sort();
    const normalizedRed = [...new Set(setRed)].sort();

    const invalidBlueNodes = normalizedBlue.filter(nodeId => !nodeIds.has(nodeId));
    const invalidRedNodes = normalizedRed.filter(nodeId => !nodeIds.has(nodeId));
    if (invalidBlueNodes.length > 0 || invalidRedNodes.length > 0) {
        throw new Error("Manual sets contain node IDs that are not present in the current graph.");
    }

    const redNodes = new Set(normalizedRed);
    const intersection = normalizedBlue.filter(nodeId => redNodes.has(nodeId));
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
