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
// Revised model: Zero forcing rule + majority vote gatekeeper
function takeTurn(playerColor: NodeColor, currentGameState: GameState, graph: Graph, neighborsCache: Map<string, Set<string>>): { nextState: GameState, reason: string, skipped: boolean } {
    // Step 1: Find all nodes that can force (exactly 1 non-same-color neighbor)
    // Target can be uncolored OR opponent-colored
    const forcingCandidates: { forcerId: string, targetId: string }[] = [];
    
    const playerNodes = [...currentGameState.entries()]
        .filter(([, color]) => color === playerColor)
        .map(([nodeId]) => nodeId);
    
    for (const forcerId of playerNodes) {
        const neighbors = neighborsCache.get(forcerId)!;
        const nonSameColorNeighbors = [...neighbors].filter(n => 
            currentGameState.get(n) !== playerColor
        );
        
        // Can force if exactly one non-same-color neighbor
        if (nonSameColorNeighbors.length === 1) {
            forcingCandidates.push({ forcerId, targetId: nonSameColorNeighbors[0] });
        }
    }
    
    // Step 2: Select target deterministically (sort by target ID, pick first)
    if (forcingCandidates.length === 0) {
        // No forcing possible - turn skipped
        return { nextState: currentGameState, reason: 'No valid force', skipped: true };
    }
    
    forcingCandidates.sort((a, b) => a.targetId.localeCompare(b.targetId));
    const { forcerId, targetId } = forcingCandidates[0];
    
    // Step 3: Majority vote - count target's colored neighbors
    const targetNeighbors = neighborsCache.get(targetId)!;
    let blueCount = 0, redCount = 0;
    for (const neighborId of targetNeighbors) {
        const color = currentGameState.get(neighborId);
        if (color === 'blue') blueCount++;
        else if (color === 'red') redCount++;
    }
    
    const playerCount = playerColor === 'blue' ? blueCount : redCount;
    const opponentCount = playerColor === 'blue' ? redCount : blueCount;
    
    // Step 4: Check if force succeeds (player must have strict majority)
    if (playerCount > opponentCount) {
        // Force succeeds
        const nextState = new Map(currentGameState);
        nextState.set(targetId, playerColor);
        return { 
            nextState, 
            reason: `Force by ${forcerId} → ${targetId} (${playerCount} vs ${opponentCount})`,
            skipped: false 
        };
    } else {
        // Force fails (opponent majority or tie)
        return { 
            nextState: currentGameState, 
            reason: `Force failed: ${forcerId} → ${targetId} (${playerCount} vs ${opponentCount})`,
            skipped: true 
        };
    }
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

    let redTurns = 0, blueTurns = 0;
    const maxTurns = graph.nodes.length * 2 + 4; // Safety limit to prevent infinite loops

    while (redTurns + blueTurns < maxTurns) {
        // Check if fully colored before each turn
        const isFullyColored = graph.nodes.every(n => currentGameState.has(n.id));
        
        if (isFullyColored) {
            // Ensure equal turns - if red has taken more turns, blue gets a final turn
            if (redTurns > blueTurns) {
                const blueResult = takeTurn('blue', currentGameState, graph, neighborsCache);
                blueTurns++;
                if (!blueResult.skipped) {
                    currentGameState = blueResult.nextState;
                }
                history.push(new Map(currentGameState));
            }
            break;
        }

        // --- RED'S TURN ---
        const redResult = takeTurn('red', currentGameState, graph, neighborsCache);
        redTurns++;
        if (!redResult.skipped) {
            currentGameState = redResult.nextState;
            history.push(new Map(currentGameState));
        }

        // Check again after Red's turn
        const isFullAfterRed = graph.nodes.every(n => currentGameState.has(n.id));
        if (isFullAfterRed) {
            // Blue gets final turn for fairness
            const blueResult = takeTurn('blue', currentGameState, graph, neighborsCache);
            blueTurns++;
            if (!blueResult.skipped) {
                currentGameState = blueResult.nextState;
            }
            history.push(new Map(currentGameState));
            break;
        }

        // --- BLUE'S TURN ---
        const blueResult = takeTurn('blue', currentGameState, graph, neighborsCache);
        blueTurns++;
        if (!blueResult.skipped) {
            currentGameState = blueResult.nextState;
            history.push(new Map(currentGameState));
        }

        // Check for stalemate: both players skipped (no forcing moves possible for either)
        if (redResult.skipped && blueResult.skipped) {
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