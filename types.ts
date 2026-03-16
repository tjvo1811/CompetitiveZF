

export interface Node {
    id: string;
    x?: number; // Persisted position X
    y?: number; // Persisted position Y
    fx?: number; // Fixed position X (for D3)
    fy?: number; // Fixed position Y (for D3)
    originalX?: number; // Original X position from image (for positioning forces)
    originalY?: number; // Original Y position from image (for positioning forces)
}

export interface Edge {
    source: string;
    target: string;
}

export interface Graph {
    nodes: Node[];
    edges: Edge[];
}

export interface ResultDetail {
    set: string[];
    propagationTime: number;
    history: string[][];
}

export interface CalculationResult {
    results: ResultDetail[];
}

// New types for competitive mode
export type AnalysisMode =
    | 'efficient'
    | 'minimumSet'
    | 'minimumTime'
    | 'competitive'
    | 'simultaneousCompetitive'
    | 'competitiveBalanced'
    | 'manualDisjoint'
    | 'manualBalanced';

export interface GamePath {
    pathId: string; // e.g., "Path 1", "Path 2"
    history: GameState[];
    choices: Array<{ step: number; move: string; reason: string }>; // Track choices made
    fillsGraph: boolean; // Whether the final state fills all nodes in the graph
}

export interface CompetitiveResultDetail {
    setBlue: string[];
    setRed: string[];
    history: GameState[]; // Keep for backward compatibility (default path)
    isMutualReversal?: boolean;
    // Competitive compute now returns one deterministic default path ("Path 1").
    // The array shape is retained for UI/play-mode compatibility.
    allPaths: GamePath[];
}

export interface CompetitiveCalculationResult {
    results: CompetitiveResultDetail[];
}

export type NodeColor = 'blue' | 'red' | 'purple';

export type GameState = Map<string, NodeColor>;