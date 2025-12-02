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
                    const currentResult: ResultDetail = { set: combo, propagationTime, history };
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

function findEfficientSets(graph: Graph): string[][] {
    const allMinimumSetDetails = findMinimumSetDetails(graph);
    if (allMinimumSetDetails.length === 0) {
        return [];
    }
    const minPropagationTime = Math.min(...allMinimumSetDetails.map(r => r.propagationTime));
    return allMinimumSetDetails
        .filter(r => r.propagationTime === minPropagationTime)
        .map(r => r.set);
}

// Helper function for a single turn in the competitive simulation
function takeTurn(playerColor: NodeColor, currentGameState: GameState, graph: Graph, neighborsCache: Map<string, Set<string>>): { nextState: GameState, reason: string } | null {
    // Phase 1: Find classic zero-forcing moves on uncolored nodes
    const forcingMoves = new Map<string, NodeColor>();
    const forcingReasons = new Map<string, string>();

    const potentialForcers = [...currentGameState.entries()]
        .filter(([, color]) => color === playerColor)
        .map(([nodeId]) => nodeId);

    for (const forcerId of potentialForcers) {
        const neighbors = neighborsCache.get(forcerId)!;

        // A classic force requires all colored neighbors to be the player's color.
        const coloredNeighbors = [...neighbors].filter(n => currentGameState.has(n));
        const hasOpponentNeighbor = coloredNeighbors.some(n => currentGameState.get(n) !== playerColor);
        if (hasOpponentNeighbor) {
            continue; // This node cannot perform a classic force.
        }

        const uncoloredNeighbors = [...neighbors].filter(n => !currentGameState.has(n));
        if (uncoloredNeighbors.length === 1) {
            const targetId = uncoloredNeighbors[0];
            if (!forcingMoves.has(targetId)) {
                forcingMoves.set(targetId, playerColor);
                forcingReasons.set(targetId, `Force by ${forcerId}`);
            }
        }
    }

    // PRIORITY: If any forcing moves are available, execute one of them.
    // Zero Forcing takes precedence over Majority Vote.
    if (forcingMoves.size > 0) {
        const sortedTargets = [...forcingMoves.keys()].sort();
        const nodeToChange = sortedTargets[0];
        const newColor = forcingMoves.get(nodeToChange)!;
        const reason = forcingReasons.get(nodeToChange)!;

        const nextGameState = new Map(currentGameState);
        nextGameState.set(nodeToChange, newColor);
        return { nextState: nextGameState, reason };
    }

    // Phase 2: Find majority vote moves
    const majorityMoves = new Map<string, NodeColor>();
    const majorityReasons = new Map<string, string>();

    const allNodeIds = graph.nodes.map(n => n.id);
    for (const targetId of allNodeIds) {
        const targetColor = currentGameState.get(targetId);

        if (targetColor === playerColor || forcingMoves.has(targetId)) {
            continue;
        }

        const neighbors = neighborsCache.get(targetId)!;
        let blueNeighbors = 0;
        let redNeighbors = 0;
        for (const neighborId of neighbors) {
            const neighborColor = currentGameState.get(neighborId);
            if (neighborColor === 'blue') blueNeighbors++;
            else if (neighborColor === 'red') redNeighbors++;
        }

        let determinedColor: NodeColor | null = null;

        if (targetColor === undefined) { // Case A: Target is uncolored
            if (blueNeighbors > redNeighbors) {
                determinedColor = 'blue';
            } else if (redNeighbors > blueNeighbors) {
                determinedColor = 'red';
            }
        } else { // Case B: Target is opponent's color
            if (playerColor === 'blue' && blueNeighbors > redNeighbors) {
                determinedColor = 'blue';
            } else if (playerColor === 'red' && redNeighbors > blueNeighbors) {
                determinedColor = 'red';
            }
        }

        if (determinedColor === playerColor && determinedColor !== targetColor) {
            majorityMoves.set(targetId, determinedColor);
            majorityReasons.set(targetId, `Majority Vote (${redNeighbors} vs ${blueNeighbors})`);
        }
    }

    if (majorityMoves.size > 0) {
        // Deterministic choice: sort targets by ID and pick the first
        const sortedTargets = [...majorityMoves.keys()].sort();
        const nodeToChange = sortedTargets[0];
        const newColor = majorityMoves.get(nodeToChange)!;
        const reason = majorityReasons.get(nodeToChange)!;

        const nextGameState = new Map(currentGameState);
        nextGameState.set(nodeToChange, newColor);
        return { nextState: nextGameState, reason };
    }

    return null;
}

function runCompetitiveSimulation(graph: Graph, initialBlue: string[], initialRed: string[]): GameState[] {
    const history: GameState[] = [];
    const initialState: GameState = new Map();
    initialBlue.forEach(id => initialState.set(id, 'blue'));
    initialRed.forEach(id => initialState.set(id, 'red'));
    history.push(new Map(initialState));

    let currentGameState = initialState;

    // Pre-calculate neighbors for performance
    const neighborsCache = new Map<string, Set<string>>();
    graph.nodes.forEach(node => {
        neighborsCache.set(node.id, getNeighbors(graph, node.id));
    });

    // Max pairs of turns to prevent infinite loops. A turn pair is (Red, Blue).
    const maxTurnPairs = graph.nodes.length + 2;

    for (let i = 0; i < maxTurnPairs; i++) {
        let redMoved = false;
        let blueMoved = false;

        // --- RED'S TURN ---
        const redResult = takeTurn('red', currentGameState, graph, neighborsCache);
        if (redResult) {
            currentGameState = redResult.nextState;
            history.push(new Map(currentGameState));
            redMoved = true;
        }

        // --- BLUE'S TURN ---
        const blueResult = takeTurn('blue', currentGameState, graph, neighborsCache);
        if (blueResult) {
            currentGameState = blueResult.nextState;
            history.push(new Map(currentGameState));
            blueMoved = true;
        }

        // --- Check for termination conditions AFTER both turns ---
        const isStalemate = !redMoved && !blueMoved;
        const isFull = !graph.nodes.some(node => !currentGameState.has(node.id));

        if (isStalemate || isFull) {
            // Fair Play Rule: Ensure Blue always gets a final turn if Red moved.
            // The number of moves is the number of states after the initial state.
            const totalMoves = history.length - 1;
            const redMoves = Math.ceil(totalMoves / 2.0);
            const blueMoves = Math.floor(totalMoves / 2.0);

            if (redMoves > blueMoves) {
                // Blue is one turn short, so add a "pass" state to balance the history.
                history.push(new Map(currentGameState));
            }
            break;
        }
    }

    return history;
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

                    // Variation 1: A is Blue, B is Red
                    const history1 = runCompetitiveSimulation(graph, sortedA, sortedB);
                    pairs.push({ setBlue: sortedA, setRed: sortedB, history: history1 });

                    // Variation 2 (opposite): B is Blue, A is Red
                    const history2 = runCompetitiveSimulation(graph, sortedB, sortedA);
                    pairs.push({ setBlue: sortedB, setRed: sortedA, history: history2 });
                }
            }
        }
        return pairs;
    };

    // 1. Try with efficient sets (fastest propagation time)
    const minPropagationTime = Math.min(...allMinimumSetDetails.map(r => r.propagationTime));
    const efficientSets = allMinimumSetDetails
        .filter(r => r.propagationTime === minPropagationTime)
        .map(r => r.set);

    let disjointPairs = findPairs(efficientSets);

    // 2. Fallback: If no disjoint pairs found among efficient sets, try all minimum sets
    if (disjointPairs.length === 0) {
        const allMinimumSets = allMinimumSetDetails.map(r => r.set);
        // Optimization: Avoid re-checking pairs we already checked? 
        // For simplicity and robustness, just check all. The number of minimum sets is usually small.
        disjointPairs = findPairs(allMinimumSets);
    }

    return { results: disjointPairs };
}


export function analyzeZeroForcing(graph: Graph, mode: Omit<AnalysisMode, 'competitive'>): CalculationResult {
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