import type { Graph, CalculationResult, ResultDetail, AnalysisMode, CompetitiveCalculationResult, CompetitiveResultDetail, GameState, NodeColor } from '../types';

type ActiveCompetitiveColor = Exclude<NodeColor, 'purple'>;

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

function computePropagatingReversal(graph: Graph, initialSet: Set<string>): Set<string> {
    const blackNodes = new Set(initialSet);
    const forcedChild = new Map<string, string>(); // forcer -> forced node

    if (graph.nodes.length === 0 || initialSet.size === 0) {
        return new Set(initialSet);
    }

    for (let step = 0; step < graph.nodes.length; step++) {
        const candidates: Array<{ forcer: string; target: string }> = [];
        const currentBlackNodes = [...blackNodes].sort((a, b) => a.localeCompare(b));

        for (const blackNode of currentBlackNodes) {
            if (forcedChild.has(blackNode)) continue;

            const neighbors = getNeighbors(graph, blackNode);
            const whiteNeighbors = [...neighbors]
                .filter(n => !blackNodes.has(n))
                .sort((a, b) => a.localeCompare(b));

            if (whiteNeighbors.length === 1) {
                candidates.push({ forcer: blackNode, target: whiteNeighbors[0] });
            }
        }

        if (candidates.length === 0) {
            break;
        }

        // Canonical tie-breaker: for a shared target, alphabetically-first forcer wins.
        const winnerByTarget = new Map<string, string>();
        for (const { forcer, target } of candidates.sort((a, b) => {
            const targetCmp = a.target.localeCompare(b.target);
            return targetCmp !== 0 ? targetCmp : a.forcer.localeCompare(b.forcer);
        })) {
            if (!winnerByTarget.has(target)) {
                winnerByTarget.set(target, forcer);
            }
        }

        const newlyForced = new Set<string>();
        for (const [target, winnerForcer] of winnerByTarget.entries()) {
            forcedChild.set(winnerForcer, target);
            newlyForced.add(target);
        }

        if (newlyForced.size === 0) {
            break;
        }

        for (const nodeId of newlyForced) {
            blackNodes.add(nodeId);
        }

        if (blackNodes.size === graph.nodes.length) {
            break;
        }
    }

    const reversal = new Set<string>();
    for (const start of initialSet) {
        let current = start;
        const seen = new Set<string>([current]);
        while (forcedChild.has(current)) {
            const next = forcedChild.get(current)!;
            if (seen.has(next)) break;
            seen.add(next);
            current = next;
        }
        reversal.add(current);
    }

    return reversal;
}

function setsEqual<T>(a: Set<T>, b: Set<T>): boolean {
    if (a.size !== b.size) return false;
    for (const item of a) {
        if (!b.has(item)) return false;
    }
    return true;
}

function areMutualReversals(graph: Graph, setA: string[], setB: string[]): boolean {
    const revA = computePropagatingReversal(graph, new Set(setA));
    const revB = computePropagatingReversal(graph, new Set(setB));
    return setsEqual(revA, new Set(setB)) && setsEqual(revB, new Set(setA));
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
export function getAllPossibleMoves(playerColor: ActiveCompetitiveColor, currentGameState: GameState, graph: Graph, neighborsCache: Map<string, Set<string>>): Array<{ nextState: GameState, reason: string, move: string }> {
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
        
        // Majority vote (only needed to flip opponent-colored nodes)
        const targetCurrentColor = currentGameState.get(target); // undefined if uncolored

        // Success conditions:
        // 1. Strict majority: playerNeighbors > opponentNeighbors (required to flip opponent nodes)
        // 2. Uncolored node: first come first serve (always succeeds, opponent can force back)
        const hasStrictMajority = playerNeighbors > opponentNeighbors;
        const isUncolored = targetCurrentColor === undefined;

        if (hasStrictMajority || isUncolored) {
            const nextGameState = new Map(currentGameState);
            nextGameState.set(target, playerColor);
            validMoves.push({ 
                nextState: nextGameState, 
                reason: `Force by ${forcer} (${playerNeighbors} vs ${opponentNeighbors}${isUncolored ? ', first come first serve' : ''})`,
                move: `${playerColor} forces ${target} via ${forcer}`
            });
        }
        // Opponent-colored node without strict majority: force blocked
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
function takeTurn(playerColor: ActiveCompetitiveColor, currentGameState: GameState, graph: Graph, neighborsCache: Map<string, Set<string>>): { nextState: GameState, reason: string } | null {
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
    const neighborsCache = createNeighborsCache(graph);

    // Sequential turn tracking: Red goes first (turn 1), Blue second (turn 2), etc.
    let currentPlayer: ActiveCompetitiveColor = 'red';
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

function getSimultaneousOpponentColor(playerColor: ActiveCompetitiveColor): ActiveCompetitiveColor {
    return playerColor === 'blue' ? 'red' : 'blue';
}

function countSimultaneousSupport(target: string, currentGameState: GameState, neighborsCache: Map<string, Set<string>>) {
    let blue = 0;
    let red = 0;

    for (const neighborId of neighborsCache.get(target) ?? []) {
        const neighborColor = currentGameState.get(neighborId);
        if (neighborColor === 'blue') {
            blue++;
        } else if (neighborColor === 'red') {
            red++;
        } else if (neighborColor === 'purple') {
            blue++;
            red++;
        }
    }

    return { blue, red };
}

function collectSimultaneousCandidates(
    playerColor: ActiveCompetitiveColor,
    currentGameState: GameState,
    neighborsCache: Map<string, Set<string>>
): Array<{ forcer: string; target: string }> {
    const opponentColor = getSimultaneousOpponentColor(playerColor);
    const candidates: Array<{ forcer: string; target: string }> = [];

    for (const [nodeId, color] of currentGameState.entries()) {
        if (color !== playerColor) continue;

        const nonAlliedNeighbors = [...(neighborsCache.get(nodeId) ?? [])].filter(neighborId => {
            const neighborColor = currentGameState.get(neighborId);
            return neighborColor === undefined || neighborColor === opponentColor;
        });

        if (nonAlliedNeighbors.length === 1) {
            candidates.push({ forcer: nodeId, target: nonAlliedNeighbors[0] });
        }
    }

    return candidates;
}

function runSimultaneousCompetitiveSimulation(graph: Graph, initialBlue: string[], initialRed: string[]): GameState[] {
    const history: GameState[] = [];
    const initialState: GameState = new Map();
    initialBlue.forEach(id => initialState.set(id, 'blue'));
    initialRed.forEach(id => initialState.set(id, 'red'));
    history.push(new Map(initialState));

    if (graph.nodes.length === 0) {
        return history;
    }

    let currentGameState = initialState;
    const neighborsCache = createNeighborsCache(graph);
    const maxRounds = Math.max(1, graph.nodes.length * graph.nodes.length);

    for (let round = 0; round < maxRounds; round++) {
        const blueCandidates = collectSimultaneousCandidates('blue', currentGameState, neighborsCache);
        const redCandidates = collectSimultaneousCandidates('red', currentGameState, neighborsCache);
        const blueTargets = new Set(blueCandidates.map(candidate => candidate.target));
        const redTargets = new Set(redCandidates.map(candidate => candidate.target));
        const nextGameState = new Map(currentGameState);
        let changed = false;

        const allTargets = [...new Set([...blueTargets, ...redTargets])].sort((a, b) => a.localeCompare(b));

        for (const target of allTargets) {
            const targetedByBlue = blueTargets.has(target);
            const targetedByRed = redTargets.has(target);
            const targetColor = currentGameState.get(target);
            const { blue: blueSupport, red: redSupport } = countSimultaneousSupport(target, currentGameState, neighborsCache);

            if (targetedByBlue && targetedByRed && targetColor === undefined) {
                const resolvedColor: NodeColor =
                    redSupport > blueSupport ? 'red' : blueSupport > redSupport ? 'blue' : 'purple';
                if (nextGameState.get(target) !== resolvedColor) {
                    nextGameState.set(target, resolvedColor);
                    changed = true;
                }
                continue;
            }

            if (targetedByBlue && !targetedByRed) {
                if (targetColor === undefined) {
                    nextGameState.set(target, 'blue');
                    changed = true;
                } else if (targetColor === 'red' && blueSupport > redSupport) {
                    nextGameState.set(target, 'blue');
                    changed = true;
                }
                continue;
            }

            if (!targetedByBlue && targetedByRed) {
                if (targetColor === undefined) {
                    nextGameState.set(target, 'red');
                    changed = true;
                } else if (targetColor === 'blue' && redSupport > blueSupport) {
                    nextGameState.set(target, 'red');
                    changed = true;
                }
            }
        }

        if (!changed) {
            break;
        }

        currentGameState = nextGameState;
        history.push(new Map(currentGameState));

        const isFull = !graph.nodes.some(node => !currentGameState.has(node.id));
        if (isFull) {
            break;
        }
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
    simulationRunner: (graph: Graph, initialBlue: string[], initialRed: string[]) => GameState[] = runCompetitiveSimulation,
    isMutualReversal?: boolean
): CompetitiveResultDetail {
    const history = simulationRunner(graph, setBlue, setRed);
    return {
        setBlue,
        setRed,
        history,
        isMutualReversal,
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
                    const isMutualRev = areMutualReversals(graph, sortedA, sortedB);
                    pairs.push(createCompetitiveResultDetail(graph, sortedA, sortedB, runCompetitiveSimulation, isMutualRev));
                    pairs.push(createCompetitiveResultDetail(graph, sortedB, sortedA, runCompetitiveSimulation, isMutualRev));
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

export function analyzeSimultaneousCompetitivePropagation(graph: Graph): CompetitiveCalculationResult {
    const allMinimumSetDetails = findMinimumSetDetails(graph);

    if (allMinimumSetDetails.length < 2) {
        return { results: [] };
    }

    const allMinimumSets = allMinimumSetDetails.map(result => result.set);
    const pairs: CompetitiveResultDetail[] = [];

    for (let i = 0; i < allMinimumSets.length; i++) {
        for (let j = i + 1; j < allMinimumSets.length; j++) {
            const setA = [...allMinimumSets[i]].sort();
            const setB = [...allMinimumSets[j]].sort();
            const intersection = setA.filter(nodeId => setB.includes(nodeId));

            if (intersection.length === 0) {
                const isMutualRev = areMutualReversals(graph, setA, setB);
                pairs.push(createCompetitiveResultDetail(graph, setA, setB, runSimultaneousCompetitiveSimulation, isMutualRev));
                pairs.push(createCompetitiveResultDetail(graph, setB, setA, runSimultaneousCompetitiveSimulation, isMutualRev));
            }
        }
    }

    return { results: pairs };
}

export function analyzeBalancedCompetitivePropagation(graph: Graph): CompetitiveCalculationResult {
    const allMinimumSetDetails = findMinimumSetDetails(graph);
    if (allMinimumSetDetails.length === 0) {
        return { results: [] };
    }

    const z = allMinimumSetDetails[0].set.length;
    const totalStarterCount = z % 2 === 0 ? z : z + 1;
    const perPlayerSetSize = totalStarterCount / 2;
    const nodeIds = graph.nodes.map(node => node.id).sort((a, b) => a.localeCompare(b));

    if (nodeIds.length < totalStarterCount) {
        return { results: [] };
    }

    const pairs: CompetitiveResultDetail[] = [];
    for (const unionCombo of getCombinations(nodeIds, totalStarterCount)) {
        const unionPropagation = getPropagationHistory(graph, new Set(unionCombo));
        if (!unionPropagation.coloredAll) {
            continue;
        }

        const sortedUnion = [...unionCombo].sort((a, b) => a.localeCompare(b));
        for (const blueCombo of getCombinations(sortedUnion, perPlayerSetSize)) {
            const blueSet = new Set(blueCombo);
            const redCombo = sortedUnion.filter(nodeId => !blueSet.has(nodeId));
            const sortedBlue = [...blueCombo].sort((a, b) => a.localeCompare(b));
            const sortedRed = [...redCombo].sort((a, b) => a.localeCompare(b));
            const isMutualRev = areMutualReversals(graph, sortedBlue, sortedRed);
            pairs.push(createCompetitiveResultDetail(graph, sortedBlue, sortedRed, runCompetitiveSimulation, isMutualRev));
        }
    }

    return { results: pairs };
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

    const bluePropagation = getPropagationHistory(graph, new Set(normalizedBlue));
    if (!bluePropagation.coloredAll) {
        throw new Error("Blue set is not a valid zero-forcing set for this graph.");
    }

    const redPropagation = getPropagationHistory(graph, new Set(normalizedRed));
    if (!redPropagation.coloredAll) {
        throw new Error("Red set is not a valid zero-forcing set for this graph.");
    }

    const isMutualRev = areMutualReversals(graph, normalizedBlue, normalizedRed);

    return {
        results: [
            createCompetitiveResultDetail(graph, normalizedBlue, normalizedRed, runCompetitiveSimulation, isMutualRev),
            createCompetitiveResultDetail(graph, normalizedRed, normalizedBlue, runCompetitiveSimulation, isMutualRev)
        ]
    };
}

export function analyzeManualBalancedCompetitivePropagation(graph: Graph, setBlue: string[], setRed: string[]): CompetitiveCalculationResult {
    const { normalizedBlue, normalizedRed } = normalizeManualCompetitiveSets(graph, setBlue, setRed);
    const combinedPropagation = getPropagationHistory(graph, new Set([...normalizedBlue, ...normalizedRed]));
    if (!combinedPropagation.coloredAll) {
        throw new Error("The combined Blue and Red starters are not a valid zero-forcing set for this graph.");
    }

    const isMutualRev = areMutualReversals(graph, normalizedBlue, normalizedRed);

    return {
        results: [
            createCompetitiveResultDetail(graph, normalizedBlue, normalizedRed, runCompetitiveSimulation, isMutualRev),
            createCompetitiveResultDetail(graph, normalizedRed, normalizedBlue, runCompetitiveSimulation, isMutualRev)
        ]
    };
}

export function analyzeManualSimultaneousCompetitivePropagation(graph: Graph, setBlue: string[], setRed: string[]): CompetitiveCalculationResult {
    const { normalizedBlue, normalizedRed } = normalizeManualCompetitiveSets(graph, setBlue, setRed);

    const bluePropagation = getPropagationHistory(graph, new Set(normalizedBlue));
    if (!bluePropagation.coloredAll) {
        throw new Error("Blue set is not a valid zero-forcing set for this graph.");
    }

    const redPropagation = getPropagationHistory(graph, new Set(normalizedRed));
    if (!redPropagation.coloredAll) {
        throw new Error("Red set is not a valid zero-forcing set for this graph.");
    }

    const isMutualRev = areMutualReversals(graph, normalizedBlue, normalizedRed);

    return {
        results: [
            createCompetitiveResultDetail(graph, normalizedBlue, normalizedRed, runSimultaneousCompetitiveSimulation, isMutualRev),
            createCompetitiveResultDetail(graph, normalizedRed, normalizedBlue, runSimultaneousCompetitiveSimulation, isMutualRev)
        ]
    };
}


export function analyzeZeroForcing(graph: Graph, mode: Omit<AnalysisMode, 'competitive' | 'simultaneousCompetitive' | 'competitiveBalanced' | 'manualDisjoint' | 'manualBalanced'>): CalculationResult {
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