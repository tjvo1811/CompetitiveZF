

export interface Node {
    id: string;
    x?: number; // Persisted position X
    y?: number; // Persisted position Y
    fx?: number; // Fixed position X (for D3)
    fy?: number; // Fixed position Y (for D3)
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

export type AnalysisMode =
    | 'efficient'
    | 'minimumSet'
    | 'minimumTime'
    | 'competitive';

export interface GamePath {
    pathId: string; // e.g., "Path 1", "Path 2"
    history: GameState[];
    choices: Array<{ step: number; move: string; reason: string }>; // Track choices made
    fillsGraph: boolean; // Whether the final state fills all nodes in the graph
}

export interface CompetitiveResultDetail {
    setBlue: string[];
    setRed: string[];
    history: GameState[];
    allPaths: GamePath[];
}

export interface CompetitiveCalculationResult {
    results: CompetitiveResultDetail[];
}

export type NodeColor = 'blue' | 'red' | 'purple';

export type GameState = Map<string, NodeColor>;
