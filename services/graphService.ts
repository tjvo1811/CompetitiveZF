import type { Graph, CalculationResult, ResultDetail, AnalysisMode, CompetitiveCalculationResult, CompetitiveResultDetail, GameState, NodeColor, GamePath } from '../types';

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

// Helper function to get all possible moves for a player in a given game state
export function getAllPossibleMoves(playerColor: NodeColor, currentGameState: GameState, graph: Graph, neighborsCache: Map<string, Set<string>>): Array<{ nextState: GameState, reason: string, move: string }> {
    // Step 1: Find all potential zero-forcing targets
    // Zero-forcing rule: A node can force a neighbor if ALL neighbors except one are colored
    // The target can be uncolored or opponent-colored
    
    const candidates: Array<{forcer: string, target: string}> = [];
    
    for (const [nodeId, color] of currentGameState.entries()) {
        if (color !== playerColor) continue;
        
        const neighbors = neighborsCache.get(nodeId)!;
        const neighborList = [...neighbors];
        
        // Count neighbors by type
        let uncoloredCount = 0;
        let sameColorCount = 0;
        let opponentColorCount = 0;
        let uncoloredTarget: string | null = null;
        let opponentTarget: string | null = null;
        
        for (const neighborId of neighborList) {
            const neighborColor = currentGameState.get(neighborId);
            if (neighborColor === undefined) {
                uncoloredCount++;
                uncoloredTarget = neighborId;
            } else if (neighborColor === playerColor) {
                sameColorCount++;
            } else {
                opponentColorCount++;
                opponentTarget = neighborId;
            }
        }
        
        // Zero-forcing: exactly one non-same-color neighbor (uncolored or opponent)
        // All other neighbors must be the same color (colored)
        const nonSameColorCount = uncoloredCount + opponentColorCount;
        
        if (nonSameColorCount === 1) {
            // Determine the target (prefer uncolored if both exist, but should only be one)
            const target = uncoloredTarget || opponentTarget;
            if (target) {
                candidates.push({ forcer: nodeId, target });
            }
        }
    }
    
    // Sort candidates by target ID for deterministic behavior
    candidates.sort((a, b) => a.target.localeCompare(b.target));
    
    const validMoves: Array<{ nextState: GameState, reason: string, move: string }> = [];
    
    // Step 2: Try each candidate, majority vote gates success
    for (const { forcer, target } of candidates) {
        const targetNeighbors = neighborsCache.get(target)!;
        let playerNeighbors = 0;
        let opponentNeighbors = 0;
        
        for (const neighborId of targetNeighbors) {
            const neighborColor = currentGameState.get(neighborId);
            if (neighborColor === playerColor) playerNeighbors++;
            else if (neighborColor !== undefined) opponentNeighbors++;
        }
        
        // Majority vote with tie-breaking rules
        const targetCurrentColor = currentGameState.get(target); // undefined if uncolored
        const isTie = playerNeighbors === opponentNeighbors;

        // Success conditions:
        // 1. Strict majority: playerNeighbors > opponentNeighbors
        // 2. Tie on uncolored node: first come first serve (attacker wins)
        const hasStrictMajority = playerNeighbors > opponentNeighbors;
        const tieOnUncolored = isTie && targetCurrentColor === undefined;

        if (hasStrictMajority || tieOnUncolored) {
            const nextGameState = new Map(currentGameState);
            nextGameState.set(target, playerColor);
            validMoves.push({ 
                nextState: nextGameState, 
                reason: `Force by ${forcer} (${playerNeighbors} vs ${opponentNeighbors}${isTie ? ', tie-Loss' : ''})`,
                move: `${playerColor} forces ${target} via ${forcer}`
            });
        }
        // Tie on opponent-colored node: defender wins (status quo preserved)
        // Or opponent has majority: force blocked, try next candidate
    }
    
    // If no valid moves, return a "pass" move (no change)
    if (validMoves.length === 0) {
        validMoves.push({
            nextState: new Map(currentGameState),
            reason: 'No valid moves available',
            move: `${playerColor} passes (no moves available)`
        });
    }
    
    return validMoves;
}

// Helper function for a single turn in the competitive simulation (kept for backward compatibility)
function takeTurn(playerColor: NodeColor, currentGameState: GameState, graph: Graph, neighborsCache: Map<string, Set<string>>): { nextState: GameState, reason: string } | null {
    const moves = getAllPossibleMoves(playerColor, currentGameState, graph, neighborsCache);
    if (moves.length === 0 || (moves.length === 1 && moves[0].move.includes('passes'))) {
        return null;
    }
    // Return first valid move (original behavior)
    return { nextState: moves[0].nextState, reason: moves[0].reason };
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

    // Sequential turn tracking: Red goes first (turn 1), Blue second (turn 2), etc.
    let currentPlayer: NodeColor = 'red';
    const maxTurns = (graph.nodes.length + 2) * 2; // Individual turns, not pairs
    
    // Track consecutive blocked turns for stalemate detection
    let consecutiveBlockedTurns = 0;

    for (let turn = 0; turn < maxTurns; turn++) {
        const result = takeTurn(currentPlayer, currentGameState, graph, neighborsCache);
        
        if (result) {
            currentGameState = result.nextState;
            consecutiveBlockedTurns = 0; // Reset on successful force
        } else {
            consecutiveBlockedTurns++;
        }
        
        // Always push state (even if no change happened)
        history.push(new Map(currentGameState));
        
        // Check termination: all nodes colored
        const isFull = !graph.nodes.some(node => !currentGameState.has(node.id));
        
        // Stalemate: both players blocked in consecutive turns (2 turns with no change)
        const isStalemate = consecutiveBlockedTurns >= 2;
        
        if (isFull || isStalemate) {
            // Fair Play Rule: Ensure Blue gets a final turn if Red had the last turn
            // Turn count after initial: history.length - 1
            // Odd turn count means Red had last turn (turns: R, B, R, B, R = 5 turns, Red last)
            const turnCount = history.length - 1;
            const redHadLastTurn = turnCount % 2 === 1;
            
            if (redHadLastTurn) {
                // Add a pass state for Blue to balance
                history.push(new Map(currentGameState));
            }
            break;
        }
        
        // Alternate player for next turn
        currentPlayer = currentPlayer === 'red' ? 'blue' : 'red';
    }

    return history;
}

// Recursively explore all possible game paths
function exploreAllGamePaths(
    graph: Graph,
    initialBlue: string[],
    initialRed: string[],
    maxDepth: number = 100
): GamePath[] {
    const initialState: GameState = new Map();
    initialBlue.forEach(id => initialState.set(id, 'blue'));
    initialRed.forEach(id => initialState.set(id, 'red'));

    // Pre-calculate neighbors for performance
    const neighborsCache = new Map<string, Set<string>>();
    graph.nodes.forEach(node => {
        neighborsCache.set(node.id, getNeighbors(graph, node.id));
    });

    const allPaths: GamePath[] = [];
    let pathCounter = 1;

    // Helper function to check if game is over
    const isGameOver = (state: GameState): boolean => {
        const isFull = !graph.nodes.some(node => !state.has(node.id));
        return isFull;
    };

    // Recursive function to explore paths
    const explorePath = (
        currentState: GameState,
        history: GameState[],
        choices: Array<{ step: number; move: string; reason: string }>,
        currentPlayer: NodeColor,
        depth: number,
        consecutiveBlockedTurns: number
    ): void => {
        // Base cases: prevent infinite recursion
        if (depth >= maxDepth) {
            // Create path with current history (already includes current state)
            allPaths.push({
                pathId: `Path ${pathCounter++}`,
                history: [...history],
                choices: [...choices]
            });
            return;
        }

        // Check if game is over
        const gameOver = isGameOver(currentState);
        const isStalemate = consecutiveBlockedTurns >= 2;

        if (gameOver || isStalemate) {
            // Fair Play Rule: Ensure Blue gets a final turn if Red had the last turn
            let finalHistory = [...history];
            const turnCount = finalHistory.length - 1;
            const redHadLastTurn = turnCount % 2 === 1;
            
            if (redHadLastTurn && gameOver) {
                finalHistory.push(new Map(currentState));
            }

            allPaths.push({
                pathId: `Path ${pathCounter++}`,
                history: finalHistory,
                choices: [...choices]
            });
            return;
        }

        // Get all possible moves for current player
        const moves = getAllPossibleMoves(currentPlayer, currentState, graph, neighborsCache);
        
        // Filter out "pass" moves if there are actual moves available
        const actualMoves = moves.filter(m => !m.move.includes('passes'));
        const hasActualMoves = actualMoves.length > 0;

        if (hasActualMoves) {
            // Explore each possible move
            for (const move of actualMoves) {
                const newHistory = [...history, new Map(move.nextState)];
                const newChoices = [...choices, {
                    step: depth,
                    move: move.move,
                    reason: move.reason
                }];
                
                const nextPlayer: NodeColor = currentPlayer === 'red' ? 'blue' : 'red';
                explorePath(
                    move.nextState,
                    newHistory,
                    newChoices,
                    nextPlayer,
                    depth + 1,
                    0 // Reset consecutive blocked turns on successful move
                );
            }
        } else {
            // No moves available - pass turn
            const newHistory = [...history, new Map(currentState)];
            const newChoices = [...choices, {
                step: depth,
                move: `${currentPlayer} passes (no moves available)`,
                reason: 'No valid moves available'
            }];
            
            const nextPlayer: NodeColor = currentPlayer === 'red' ? 'blue' : 'red';
            explorePath(
                currentState, // State doesn't change on pass
                newHistory,
                newChoices,
                nextPlayer,
                depth + 1,
                consecutiveBlockedTurns + 1
            );
        }
    };

    // Start exploration with Red going first
    explorePath(
        initialState,
        [new Map(initialState)],
        [],
        'red',
        0,
        0
    );

    return allPaths;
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
                    const allPaths1 = exploreAllGamePaths(graph, sortedA, sortedB);
                    const history1 = allPaths1.length > 0 ? allPaths1[0].history : runCompetitiveSimulation(graph, sortedA, sortedB);
                    pairs.push({ 
                        setBlue: sortedA, 
                        setRed: sortedB, 
                        history: history1,
                        allPaths: allPaths1.length > 0 ? allPaths1 : [{
                            pathId: 'Path 1',
                            history: history1,
                            choices: []
                        }]
                    });

                    // Variation 2 (opposite): B is Blue, A is Red
                    const allPaths2 = exploreAllGamePaths(graph, sortedB, sortedA);
                    const history2 = allPaths2.length > 0 ? allPaths2[0].history : runCompetitiveSimulation(graph, sortedB, sortedA);
                    pairs.push({ 
                        setBlue: sortedB, 
                        setRed: sortedA, 
                        history: history2,
                        allPaths: allPaths2.length > 0 ? allPaths2 : [{
                            pathId: 'Path 1',
                            history: history2,
                            choices: []
                        }]
                    });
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