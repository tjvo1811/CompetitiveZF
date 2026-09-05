import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import type { FC } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { Graph, CalculationResult, ResultDetail, AnalysisMode, CompetitiveCalculationResult, GameState } from './types';
import GraphInput from './components/GraphInput';
import GraphDisplay from './components/GraphDisplay';
import ResultsDisplay from './components/ResultsDisplay';
import CommandPalette, { useCommandPalette } from './components/CommandPalette';
import { GraphPresets } from './components/GraphPresets';
import { useUndoRedo } from './hooks/useUndoRedo';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { exportAllSteps as exportAllStepsUtil } from './utils/exportGraph';
import { getNodeLabelColor } from './utils/nodeColors';
import { haveSameGraphStructure } from './services/graphFormat';


const DEFAULT_GRAPH: Graph = {
    nodes: [
        { id: '1' }, { id: '2' }, { id: '3' }, { id: '4' }, { id: '5' },
        { id: '6' }, { id: '7' }, { id: '8' }
    ],
    edges: [
        { source: '1', target: '2' }, { source: '2', target: '3' }, { source: '3', target: '4' },
        { source: '4', target: '5' }, { source: '5', target: '6' }, { source: '6', target: '7' },
        { source: '7', target: '8' }, { source: '8', target: '3' }
    ]
};

const analysisModeLabels: Record<AnalysisMode, string> = {
    efficient: 'Efficient Set',
    minimumSet: 'Minimum Set',
    minimumTime: 'Minimum Propagation Time',
    competitive: 'Competitive Zero Forcing',
};

const competitiveNodeColors: Record<string, string> = {
    blue: '#2f5da8',
    red: '#c4473d',
    purple: '#7651a8',
};

function setSvgNodeFills(
    nodeElements: NodeListOf<SVGGElement>,
    getFill: (nodeId: string) => string,
) {
    nodeElements.forEach(nodeElement => {
        const circle = nodeElement.querySelector('circle');
        const text = nodeElement.querySelector('text');
        if (!circle || !text) return;

        const fill = getFill(text.textContent || '');
        circle.setAttribute('fill', fill);
        text.setAttribute('fill', getNodeLabelColor(fill));
    });
}

function captureSvgNodeFills(nodeElements: NodeListOf<SVGGElement>): () => void {
    const originalFills = Array.from(nodeElements).flatMap(nodeElement =>
        Array.from(nodeElement.querySelectorAll<SVGElement>('circle, text'), element => ({
            element,
            fill: element.getAttribute('fill'),
        }))
    );

    return () => {
        originalFills.forEach(({ element, fill }) => {
            if (fill === null) element.removeAttribute('fill');
            else element.setAttribute('fill', fill);
        });
    };
}

function toggleNode(nodeIds: string[], nodeId: string): string[] {
    return nodeIds.includes(nodeId)
        ? nodeIds.filter(id => id !== nodeId)
        : [...nodeIds, nodeId];
}

function getInitialTheme(): 'light' | 'dark' {
    if (typeof window === 'undefined') return 'light';

    const savedTheme = localStorage.getItem('zero-forcing-theme');
    if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;

    // Preserve the theme chosen by versions that used the old settings store.
    try {
        const legacySettings = localStorage.getItem('zero-forcing-app-storage');
        const legacyTheme = legacySettings ? JSON.parse(legacySettings)?.state?.theme : null;
        return legacyTheme === 'dark' ? 'dark' : 'light';
    } catch {
        return 'light';
    }
}

const App: FC = () => {
    const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
    const toggleTheme = useCallback(() => {
        setTheme(current => current === 'light' ? 'dark' : 'light');
    }, []);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', theme === 'dark');
        localStorage.setItem('zero-forcing-theme', theme);
    }, [theme]);

    // Graph state with undo/redo
    const {
        state: graph,
        setState: setGraph,
        undo,
        redo,
        canUndo,
        canRedo,
    } = useUndoRedo(DEFAULT_GRAPH);



    // Calculation state
    const [calculationState, setCalculationState] = useState<'idle' | 'calculating' | 'error' | 'success'>('idle');
    const [error, setError] = useState<string | null>(null);
    const [results, setResults] = useState<CalculationResult | null>(null);
    const [competitiveResults, setCompetitiveResults] = useState<CompetitiveCalculationResult | null>(null);
    const [selectedSetIndex, setSelectedSetIndex] = useState(0);
    const [selectedCompetitivePairIndex, setSelectedCompetitivePairIndex] = useState(0);
    const [selectedPathIndex, setSelectedPathIndex] = useState(0);

    // UI state
    const [inputMode, setInputMode] = useState<'manual' | 'visual'>('manual');
    const [visualEditorTool, setVisualEditorTool] = useState<'select' | 'addNode' | 'addEdge' | 'remove'>('select');
    const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('efficient');
    const [competitiveStarterMode, setCompetitiveStarterMode] = useState<'automatic' | 'manual'>('automatic');
    const [animationState, setAnimationState] = useState<{ isPlaying: boolean; currentStep: number; history: string[][] } | null>(null);
    const [competitiveAnimationState, setCompetitiveAnimationState] = useState<{ isPlaying: boolean; currentStep: number } | null>(null);
    const [sidebarTab, setSidebarTab] = useState<'input' | 'results'>('input');
    const [manualBlueSet, setManualBlueSet] = useState<string[]>([]);
    const [manualRedSet, setManualRedSet] = useState<string[]>([]);
    const [manualSelectionTarget, setManualSelectionTarget] = useState<'blue' | 'red'>('blue');
    const [transparentBg, setTransparentBg] = useState(false);
    const graphSvgRef = useRef<SVGSVGElement | null>(null);
    const svgRefCallback = useCallback((el: SVGSVGElement | null) => {
        graphSvgRef.current = el;
    }, []);

    const workerRef = useRef<Worker | null>(null);
    const calculationIdRef = useRef(0);
    const calculationInFlightRef = useRef(false);



    // Keyboard shortcuts
    useKeyboardShortcuts({
        shortcuts: [
            {
                key: ' ',
                description: 'Run analysis',
                action: handleCalculate,
                enabled: calculationState !== 'calculating',
            },
            {
                key: 'r',
                description: 'Reset graph',
                action: () => handleResetGraph(),
            },
            {
                key: 'z',
                ctrl: true,
                shift: false,
                description: 'Undo',
                action: () => handleUndo(),
                enabled: canUndo,
            },
            {
                key: 'z',
                ctrl: true,
                shift: true,
                description: 'Redo',
                action: () => handleRedo(),
                enabled: canRedo,
            },
            {
                key: 'Escape',
                description: 'Cancel action',
                action: () => {
                    if (animationState?.isPlaying) {
                        setAnimationState({ ...animationState, isPlaying: false });
                    }
                },
            },
        ],
        enabled: true,
    });

    const resetAllResults = useCallback(() => {
        setResults(null);
        setCompetitiveResults(null);
        setAnimationState(null);
        setCompetitiveAnimationState(null);
        setError(null);
    }, []);

    const failCalculation = useCallback((message: string) => {
        calculationInFlightRef.current = false;
        setError(message);
        setCalculationState('error');
    }, []);

    const createCalculationWorker = useCallback(() => {
        const worker = new Worker(new URL('./services/worker.ts', import.meta.url), { type: 'module' });

        worker.onmessage = (event) => {
            if (workerRef.current !== worker) return;

            const { type, results: workerResults, error: workerError, id } = event.data;
            if (id !== calculationIdRef.current) return;

            calculationInFlightRef.current = false;
            if (type === 'SUCCESS_COMPETITIVE') {
                setCompetitiveResults(workerResults);
                setSelectedCompetitivePairIndex(0);
                setCalculationState('success');
                setSidebarTab('results');
            } else if (type === 'SUCCESS_ZERO_FORCING') {
                setResults(workerResults);
                setSelectedSetIndex(0);
                setCalculationState('success');
                setSidebarTab('results');
            } else if (type === 'ERROR') {
                failCalculation(workerError);
            }
        };

        const handleWorkerFailure = () => {
            if (workerRef.current !== worker) return;
            worker.terminate();
            workerRef.current = null;
            failCalculation('The analysis worker stopped unexpectedly. Please try again.');
        };
        worker.onerror = handleWorkerFailure;
        worker.onmessageerror = handleWorkerFailure;

        return worker;
    }, [failCalculation]);

    // Keep one warm worker while idle. Superseded work is terminated because a
    // synchronous worker cannot process a cooperative cancellation message.
    useEffect(() => {
        workerRef.current = createCalculationWorker();
        return () => {
            workerRef.current?.terminate();
            workerRef.current = null;
            calculationInFlightRef.current = false;
        };
    }, [createCalculationWorker]);

    const invalidateCalculation = useCallback(() => {
        calculationIdRef.current++;
        if (!calculationInFlightRef.current) return;

        calculationInFlightRef.current = false;
        workerRef.current?.terminate();
        workerRef.current = null;
    }, []);

    const resetAnalysisState = useCallback(() => {
        invalidateCalculation();
        setCalculationState('idle');
        resetAllResults();
        setSidebarTab('input');
    }, [invalidateCalculation, resetAllResults]);

    useEffect(() => {
        const validNodeIds = new Set(graph.nodes.map(node => node.id));
        const removeDeletedNodes = (current: string[]) => {
            const filtered = current.filter(nodeId => validNodeIds.has(nodeId));
            return filtered.length === current.length ? current : filtered;
        };
        setManualBlueSet(removeDeletedNodes);
        setManualRedSet(removeDeletedNodes);
    }, [graph.nodes]);

    const handleGraphUpdate = useCallback((newGraph: Graph) => {
        setGraph(newGraph);
        resetAnalysisState();
    }, [setGraph, resetAnalysisState]);

    function handleCalculate(graphOverride?: Graph) {
        invalidateCalculation();
        const graphToAnalyze = graphOverride ?? graph;
        if (graphOverride && !haveSameGraphStructure(graph, graphOverride)) {
            setGraph(graphOverride);
        }

        setCalculationState('calculating');
        resetAllResults();

        let worker = workerRef.current;
        try {
            if (!worker) {
                worker = createCalculationWorker();
                workerRef.current = worker;
            }
        } catch (workerError) {
            failCalculation(workerError instanceof Error
                ? workerError.message
                : 'Unable to start the analysis worker.');
            return;
        }

        const id = ++calculationIdRef.current;
        const isManualCompetitiveCalculation =
            analysisMode === 'competitive' &&
            competitiveStarterMode === 'manual';

        calculationInFlightRef.current = true;
        try {
            if (isManualCompetitiveCalculation) {
                const validNodeIds = new Set(graphToAnalyze.nodes.map(node => node.id));
                worker.postMessage({
                    type: 'CALCULATE_MANUAL_COMPETITIVE',
                    graph: graphToAnalyze,
                    setBlue: manualBlueSet.filter(nodeId => validNodeIds.has(nodeId)),
                    setRed: manualRedSet.filter(nodeId => validNodeIds.has(nodeId)),
                    id
                });
            } else if (analysisMode === 'competitive') {
                worker.postMessage({ type: 'CALCULATE_COMPETITIVE', graph: graphToAnalyze, id });
            } else {
                worker.postMessage({ type: 'CALCULATE_ZERO_FORCING', graph: graphToAnalyze, mode: analysisMode, id });
            }
        } catch (postError) {
            calculationInFlightRef.current = false;
            worker.terminate();
            if (workerRef.current === worker) workerRef.current = null;
            failCalculation(postError instanceof Error
                ? postError.message
                : 'Unable to send the graph to the analysis worker.');
        }
    }

    const handleSelectSet = useCallback((index: number) => {
        setSelectedSetIndex(index);
        setAnimationState(null);
    }, []);

    const handleSelectCompetitivePair = useCallback((index: number) => {
        setSelectedCompetitivePairIndex(index);
        setSelectedPathIndex(0); // Reset path index when pair changes
        setCompetitiveAnimationState(null);
    }, []);

    const handleResetCompetition = useCallback(() => {
        setCompetitiveAnimationState(prev => prev ? { ...prev, isPlaying: false, currentStep: 0 } : null);
    }, []);

    const handleManualSetNodeToggle = useCallback((nodeId: string) => {
        resetAnalysisState();
        if (manualSelectionTarget === 'blue') {
            setManualBlueSet(prev => toggleNode(prev, nodeId));
            setManualRedSet(prev => prev.filter(id => id !== nodeId));
            return;
        }

        setManualRedSet(prev => toggleNode(prev, nodeId));
        setManualBlueSet(prev => prev.filter(id => id !== nodeId));
    }, [manualSelectionTarget, resetAnalysisState]);

    const handleClearManualSets = useCallback(() => {
        resetAnalysisState();
        setManualBlueSet([]);
        setManualRedSet([]);
        setSelectedCompetitivePairIndex(0);
        setSelectedPathIndex(0);
    }, [resetAnalysisState]);

    const selectedResult: ResultDetail | undefined = results?.results[selectedSetIndex];
    const selectedCompetitivePair = competitiveResults?.results[selectedCompetitivePairIndex];
    const isManualCompetitiveMode =
        analysisMode === 'competitive' && competitiveStarterMode === 'manual';
    const isCompetitiveLikeMode = analysisMode === 'competitive';
    const coloredNodes = useMemo(
        () => new Set(animationState?.history[animationState.currentStep] ?? selectedResult?.set ?? []),
        [animationState, selectedResult]
    );
    const highlightedNodes = useMemo(
        () => new Set(selectedResult?.set ?? []),
        [selectedResult]
    );
    const initialBlueNodes = useMemo(
        () => new Set(isManualCompetitiveMode
            ? (selectedCompetitivePair?.setBlue ?? manualBlueSet)
            : (selectedCompetitivePair?.setBlue ?? [])),
        [isManualCompetitiveMode, selectedCompetitivePair, manualBlueSet]
    );
    const initialRedNodes = useMemo(
        () => new Set(isManualCompetitiveMode
            ? (selectedCompetitivePair?.setRed ?? manualRedSet)
            : (selectedCompetitivePair?.setRed ?? [])),
        [isManualCompetitiveMode, selectedCompetitivePair, manualRedSet]
    );

    const currentGameState: GameState | null = useMemo(() => {
        if (!isCompetitiveLikeMode || !selectedCompetitivePair) return null;
        
        // Get the history to use
        let historyToUse = selectedCompetitivePair.history;
        if (selectedCompetitivePair.allPaths && selectedCompetitivePair.allPaths.length > 0) {
            const selectedPath = selectedCompetitivePair.allPaths[selectedPathIndex] || selectedCompetitivePair.allPaths[0];
            historyToUse = selectedPath.history;
        }
        
        // If animation hasn't started, show initial state (step 0)
        // Otherwise use the current step from animation state
        const currentStep = competitiveAnimationState?.currentStep ?? 0;
        
        return historyToUse[currentStep] || null;
    }, [isCompetitiveLikeMode, selectedCompetitivePair, competitiveAnimationState, selectedPathIndex]);

    const handleStartAnimation = useCallback(() => {
        if (selectedResult) {
            setAnimationState({ isPlaying: true, currentStep: 0, history: selectedResult.history });
        }
    }, [selectedResult]);

    const handleStartCompetitiveAnimation = useCallback(() => {
        if (selectedCompetitivePair) {
            setCompetitiveAnimationState({ isPlaying: true, currentStep: 0 });
        }
    }, [selectedCompetitivePair]);

    const handleExportAllStandardSteps = useCallback(async (history: string[][]) => {
        const svg = graphSvgRef.current;
        if (!svg || history.length === 0) return;

        const nodeElements = svg.querySelectorAll<SVGGElement>('g > g > g');
        const restoreState = captureSvgNodeFills(nodeElements);

        const applyStep = (stepIndex: number) => {
            const coloredSet = new Set(history[stepIndex]);
            setSvgNodeFills(nodeElements, nodeId => coloredSet.has(nodeId) ? '#334155' : '#fca5a5');
        };

        await exportAllStepsUtil(svg, history.length, applyStep, restoreState, {
            transparent: transparentBg,
            filename: 'forcing-steps.zip',
        });
    }, [transparentBg]);

    const exportCompetitiveHistoryAsZip = useCallback(async (history: GameState[], filename: string) => {
        const svg = graphSvgRef.current;
        if (!svg || history.length === 0) return;

        const nodeElements = svg.querySelectorAll<SVGGElement>('g > g > g');
        const restoreState = captureSvgNodeFills(nodeElements);

        const applyStep = (stepIndex: number) => {
            const gameState = history[stepIndex];
            setSvgNodeFills(nodeElements, nodeId => {
                const color = gameState.get(nodeId);
                return color ? competitiveNodeColors[color] || '#e5e7eb' : '#e5e7eb';
            });
        };

        await exportAllStepsUtil(svg, history.length, applyStep, restoreState, {
            transparent: transparentBg,
            filename,
        });
    }, [transparentBg]);

    const handleExportAllCompetitiveSteps = useCallback(async (history: GameState[]) => {
        await exportCompetitiveHistoryAsZip(history, 'forcing-steps.zip');
    }, [exportCompetitiveHistoryAsZip]);

    const handleSetAnalysisMode = useCallback((mode: AnalysisMode) => {
        setAnalysisMode(mode);
        resetAnalysisState();
        setSelectedPathIndex(0);
        setSelectedCompetitivePairIndex(0);
        setManualSelectionTarget('blue');
        const isNextManualCompetitiveMode = mode === 'competitive' && competitiveStarterMode === 'manual';
        if (!isNextManualCompetitiveMode) {
            setManualBlueSet([]);
            setManualRedSet([]);
        }
    }, [competitiveStarterMode, resetAnalysisState]);

    const handleSetCompetitiveStarterMode = useCallback((mode: 'automatic' | 'manual') => {
        setCompetitiveStarterMode(mode);
        resetAnalysisState();
        setSelectedPathIndex(0);
        setSelectedCompetitivePairIndex(0);
        setManualSelectionTarget('blue');
    }, [resetAnalysisState]);

    const handleSetInputMode = useCallback((mode: 'manual' | 'visual') => {
        setInputMode(mode);
        if (mode !== 'visual') setVisualEditorTool('select');
    }, []);

    // Command palette
    const handleResetGraph = useCallback(() => {
        setGraph(DEFAULT_GRAPH);
        resetAnalysisState();
    }, [setGraph, resetAnalysisState]);

    const handleUndo = useCallback(() => {
        undo();
        resetAnalysisState();
    }, [undo, resetAnalysisState]);

    const handleRedo = useCallback(() => {
        redo();
        resetAnalysisState();
    }, [redo, resetAnalysisState]);

    const commandPalette = useCommandPalette({
        onAnalyze: handleCalculate,
        onReset: handleResetGraph,
        onToggleTheme: toggleTheme,
        onSetInputMode: handleSetInputMode,
        onSetAnalysisMode: handleSetAnalysisMode,
        inputMode,
        analysisMode,
    });

    return (
        <div className="lab-shell min-h-screen lg:h-screen flex flex-col lg:overflow-hidden">
            {/* Header */}
            <header className="lab-header sticky top-0 z-10 shrink-0">
                <div className="w-full px-3 sm:px-5">
                    <div className="relative flex h-[49px] justify-between items-center">
                        <div className="flex items-center z-10">
                            <img src="/st-thomas-logo.png" alt="University of St. Thomas Logo" className="h-8.5 w-auto" />
                        </div>

                        <h1 className="lab-wordmark absolute left-1/2 -translate-x-1/2 whitespace-nowrap">ZF LAB</h1>

                        <div className="flex items-center space-x-1.5 z-10">
                            <button
                                onClick={toggleTheme}
                                className="text-white/85 hover:text-white transition-colors p-1.5 border border-transparent hover:border-white/30 rounded-[2px]"
                                aria-label="Toggle theme"
                            >
                                {theme === 'dark' ? <Sun className="h-[15px] w-[15px]" /> : <Moon className="h-[15px] w-[15px]" />}
                            </button>
                        </div>
                    </div>
                </div>
            </header>

            {/* Main content wrapper - gets dark mode */}
            <div className={`flex-grow min-h-0 flex flex-col ${theme === 'dark' ? 'dark' : ''}`}>
            {/* Main content */}
            <main className="flex-grow min-h-0 w-full p-3 sm:p-4 overflow-auto lg:overflow-hidden">
                <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-3 h-full min-w-0">
                    {/* Sidebar */}
                    <div className="lab-sidebar min-w-0 min-h-0">
                                <div className="lab-panel overflow-hidden min-w-0 h-full min-h-0 flex flex-col">
                                    <div className="flex shrink-0 border-b border-[var(--lab-line)]">
                                        <button
                                            onClick={() => setSidebarTab('input')}
                                            className={`lab-mono flex-1 py-2.5 px-2 text-[11px] font-bold tracking-[0.08em] uppercase text-center transition-colors relative min-w-0 ${sidebarTab === 'input'
                                                ? 'bg-[var(--lab-panel)] text-st-red-700 dark:text-amber-400'
                                                : 'bg-black/[0.025] dark:bg-white/[0.025] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                                                }`}
                                        >
                                            01 Input
                                            {sidebarTab === 'input' && (
                                                <div
                                                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--lab-red)] dark:bg-[var(--lab-amber)]"
                                                />
                                            )}
                                        </button>
                                        <button
                                            onClick={() => setSidebarTab('results')}
                                            disabled={!results && !competitiveResults}
                                            className={`lab-mono flex-1 py-2.5 px-2 text-[11px] font-bold tracking-[0.08em] uppercase text-center transition-colors relative min-w-0 ${sidebarTab === 'results'
                                                ? 'bg-[var(--lab-panel)] text-st-red-700 dark:text-amber-400'
                                                : 'bg-black/[0.025] dark:bg-white/[0.025] text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-35 disabled:cursor-not-allowed'
                                                }`}
                                        >
                                            02 Results
                                            {sidebarTab === 'results' && (
                                                <div
                                                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-[var(--lab-red)] dark:bg-[var(--lab-amber)]"
                                                />
                                            )}
                                        </button>
                                    </div>

                                    <div className="p-0 relative overflow-hidden min-w-0 min-h-0 flex-1">
                                            {sidebarTab === 'input' && (
                                                <div
                                                    className="p-4 custom-scrollbar h-full overflow-y-auto overflow-x-hidden min-w-0"
                                                >
                                                    <GraphInput
                                                        onGraphUpdate={handleGraphUpdate}
                                                        onCalculate={handleCalculate}
                                                        isCalculating={calculationState === 'calculating'}
                                                        inputMode={inputMode}
                                                        setInputMode={handleSetInputMode}
                                                        visualEditorTool={visualEditorTool}
                                                        setVisualEditorTool={setVisualEditorTool}
                                                        graph={graph}
                                                        analysisMode={analysisMode}
                                                        setAnalysisMode={handleSetAnalysisMode}
                                                        competitiveStarterMode={competitiveStarterMode}
                                                        setCompetitiveStarterMode={handleSetCompetitiveStarterMode}
                                                        manualBlueSet={manualBlueSet}
                                                        manualRedSet={manualRedSet}
                                                        manualSelectionTarget={manualSelectionTarget}
                                                        setManualSelectionTarget={setManualSelectionTarget}
                                                        onClearManualSets={handleClearManualSets}
                                                    />
                                                    {calculationState === 'error' && (
                                                            <div
                                                                className="mt-3 bg-red-100 dark:bg-red-900/30 border-l-4 border-red-500 text-red-700 dark:text-red-300 p-3 rounded-md text-sm"
                                                                role="alert"
                                                            >
                                                                <p className="font-bold">Error</p>
                                                                <p>{error}</p>
                                                            </div>
                                                        )}
                                                </div>
                                            )}

                                            {sidebarTab === 'results' && (results || competitiveResults) && (
                                                <div
                                                    className="p-4 custom-scrollbar h-full overflow-y-auto overflow-x-hidden min-w-0"
                                                >
                                                    <ResultsDisplay
                                                        results={results}
                                                        competitiveResults={competitiveResults}
                                                        onAnimate={handleStartAnimation}
                                                        animationState={animationState}
                                                        setAnimationState={setAnimationState}
                                                        analysisMode={analysisMode}
                                                        selectedSetIndex={selectedSetIndex}
                                                        onSelectSet={handleSelectSet}
                                                        selectedCompetitivePairIndex={selectedCompetitivePairIndex}
                                                        onSelectCompetitivePair={handleSelectCompetitivePair}
                                                        onResetCompetition={handleResetCompetition}
                                                        gameState={currentGameState}
                                                        competitiveAnimationState={competitiveAnimationState}
                                                        setCompetitiveAnimationState={setCompetitiveAnimationState}
                                                        onStartCompetitiveAnimation={handleStartCompetitiveAnimation}
                                                        selectedPathIndex={selectedPathIndex}
                                                        onSelectPath={setSelectedPathIndex}
                                                        onExportAllStandardSteps={handleExportAllStandardSteps}
                                                        onExportAllCompetitiveSteps={handleExportAllCompetitiveSteps}
                                                    />
                                                </div>
                                            )}
                                    </div>
                                </div>
                    </div>

                    {/* Graph visualization */}
                    <div className="lab-panel flex flex-col min-h-[520px] lg:min-h-0 overflow-hidden">
                        <div className="flex flex-wrap gap-2 min-h-11 shrink-0 justify-between items-center border-b border-[var(--lab-line)] px-3 py-1.5">
                            <div className="flex items-center gap-3">
                                <h2 className="lab-section-label text-[var(--lab-ink)]">Graph View</h2>
                                <GraphPresets onSelectGraph={handleGraphUpdate} />
                            </div>
                            <div className="flex items-center space-x-2 text-xs text-slate-500 dark:text-slate-400">
                                {canUndo && (
                                    <button onClick={handleUndo} className="btn-icon" title="Undo (Ctrl+Z)">
                                        Undo
                                    </button>
                                )}
                                {canRedo && (
                                    <button onClick={handleRedo} className="btn-icon" title="Redo (Ctrl+Shift+Z)">
                                        Redo
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="flex-grow min-h-0 w-full relative">
                            <GraphDisplay
                                graph={graph}
                                coloredNodes={coloredNodes}
                                highlightedNodes={highlightedNodes}
                                isAnimating={!!animationState?.isPlaying}
                                inputMode={inputMode}
                                visualEditorTool={visualEditorTool}
                                setVisualEditorTool={setVisualEditorTool}
                                onGraphUpdate={handleGraphUpdate}
                                analysisMode={analysisMode}
                                gameState={currentGameState}
                                initialBlue={initialBlueNodes}
                                initialRed={initialRedNodes}
                                competitiveStarterMode={competitiveStarterMode}
                                onManualSetNodeToggle={handleManualSetNodeToggle}
                                transparentBg={transparentBg}
                                onTransparentBgChange={setTransparentBg}
                                svgRefCallback={svgRefCallback}
                            />
                        </div>
                    </div>
                </div>
            </main>

            {/* Status bar */}
            <footer className="lab-status shrink-0 px-4 py-1.5">
                <div className="w-full flex flex-wrap gap-x-4 gap-y-1 justify-between items-center text-[10px] sm:text-xs">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>
                            MODE // <span className="font-bold text-st-red-700 dark:text-amber-400">{analysisModeLabels[analysisMode]}</span>
                        </span>
                        {inputMode === 'visual' && (
                            <span>TOOL // <span className="font-bold">{visualEditorTool}</span></span>
                        )}
                        <button 
                            onClick={() => commandPalette.setIsOpen(true)}
                            className="flex items-center gap-1.5 px-2 py-0.5 border border-[var(--lab-line)] rounded-[2px] hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                        >
                            <span>COMMANDS</span>
                            <kbd className="text-[9px] font-bold px-1 py-0.5 bg-black/5 dark:bg-white/10 rounded-[1px]">⌘K</kbd>
                        </button>
                    </div>
                    <div className="whitespace-nowrap">
                        VERTICES <span className="font-bold text-[var(--lab-ink)]">{graph.nodes.length}</span>
                        <span className="mx-2 text-[var(--lab-line)]">•</span>
                        EDGES <span className="font-bold text-[var(--lab-ink)]">{graph.edges.length}</span>
                    </div>
                </div>
            </footer>
            </div>

            {/* Command Palette */}
            <CommandPalette
                isOpen={commandPalette.isOpen}
                onClose={commandPalette.close}
                commands={commandPalette.commands}
            />
        </div>
    );
};

export default App;
