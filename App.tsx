import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import type { FC } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { Graph, CalculationResult, ResultDetail, AnalysisMode, CompetitiveCalculationResult, GameState } from './types';
import GraphInput from './components/GraphInput';
import GraphDisplay from './components/GraphDisplay';
import ResultsDisplay from './components/ResultsDisplay';
import CommandPalette, { useCommandPalette } from './components/CommandPalette';
import { GithubIcon } from './components/IconComponents';
import { GraphPresets } from './components/GraphPresets';
import { useUndoRedo } from './hooks/useUndoRedo';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { exportAllSteps as exportAllStepsUtil } from './utils/exportGraph';


const DEFAULT_GRAPH: Graph = {
    nodes: [
        { id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' },
        { id: 'f' }, { id: 'g' }, { id: 'h' }
    ],
    edges: [
        { source: 'a', target: 'b' }, { source: 'b', target: 'c' }, { source: 'c', target: 'd' },
        { source: 'd', target: 'e' }, { source: 'e', target: 'f' }, { source: 'f', target: 'g' },
        { source: 'g', target: 'h' }, { source: 'h', target: 'c' }
    ]
};

const analysisModeLabels: Record<AnalysisMode, string> = {
    efficient: 'Efficient Set',
    minimumSet: 'Minimum Set',
    minimumTime: 'Minimum Propagation Time',
    competitive: 'Competitive Zero Forcing',
};

const competitiveNodeColors: Record<string, string> = {
    blue: '#2563eb',
    red: '#dc2626',
    purple: '#9333ea',
};

function setSvgNodeFills(
    nodeElements: NodeListOf<SVGGElement>,
    getFill: (nodeId: string) => string,
) {
    nodeElements.forEach(nodeElement => {
        const circle = nodeElement.querySelector('circle');
        const text = nodeElement.querySelector('text');
        if (!circle || !text) return;

        circle.setAttribute('fill', getFill(text.textContent || ''));
    });
}

function toggleNode(nodeIds: string[], nodeId: string): string[] {
    return nodeIds.includes(nodeId)
        ? nodeIds.filter(id => id !== nodeId)
        : [...nodeIds, nodeId];
}

function haveSameGraphStructure(first: Graph, second: Graph): boolean {
    const firstNodes = new Set(first.nodes.map(node => node.id));
    const secondNodes = new Set(second.nodes.map(node => node.id));
    if (firstNodes.size !== secondNodes.size || [...firstNodes].some(nodeId => !secondNodes.has(nodeId))) {
        return false;
    }

    const normalizeEdge = ({ source, target }: Graph['edges'][number]) =>
        source < target ? `${source}\u0000${target}` : `${target}\u0000${source}`;
    const firstEdges = new Set(first.edges.map(normalizeEdge));
    const secondEdges = new Set(second.edges.map(normalizeEdge));
    return firstEdges.size === secondEdges.size && [...firstEdges].every(edge => secondEdges.has(edge));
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
        reset: resetUndoHistory,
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



    // Keyboard shortcuts
    useKeyboardShortcuts({
        shortcuts: [
            {
                key: ' ',
                description: 'Run analysis',
                action: handleCalculate,
                enabled: calculationState === 'idle',
            },
            {
                key: 'r',
                description: 'Reset graph',
                action: () => {
                    setGraph(DEFAULT_GRAPH);
                    resetAllResults();
                },
            },
            {
                key: 'z',
                ctrl: true,
                shift: false,
                description: 'Undo',
                action: undo,
                enabled: canUndo,
            },
            {
                key: 'z',
                ctrl: true,
                shift: true,
                description: 'Redo',
                action: redo,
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

    const calculationIdRef = useRef(0);

    // Worker setup
    useEffect(() => {
        workerRef.current = new Worker(new URL('./services/worker.ts', import.meta.url), { type: 'module' });

        workerRef.current.onmessage = (e) => {
            const { type, results, error, id } = e.data;

            // Ignore results from old calculations
            if (id !== calculationIdRef.current) return;

            if (type === 'SUCCESS_COMPETITIVE') {
                setCompetitiveResults(results);
                setSelectedCompetitivePairIndex(0);
                setCalculationState('success');
                setSidebarTab('results');
            } else if (type === 'SUCCESS_ZERO_FORCING') {
                setResults(results);
                setSelectedSetIndex(0);
                setCalculationState('success');
                setSidebarTab('results');
            } else if (type === 'ERROR') {
                setError(error);
                setCalculationState('error');
            }
        };

        return () => {
            workerRef.current?.terminate();
        };
    }, []);

    const handleGraphUpdate = useCallback((newGraph: Graph) => {
        setGraph(newGraph);
        setCalculationState('idle');
        resetAllResults();
        const validNodeIds = new Set(newGraph.nodes.map(node => node.id));
        setManualBlueSet(prev => prev.filter(nodeId => validNodeIds.has(nodeId)));
        setManualRedSet(prev => prev.filter(nodeId => validNodeIds.has(nodeId)));
        // Increment ID to invalidate any pending calculations
        calculationIdRef.current++;
        // Auto-switch back to input tab when graph changes
        setSidebarTab('input');
    }, [setGraph, resetAllResults]);

    function handleCalculate(graphOverride?: Graph) {
        const graphToAnalyze = graphOverride ?? graph;
        if (graphOverride && !haveSameGraphStructure(graph, graphOverride)) {
            setGraph(graphOverride);
            const validNodeIds = new Set(graphOverride.nodes.map(node => node.id));
            setManualBlueSet(prev => prev.filter(nodeId => validNodeIds.has(nodeId)));
            setManualRedSet(prev => prev.filter(nodeId => validNodeIds.has(nodeId)));
        }

        setCalculationState('calculating');
        resetAllResults();
        setError(null);

        if (!workerRef.current) return;

        // Increment ID for new calculation
        calculationIdRef.current++;
        const id = calculationIdRef.current;
        const isManualCompetitiveCalculation =
            analysisMode === 'competitive' &&
            competitiveStarterMode === 'manual';

        if (isManualCompetitiveCalculation) {
            workerRef.current.postMessage({
                type: 'CALCULATE_MANUAL_COMPETITIVE',
                graph: graphToAnalyze,
                setBlue: manualBlueSet,
                setRed: manualRedSet,
                id
            });
        } else if (analysisMode === 'competitive') {
            workerRef.current.postMessage({ type: 'CALCULATE_COMPETITIVE', graph: graphToAnalyze, id });
        } else {
            workerRef.current.postMessage({ type: 'CALCULATE_ZERO_FORCING', graph: graphToAnalyze, mode: analysisMode, id });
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
        if (manualSelectionTarget === 'blue') {
            setManualBlueSet(prev => toggleNode(prev, nodeId));
            setManualRedSet(prev => prev.filter(id => id !== nodeId));
            return;
        }

        setManualRedSet(prev => toggleNode(prev, nodeId));
        setManualBlueSet(prev => prev.filter(id => id !== nodeId));
    }, [manualSelectionTarget]);

    const handleClearManualSets = useCallback(() => {
        setManualBlueSet([]);
        setManualRedSet([]);
        setCompetitiveResults(null);
        setSelectedCompetitivePairIndex(0);
        setSelectedPathIndex(0);
    }, []);

    const selectedResult: ResultDetail | undefined = results?.results[selectedSetIndex];
    const selectedCompetitivePair = competitiveResults?.results[selectedCompetitivePairIndex];
    const isManualCompetitiveMode =
        analysisMode === 'competitive' && competitiveStarterMode === 'manual';
    const isCompetitiveLikeMode = analysisMode === 'competitive';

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

        const applyStep = (stepIndex: number) => {
            const coloredSet = new Set(history[stepIndex]);
            setSvgNodeFills(nodeElements, nodeId => coloredSet.has(nodeId) ? '#334155' : '#fca5a5');
        };

        const currentStep = animationState?.currentStep ?? 0;
        const restoreState = () => {
            const restoreSet = new Set(history[currentStep] || selectedResult?.set || []);
            setSvgNodeFills(nodeElements, nodeId => restoreSet.has(nodeId) ? '#334155' : '#fca5a5');
        };

        await exportAllStepsUtil(svg, history.length, applyStep, restoreState, {
            transparent: transparentBg,
            filename: 'forcing-steps.zip',
        });
    }, [transparentBg, animationState, selectedResult]);

    const exportCompetitiveHistoryAsZip = useCallback(async (history: GameState[], filename: string) => {
        const svg = graphSvgRef.current;
        if (!svg || history.length === 0) return;

        const nodeElements = svg.querySelectorAll<SVGGElement>('g > g > g');

        const applyStep = (stepIndex: number) => {
            const gameState = history[stepIndex];
            setSvgNodeFills(nodeElements, nodeId => {
                const color = gameState.get(nodeId);
                return color ? competitiveNodeColors[color] || '#e5e7eb' : '#e5e7eb';
            });
        };

        const currentStep = competitiveAnimationState?.currentStep ?? 0;
        const restoreState = () => {
            const restoreGameState = history[currentStep] || history[0];
            if (!restoreGameState) return;
            setSvgNodeFills(nodeElements, nodeId => {
                const color = restoreGameState.get(nodeId);
                return color ? competitiveNodeColors[color] || '#e5e7eb' : '#e5e7eb';
            });
        };

        await exportAllStepsUtil(svg, history.length, applyStep, restoreState, {
            transparent: transparentBg,
            filename,
        });
    }, [transparentBg, competitiveAnimationState]);

    const handleExportAllCompetitiveSteps = useCallback(async (history: GameState[]) => {
        await exportCompetitiveHistoryAsZip(history, 'forcing-steps.zip');
    }, [exportCompetitiveHistoryAsZip]);

    const handleSetAnalysisMode = useCallback((mode: AnalysisMode) => {
        setAnalysisMode(mode);
        resetAllResults();
        setCalculationState('idle');
        setSelectedPathIndex(0);
        setSelectedCompetitivePairIndex(0);
        setManualSelectionTarget('blue');
        const isNextManualCompetitiveMode = mode === 'competitive' && competitiveStarterMode === 'manual';
        if (!isNextManualCompetitiveMode) {
            setManualBlueSet([]);
            setManualRedSet([]);
        }
    }, [competitiveStarterMode, resetAllResults]);

    const handleSetInputMode = useCallback((mode: 'manual' | 'visual') => {
        setInputMode(mode);
        if (mode !== 'visual') setVisualEditorTool('select');
    }, []);

    // Command palette
    const handleResetGraph = useCallback(() => {
        setGraph(DEFAULT_GRAPH);
        resetAllResults();
    }, [setGraph, resetAllResults]);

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
        <div className="min-h-screen flex flex-col">
            {/* Header */}
            <header className="bg-st-red-700 shadow-md sticky top-0 z-10">
                <div className="w-full px-3 sm:px-4.5 lg:px-6">
                    <div className="relative flex justify-between items-center py-2.25">
                        <div className="flex items-center z-10">
                            <img src="/st-thomas-logo.png" alt="University of St. Thomas Logo" className="h-10.5 w-auto" />
                        </div>

                        <h1 className="absolute left-1/2 -translate-x-1/2 text-[15px] sm:text-lg font-bold text-white tracking-tight whitespace-nowrap">Zero Forcing Set Analyzer</h1>

                        <div className="flex items-center space-x-1.5 z-10">
                            <button
                                onClick={toggleTheme}
                                className="text-white/90 hover:text-white transition-colors p-1.5 rounded-md hover:bg-white/10"
                                aria-label="Toggle theme"
                            >
                                {theme === 'dark' ? <Sun className="h-[15px] w-[15px]" /> : <Moon className="h-[15px] w-[15px]" />}
                            </button>
                            <a
                                href="https://github.com/tjvo1811/zero-forcing-set-analyzer-ver.-2"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-white/90 hover:text-white transition-colors p-1.5 rounded-md hover:bg-white/10"
                                aria-label="View on GitHub"
                            >
                                <GithubIcon className="h-[18px] w-[18px]" />
                            </a>
                        </div>
                    </div>
                </div>
            </header>

            {/* Main content wrapper - gets dark mode */}
            <div className={`flex-grow flex flex-col ${theme === 'dark' ? 'dark bg-slate-900 text-slate-100' : 'bg-slate-50 text-slate-800'}`}>
            {/* Main content */}
            <main className="flex-grow w-full max-w-screen-2xl mx-auto p-4 sm:p-6 lg:p-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-full min-w-0">
                    {/* Sidebar */}
                    <div className="lg:col-span-3 space-y-4 min-w-0">
                                <div className="card overflow-hidden min-w-0">
                                    <div className="flex border-b border-slate-200 dark:border-slate-700">
                                        <button
                                            onClick={() => setSidebarTab('input')}
                                            className={`flex-1 py-2 px-2 text-xs font-medium text-center transition-colors relative min-w-0 ${sidebarTab === 'input'
                                                ? 'bg-white dark:bg-slate-800 text-st-red-700 dark:text-st-red-400'
                                                : 'bg-slate-50 dark:bg-slate-900 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                }`}
                                        >
                                            Input
                                            {sidebarTab === 'input' && (
                                                <div
                                                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-st-red-700 dark:bg-st-red-400"
                                                />
                                            )}
                                        </button>
                                        <button
                                            onClick={() => setSidebarTab('results')}
                                            disabled={!results && !competitiveResults}
                                            className={`flex-1 py-2 px-2 text-xs font-medium text-center transition-colors relative min-w-0 ${sidebarTab === 'results'
                                                ? 'bg-white dark:bg-slate-800 text-st-red-700 dark:text-st-red-400'
                                                : 'bg-slate-50 dark:bg-slate-900 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed'
                                                }`}
                                        >
                                            Results
                                            {sidebarTab === 'results' && (
                                                <div
                                                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-st-red-700 dark:bg-st-red-400"
                                                />
                                            )}
                                        </button>
                                    </div>

                                    <div className="p-0 relative overflow-hidden min-w-0">
                                            {sidebarTab === 'input' && (
                                                <div
                                                    className="p-3 custom-scrollbar max-h-[calc(100vh-200px)] overflow-y-auto overflow-x-hidden min-w-0"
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
                                                        setCompetitiveStarterMode={setCompetitiveStarterMode}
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
                                                    className="p-3 custom-scrollbar max-h-[calc(100vh-200px)] overflow-y-auto overflow-x-hidden min-w-0"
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
                    <div className="lg:col-span-9 card p-4 flex flex-col min-h-[500px] lg:min-h-0">
                        <div className="flex justify-between items-center mb-2">
                            <div className="flex items-center gap-3">
                                <h2 className="text-lg font-semibold text-slate-700 dark:text-slate-300">Graph Visualization</h2>
                                <GraphPresets onSelectGraph={handleGraphUpdate} />
                            </div>
                            <div className="flex items-center space-x-2 text-xs text-slate-500 dark:text-slate-400">
                                {canUndo && (
                                    <button onClick={undo} className="btn-icon" title="Undo (Ctrl+Z)">
                                        Undo
                                    </button>
                                )}
                                {canRedo && (
                                    <button onClick={redo} className="btn-icon" title="Redo (Ctrl+Shift+Z)">
                                        Redo
                                    </button>
                                )}
                            </div>
                        </div>
                        <div className="flex-grow w-full h-full relative">
                            <GraphDisplay
                                graph={graph}
                                coloredNodes={new Set(animationState?.history[animationState.currentStep] || selectedResult?.set || [])}
                                highlightedNodes={new Set(selectedResult?.set || [])}
                                isAnimating={!!animationState?.isPlaying}
                                inputMode={inputMode}
                                visualEditorTool={visualEditorTool}
                                setVisualEditorTool={setVisualEditorTool}
                                onGraphUpdate={handleGraphUpdate}
                                analysisMode={analysisMode}
                                gameState={currentGameState}
                                initialBlue={new Set(
                                    isManualCompetitiveMode
                                        ? (selectedCompetitivePair?.setBlue ?? manualBlueSet)
                                        : (selectedCompetitivePair?.setBlue ?? [])
                                )}
                                initialRed={new Set(
                                    isManualCompetitiveMode
                                        ? (selectedCompetitivePair?.setRed ?? manualRedSet)
                                        : (selectedCompetitivePair?.setRed ?? [])
                                )}
                                competitiveStarterMode={competitiveStarterMode}
                                manualSelectionTarget={manualSelectionTarget}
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
            <footer className="bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 px-4 py-2">
                <div className="max-w-screen-2xl mx-auto flex justify-between items-center text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-4">
                        <span>
                            Mode: <span className="font-medium text-st-red-700 dark:text-st-red-400">{analysisModeLabels[analysisMode]}</span>
                        </span>
                        {inputMode === 'visual' && (
                            <span>Tool: <span className="font-medium">{visualEditorTool}</span></span>
                        )}
                        <button 
                            onClick={() => commandPalette.setIsOpen(true)}
                            className="flex items-center gap-1.5 px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors"
                        >
                            <span>Commands</span>
                            <kbd className="text-[10px] font-medium px-1 py-0.5 bg-slate-200 dark:bg-slate-600 rounded">⌘K</kbd>
                        </button>
                    </div>
                    <div>
                        Vertices: <span className="font-medium">{graph.nodes.length}</span> |
                        Edges: <span className="font-medium">{graph.edges.length}</span>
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
