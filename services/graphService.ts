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

type PropagationRun = {
    coloredAll: boolean;
    propagationTime: number;
    history?: string[][];
};

function runStandardPropagation(
    graph: Graph,
    initialSet: Iterable<string>,
    neighborsCache: Map<string, Set<string>>,
    recordHistory: boolean
): PropagationRun {
    const blackNodes = new Set(initialSet);
    const history = recordHistory ? [[...blackNodes]] : undefined;

    if (blackNodes.size === graph.nodes.length) {
        return { coloredAll: true, propagationTime: 0, history };
    }

    for (let step = 1; step <= graph.nodes.length; step++) {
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
            return { coloredAll: false, propagationTime: step - 1, history };
        }

        for (const nodeId of newlyForced) blackNodes.add(nodeId);
        history?.push([...blackNodes]);

        if (blackNodes.size === graph.nodes.length) {
            return { coloredAll: true, propagationTime: step, history };
        }
    }

    return { coloredAll: false, propagationTime: graph.nodes.length, history };
}

function getPropagationHistory(
    graph: Graph,
    initialSet: Iterable<string>,
    neighborsCache: Map<string, Set<string>>
): { coloredAll: boolean; history: string[][] } {
    const result = runStandardPropagation(graph, initialSet, neighborsCache, true);
    return { coloredAll: result.coloredAll, history: result.history! };
}

/**
 * Evaluates a candidate without allocating the cumulative history used by the UI.
 * Exhaustive searches discard almost every candidate, so keeping this hot path
 * summary-only avoids repeated full-set copies and history snapshots.
 */
function getPropagationSummary(
    graph: Graph,
    initialSet: Iterable<string>,
    neighborsCache: Map<string, Set<string>>
): { coloredAll: boolean; propagationTime: number } {
    const { coloredAll, propagationTime } = runStandardPropagation(
        graph,
        initialSet,
        neighborsCache,
        false
    );
    return { coloredAll, propagationTime };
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
function findFastPropagationSets(
    graph: Graph,
    upperBound: number,
    minimumSetDetails: ResultDetail[],
    neighborsCache: Map<string, Set<string>>
): ResultDetail[] {
    const nodeIds = graph.nodes.map(n => n.id);
    const resultsByTime = new Map<number, ResultDetail[]>();
    const minimumSetSize = minimumSetDetails[0]?.set.length ?? 0;

    // Minimum sets were already evaluated to establish the upper bound. Seed
    // those results instead of repeating their subset search and propagation.
    for (const detail of minimumSetDetails) {
        if (detail.propagationTime < 1 || detail.propagationTime > upperBound) continue;
        const existingResults = resultsByTime.get(detail.propagationTime) ?? [];
        if (existingResults.length < 2) {
            existingResults.push(detail);
            resultsByTime.set(detail.propagationTime, existingResults);
        }
    }

    const unresolvedTimes = new Set<number>();
    for (let time = 1; time <= upperBound; time++) {
        if ((resultsByTime.get(time)?.length ?? 0) < 2) unresolvedTimes.add(time);
    }

    for (let k = minimumSetSize + 1; k < nodeIds.length && unresolvedTimes.size > 0; k++) {
        // A t-step propagation needs at least t initially white vertices: every
        // recorded round colors at least one new vertex. Once k > n - t, that
        // time is impossible for this and all larger starter sets.
        for (const time of unresolvedTimes) {
            if (time > nodeIds.length - k) unresolvedTimes.delete(time);
        }
        if (unresolvedTimes.size === 0) break;

        for (const combo of getCombinations(nodeIds, k)) {
            const summary = getPropagationSummary(graph, combo, neighborsCache);
            if (!summary.coloredAll || !unresolvedTimes.has(summary.propagationTime)) continue;

            const { history } = getPropagationHistory(graph, combo, neighborsCache);
            const existingResults = resultsByTime.get(summary.propagationTime) ?? [];
            existingResults.push({
                set: combo,
                propagationTime: summary.propagationTime,
                history,
            });
            resultsByTime.set(summary.propagationTime, existingResults);

            if (existingResults.length === 2) {
                unresolvedTimes.delete(summary.propagationTime);
                if (unresolvedTimes.size === 0) break;
            }
        }
    }

    const allResults: ResultDetail[] = [];
    for (let time = 1; time <= upperBound; time++) {
        const setsForTime = resultsByTime.get(time);
        if (setsForTime) allResults.push(...setsForTime);
    }

    return allResults;
}

type MinimumSetSummary = Pick<ResultDetail, 'set' | 'propagationTime'>;

function findMinimumSetSummariesExhaustive(
    graph: Graph,
    neighborsCache: Map<string, Set<string>>
): MinimumSetSummary[] {
    const nodeIds = graph.nodes.map(n => n.id);
    if (nodeIds.length === 0) return [];

    for (let k = 1; k <= nodeIds.length; k++) {
        const minimumSets: MinimumSetSummary[] = [];
        for (const combo of getCombinations(nodeIds, k)) {
            const summary = getPropagationSummary(graph, combo, neighborsCache);
            if (summary.coloredAll) {
                minimumSets.push({ set: combo, propagationTime: summary.propagationTime });
            }
        }
        if (minimumSets.length > 0) return minimumSets;
    }

    // Preserve the historical fallback for malformed Graph values (for a valid
    // graph, the full vertex set always succeeds).
    const { history } = getPropagationHistory(graph, nodeIds, neighborsCache);
    return [{ set: nodeIds, propagationTime: history.length - 1 }];
}

function findConnectedComponents(
    nodeIds: string[],
    neighborsCache: Map<string, Set<string>>
): string[][] {
    const visited = new Set<string>();
    const components: string[][] = [];

    for (const startNode of nodeIds) {
        if (visited.has(startNode)) continue;

        const componentNodes = new Set<string>();
        const pending = [startNode];
        visited.add(startNode);

        while (pending.length > 0) {
            const nodeId = pending.pop()!;
            componentNodes.add(nodeId);
            for (const neighbor of neighborsCache.get(nodeId) ?? []) {
                if (visited.has(neighbor)) continue;
                visited.add(neighbor);
                pending.push(neighbor);
            }
        }

        // Preserve the original graph order used by exhaustive combinations.
        components.push(nodeIds.filter(nodeId => componentNodes.has(nodeId)));
    }

    return components;
}

function findMinimumSetSummaries(
    graph: Graph,
    neighborsCache: Map<string, Set<string>>
): MinimumSetSummary[] {
    const nodeIds = graph.nodes.map(node => node.id);
    if (nodeIds.length === 0) return [];

    const knownNodeIds = new Set(nodeIds);
    const isWellFormedGraph = knownNodeIds.size === nodeIds.length && graph.edges.every(
        edge => knownNodeIds.has(edge.source) && knownNodeIds.has(edge.target)
    );
    if (!isWellFormedGraph) {
        return findMinimumSetSummariesExhaustive(graph, neighborsCache);
    }

    const components = findConnectedComponents(nodeIds, neighborsCache);
    if (components.length <= 1) {
        return findMinimumSetSummariesExhaustive(graph, neighborsCache);
    }

    const componentMinimumSets = components.map(componentNodeIds => {
        const componentNodeSet = new Set(componentNodeIds);
        const componentGraph: Graph = {
            nodes: graph.nodes.filter(node => componentNodeSet.has(node.id)),
            edges: graph.edges.filter(edge =>
                componentNodeSet.has(edge.source) && componentNodeSet.has(edge.target)
            ),
        };
        const componentNeighbors = createNeighborsCache(componentGraph);
        return findMinimumSetSummariesExhaustive(componentGraph, componentNeighbors);
    });

    let combinedSets: string[][] = [[]];
    for (const componentSets of componentMinimumSets) {
        const nextCombinedSets: string[][] = [];
        for (const existingSet of combinedSets) {
            for (const componentSet of componentSets) {
                nextCombinedSets.push([...existingSet, ...componentSet.set]);
            }
        }
        combinedSets = nextCombinedSets;
    }

    const nodeOrder = new Map(nodeIds.map((nodeId, index) => [nodeId, index] as const));
    for (const set of combinedSets) {
        set.sort((first, second) => nodeOrder.get(first)! - nodeOrder.get(second)!);
    }
    combinedSets.sort((first, second) => {
        for (let index = 0; index < first.length; index++) {
            const difference = nodeOrder.get(first[index])! - nodeOrder.get(second[index])!;
            if (difference !== 0) return difference;
        }
        return first.length - second.length;
    });

    return combinedSets.map(set => {
        const { propagationTime } = getPropagationSummary(graph, set, neighborsCache);
        return { set, propagationTime };
    });
}

/**
 * Finds all zero forcing sets of the minimum possible size (the zero forcing number).
 */
function findMinimumSetDetails(
    graph: Graph,
    neighborsCache: Map<string, Set<string>> = createNeighborsCache(graph)
): ResultDetail[] {
    return findMinimumSetSummaries(graph, neighborsCache).map(({ set, propagationTime }) => {
        const { history } = getPropagationHistory(graph, set, neighborsCache);
        return { set, propagationTime, history };
    });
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
type CompetitiveSimulationContext = {
    neighborsCache: Map<string, Set<string>>;
    orderedNodeIds: string[];
};

function createCompetitiveSimulationContext(graph: Graph): CompetitiveSimulationContext {
    return {
        neighborsCache: createNeighborsCache(graph),
        orderedNodeIds: graph.nodes.map(node => node.id).sort((a, b) => a.localeCompare(b)),
    };
}

function runCompetitiveSimulationWithContext(
    graph: Graph,
    initialBlue: string[],
    initialRed: string[],
    context: CompetitiveSimulationContext
): GameState[] {
    const history: GameState[] = [];
    const initialState: GameState = new Map();
    initialBlue.forEach(id => initialState.set(id, 'blue'));
    initialRed.forEach(id => initialState.set(id, 'red'));
    history.push(initialState);

    if (graph.nodes.length === 0) {
        return history;
    }

    if (graph.nodes.every(node => initialState.has(node.id))) {
        return history;
    }

    let currentGameState = initialState;
    const stateKey = (state: GameState) => context.orderedNodeIds
        .map(nodeId => state.get(nodeId) ?? 'white')
        .join('|');
    let currentStateKey = stateKey(initialState);
    const seenStates = new Set([currentStateKey]);

    while (true) {
        const forceIndicators = collectCompetitiveForceIndicators(currentGameState, context.neighborsCache);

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
                const targetNeighbors = context.neighborsCache.get(target);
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
        history.push(currentGameState);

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

export function runCompetitiveSimulation(graph: Graph, initialBlue: string[], initialRed: string[]): GameState[] {
    return runCompetitiveSimulationWithContext(
        graph,
        initialBlue,
        initialRed,
        createCompetitiveSimulationContext(graph)
    );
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
    simulationRunner: (graph: Graph, initialBlue: string[], initialRed: string[]) => GameState[]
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
    const simulationContext = createCompetitiveSimulationContext(graph);
    const allMinimumSets = findMinimumSetSummaries(graph, simulationContext.neighborsCache);

    if (allMinimumSets.length < 2) {
        return { results: [] };
    }

    const minimumSetSize = allMinimumSets[0].set.length;
    if (minimumSetSize * 2 > graph.nodes.length) {
        return { results: [] };
    }

    const preparedSets = allMinimumSets.map(({ set }) => {
        const sorted = [...set].sort();
        return {
            sorted,
            members: new Set(sorted),
            signature: JSON.stringify(sorted),
        };
    });
    const simulationRunner = (_graph: Graph, initialBlue: string[], initialRed: string[]) =>
        runCompetitiveSimulationWithContext(graph, initialBlue, initialRed, simulationContext);
    const pairs: CompetitiveResultDetail[] = [];
    const addOrientedPair = (firstIndex: number, secondIndex: number) => {
        const first = preparedSets[firstIndex].sorted;
        const second = preparedSets[secondIndex].sorted;
        pairs.push(createCompetitiveResultDetail(graph, first, second, simulationRunner));
        pairs.push(createCompetitiveResultDetail(graph, second, first, simulationRunner));
    };

    if (minimumSetSize * 2 === graph.nodes.length) {
        // Equal-size disjoint sets must be complements. Indexing them avoids the
        // quadratic pair scan common in disconnected matching graphs.
        const indexBySignature = new Map(
            preparedSets.map((set, index) => [set.signature, index] as const)
        );
        const sortedNodeIds = graph.nodes.map(node => node.id).sort();

        for (let index = 0; index < preparedSets.length; index++) {
            const complement = sortedNodeIds.filter(nodeId => !preparedSets[index].members.has(nodeId));
            const complementIndex = indexBySignature.get(JSON.stringify(complement));
            if (complementIndex !== undefined && complementIndex > index) {
                addOrientedPair(index, complementIndex);
            }
        }
    } else {
        for (let firstIndex = 0; firstIndex < preparedSets.length; firstIndex++) {
            for (let secondIndex = firstIndex + 1; secondIndex < preparedSets.length; secondIndex++) {
                const first = preparedSets[firstIndex];
                const second = preparedSets[secondIndex];
                if (!first.sorted.some(nodeId => second.members.has(nodeId))) {
                    addOrientedPair(firstIndex, secondIndex);
                }
            }
        }
    }

    return { results: pairs };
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

    const neighborsCache = createNeighborsCache(graph);

    if (mode === 'minimumTime') {
        const minimumSetDetails = findMinimumSetDetails(graph, neighborsCache);
        if (minimumSetDetails.length === 0) return { results: [] };

        const minTimeOfMinimumSet = Math.min(...minimumSetDetails.map(r => r.propagationTime));
        const upperBound = minTimeOfMinimumSet;

        if (upperBound < 1) {
            return { results: [] };
        }

        const results = findFastPropagationSets(graph, upperBound, minimumSetDetails, neighborsCache);
        return { results };
    }

    const allMinimumSetDetails = findMinimumSetDetails(graph, neighborsCache);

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
