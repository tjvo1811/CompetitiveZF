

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
export type AnalysisMode = 'efficient' | 'minimumSet' | 'minimumTime' | 'competitive';

export interface CompetitiveResultDetail {
    setBlue: string[];
    setRed: string[];
    history: GameState[];
}

export interface CompetitiveCalculationResult {
    results: CompetitiveResultDetail[];
}

export type NodeColor = 'blue' | 'red';

export type GameState = Map<string, NodeColor>;