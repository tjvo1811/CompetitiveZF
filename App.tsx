
import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { GoogleGenAI } from "@google/genai";
import { Moon, Sun, PanelLeftClose, PanelLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import type { Graph, CalculationResult, ResultDetail, AnalysisMode, CompetitiveCalculationResult, GameState, NodeColor, CompetitiveResultDetail } from './types';
import { getGraphFromImage } from './services/geminiService';
import GraphInput from './components/GraphInput';
import GraphDisplay from './components/GraphDisplay';
import ResultsDisplay from './components/ResultsDisplay';
import CommandPalette, { useCommandPalette } from './components/CommandPalette';
import { GithubIcon } from './components/IconComponents';
import { GraphPresets } from './components/GraphPresets';
import { useAppStore } from './stores/appStore';
import { useUndoRedo } from './hooks/useUndoRedo';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { exportAllSteps as exportAllStepsUtil, svgToPng, downloadBlob } from './utils/exportGraph';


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
    competitive: 'Competitive Propagation',
    simultaneousCompetitive: 'Simultaneous Competitive Propagation',
    competitiveBalanced: 'Balanced Competitive Propagation',
    manualDisjoint: 'Manual Disjoint Sets',
    manualBalanced: 'Manual Balanced Competitive',
};

const App: React.FC = () => {
    // App store
    const {
        theme,
        toggleTheme,
        sidebarCollapsed,
        toggleSidebar,
        animationSpeed,
    } = useAppStore();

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
    const [inputMode, setInputMode] = useState<'manual' | 'image' | 'visual'>('manual');
    const [visualEditorTool, setVisualEditorTool] = useState<'select' | 'addNode' | 'addEdge' | 'remove'>('select');
    const [analysisMode, setAnalysisMode] = useState<AnalysisMode>('efficient');
    const [competitiveStarterMode, setCompetitiveStarterMode] = useState<'automatic' | 'manual'>('automatic');
    const [animationState, setAnimationState] = useState<{ isPlaying: boolean; currentStep: number; history: string[][] } | null>(null);
    const [competitiveAnimationState, setCompetitiveAnimationState] = useState<{ isPlaying: boolean; currentStep: number } | null>(null);
    const [playModeState, setPlayModeState] = useState<{ isActive: boolean; currentStep: number; userPath: GameState[] } | null>(null);
    const [sidebarTab, setSidebarTab] = useState<'input' | 'results'>('input');
    const [manualBlueSet, setManualBlueSet] = useState<string[]>([]);
    const [manualRedSet, setManualRedSet] = useState<string[]>([]);
    const [manualSelectionTarget, setManualSelectionTarget] = useState<NodeColor>('blue');
    const [transparentBg, setTransparentBg] = useState(false);
    const graphSvgRef = useRef<SVGSVGElement | null>(null);
    const svgRefCallback = useCallback((el: SVGSVGElement | null) => {
        graphSvgRef.current = el;
    }, []);

    const ai = useMemo(() => {
        const apiKey = process.env.API_KEY;
        if (apiKey) {
            console.log("Gemini API key loaded successfully");
            return new GoogleGenAI({ apiKey });
        } else {
            console.warn("Gemini API key not found. Please check your .env.local file.");
            return null;
        }
    }, []);
    const workerRef = React.useRef<Worker | null>(null);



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
        setPlayModeState(null);
        setError(null);
    }, []);

    const calculationIdRef = React.useRef(0);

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

    function handleCalculate() {
        setCalculationState('calculating');
        resetAllResults();
        setError(null);

        if (!workerRef.current) return;

        // Increment ID for new calculation
        calculationIdRef.current++;
        const id = calculationIdRef.current;
        const isLegacyManualDisjointMode = analysisMode === 'manualDisjoint';
        const isLegacyManualBalancedMode = analysisMode === 'manualBalanced';
        const useManualDisjoint = analysisMode === 'competitive' && competitiveStarterMode === 'manual';
        const useManualSimultaneous = analysisMode === 'simultaneousCompetitive' && competitiveStarterMode === 'manual';
        const useManualBalanced = analysisMode === 'competitiveBalanced' && competitiveStarterMode === 'manual';

        if (isLegacyManualDisjointMode || useManualDisjoint) {
            workerRef.current.postMessage({
                type: 'CALCULATE_MANUAL_COMPETITIVE',
                graph,
                setBlue: manualBlueSet,
                setRed: manualRedSet,
                id
            });
        } else if (useManualSimultaneous) {
            workerRef.current.postMessage({
                type: 'CALCULATE_MANUAL_SIMULTANEOUS_COMPETITIVE',
                graph,
                setBlue: manualBlueSet,
                setRed: manualRedSet,
                id
            });
        } else if (isLegacyManualBalancedMode || useManualBalanced) {
            workerRef.current.postMessage({
                type: 'CALCULATE_MANUAL_BALANCED_COMPETITIVE',
                graph,
                setBlue: manualBlueSet,
                setRed: manualRedSet,
                id
            });
        } else if (analysisMode === 'simultaneousCompetitive') {
            workerRef.current.postMessage({ type: 'CALCULATE_SIMULTANEOUS_COMPETITIVE', graph, id });
        } else if (analysisMode === 'competitiveBalanced') {
            workerRef.current.postMessage({ type: 'CALCULATE_COMPETITIVE_BALANCED', graph, id });
        } else if (analysisMode === 'competitive') {
            workerRef.current.postMessage({ type: 'CALCULATE_COMPETITIVE', graph, id });
        } else {
            workerRef.current.postMessage({ type: 'CALCULATE_ZERO_FORCING', graph, mode: analysisMode, id });
        }
    }

    const handleImageAnalysis = useCallback(async (file: File) => {
        if (!ai) {
            setError("Gemini API key is not configured. Please add your API key to the environment variables.");
            setCalculationState('error');
            return;
        }
        
        setCalculationState('calculating');
        resetAllResults();
        setError(null);
        
        try {
            const newGraph = await getGraphFromImage(ai, file);
            
            // Validate that we got a meaningful graph
            if (!newGraph.nodes || newGraph.nodes.length === 0) {
                setError("No graph could be detected in the image. Please ensure the image clearly shows vertices and edges.");
                setCalculationState('error');
                return;
            }
            
            handleGraphUpdate(newGraph);
            setCalculationState('idle');
        } catch (e: any) {
            // Use the error message directly - it should already be specific from geminiService
            let errorMessage = e?.message || "Failed to analyze image. Please check the browser console for more details.";
            
            // Log the full error for debugging
            console.error("Image analysis error:", e);
            
            setError(errorMessage);
            setCalculationState('error');
        }
    }, [ai, handleGraphUpdate, resetAllResults]);

    const handleSelectSet = useCallback((index: number) => {
        setSelectedSetIndex(index);
        setAnimationState(null);
    }, []);

    const handleSelectCompetitivePair = useCallback((index: number) => {
        setSelectedCompetitivePairIndex(index);
        setSelectedPathIndex(0); // Reset path index when pair changes
        setCompetitiveAnimationState(null);
        setPlayModeState(null); // Reset play mode when pair changes
    }, []);

    const handleResetCompetition = useCallback(() => {
        setCompetitiveAnimationState(prev => prev ? { ...prev, isPlaying: false, currentStep: 0 } : null);
    }, []);

    const handleManualSetNodeToggle = useCallback((nodeId: string) => {
        if (manualSelectionTarget === 'blue') {
            setManualBlueSet(prev => prev.includes(nodeId) ? prev.filter(id => id !== nodeId) : [...prev, nodeId]);
            setManualRedSet(prev => prev.filter(id => id !== nodeId));
            return;
        }

        setManualRedSet(prev => prev.includes(nodeId) ? prev.filter(id => id !== nodeId) : [...prev, nodeId]);
        setManualBlueSet(prev => prev.filter(id => id !== nodeId));
    }, [manualSelectionTarget]);

    const handleClearManualSets = useCallback(() => {
        setManualBlueSet([]);
        setManualRedSet([]);
        setPlayModeState(null);
        setCompetitiveResults(null);
        setSelectedCompetitivePairIndex(0);
        setSelectedPathIndex(0);
    }, []);

    const selectedResult: ResultDetail | undefined = useMemo(() => results?.results[selectedSetIndex], [results, selectedSetIndex]);
    const selectedCompetitivePair = useMemo(() => competitiveResults?.results[selectedCompetitivePairIndex], [competitiveResults, selectedCompetitivePairIndex]);
    const isManualCompetitiveMode = analysisMode === 'manualDisjoint' || analysisMode === 'manualBalanced';
    const isIntegratedManualCompetitiveMode =
        (analysisMode === 'competitive' || analysisMode === 'simultaneousCompetitive' || analysisMode === 'competitiveBalanced') && competitiveStarterMode === 'manual';
    const isCompetitiveLikeMode =
        analysisMode === 'competitive' ||
        analysisMode === 'simultaneousCompetitive' ||
        analysisMode === 'competitiveBalanced' ||
        isManualCompetitiveMode;

    const currentGameState: GameState | null = useMemo(() => {
        if (!isCompetitiveLikeMode || !selectedCompetitivePair) return null;
        
        // Use play mode path if active, otherwise use animation state
        if (playModeState?.isActive && playModeState.userPath.length > 0) {
            return playModeState.userPath[playModeState.currentStep] || null;
        }
        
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
    }, [isCompetitiveLikeMode, selectedCompetitivePair, competitiveAnimationState, selectedPathIndex, playModeState]);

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

        const nodeElements = svg.querySelectorAll('g > g > g');

        const applyStep = (stepIndex: number) => {
            const coloredSet = new Set(history[stepIndex]);
            nodeElements.forEach((g) => {
                const circle = g.querySelector('circle');
                const text = g.querySelector('text');
                if (!circle || !text) return;
                const nodeId = text.textContent || '';
                circle.setAttribute('fill', coloredSet.has(nodeId) ? '#334155' : '#fca5a5');
            });
        };

        const currentStep = animationState?.currentStep ?? 0;
        const restoreState = () => {
            const restoreSet = new Set(history[currentStep] || selectedResult?.set || []);
            nodeElements.forEach((g) => {
                const circle = g.querySelector('circle');
                const text = g.querySelector('text');
                if (!circle || !text) return;
                const nodeId = text.textContent || '';
                circle.setAttribute('fill', restoreSet.has(nodeId) ? '#334155' : '#fca5a5');
            });
        };

        await exportAllStepsUtil(svg, history.length, applyStep, restoreState, {
            transparent: transparentBg,
            filename: 'forcing-steps.zip',
        });
    }, [transparentBg, animationState, selectedResult]);

    const exportCompetitiveHistoryAsZip = useCallback(async (history: GameState[], filename: string) => {
        const svg = graphSvgRef.current;
        if (!svg || history.length === 0) return;

        const nodeElements = svg.querySelectorAll('g > g > g');

        const colorMap: Record<string, string> = {
            blue: '#2563eb',
            red: '#dc2626',
            purple: '#9333ea',
        };

        const applyStep = (stepIndex: number) => {
            const gameState = history[stepIndex];
            nodeElements.forEach((g) => {
                const circle = g.querySelector('circle');
                const text = g.querySelector('text');
                if (!circle || !text) return;
                const nodeId = text.textContent || '';
                const color = gameState.get(nodeId);
                circle.setAttribute('fill', color ? colorMap[color] || '#e5e7eb' : '#e5e7eb');
            });
        };

        const currentStep = competitiveAnimationState?.currentStep ?? 0;
        const restoreState = () => {
            const restoreGameState = history[currentStep] || history[0];
            if (!restoreGameState) return;
            nodeElements.forEach((g) => {
                const circle = g.querySelector('circle');
                const text = g.querySelector('text');
                if (!circle || !text) return;
                const nodeId = text.textContent || '';
                const color = restoreGameState.get(nodeId);
                circle.setAttribute('fill', color ? colorMap[color] || '#e5e7eb' : '#e5e7eb');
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

    const handleExportPlayModeSteps = useCallback(async (history: GameState[]) => {
        await exportCompetitiveHistoryAsZip(history, 'play-mode-steps.zip');
    }, [exportCompetitiveHistoryAsZip]);

    const handleSetAnalysisMode = useCallback((mode: AnalysisMode) => {
        if (mode === 'manualDisjoint') {
            setAnalysisMode('competitive');
            setCompetitiveStarterMode('manual');
        } else if (mode === 'manualBalanced') {
            setAnalysisMode('competitiveBalanced');
            setCompetitiveStarterMode('manual');
        } else {
            setAnalysisMode(mode);
        }
        resetAllResults();
        setCalculationState('idle');
        setSelectedPathIndex(0);
        setSelectedCompetitivePairIndex(0);
        setManualSelectionTarget('blue');
        const isNextManualCompetitiveMode =
            mode === 'manualDisjoint' ||
            mode === 'manualBalanced' ||
            ((mode === 'competitive' || mode === 'simultaneousCompetitive' || mode === 'competitiveBalanced') && competitiveStarterMode === 'manual');
        if (!isNextManualCompetitiveMode) {
            setManualBlueSet([]);
            setManualRedSet([]);
        }
    }, [competitiveStarterMode, resetAllResults]);

    const handleSetInputMode = useCallback((mode: 'manual' | 'image' | 'visual') => {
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
                <div className="w-full px-4 sm:px-6 lg:px-8">
                    <div className="relative flex justify-between items-center py-3">
                        <div className="flex items-center space-x-3 z-10">
                            <button
                                onClick={toggleSidebar}
                                className="text-white/90 hover:text-white transition-colors p-2 rounded-lg hover:bg-white/10"
                                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                            >
                                {sidebarCollapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
                            </button>
                            <img src="/st-thomas-logo.png" alt="University of St. Thomas Logo" className="h-14 w-auto" />
                        </div>

                        <h1 className="absolute left-1/2 -translate-x-1/2 text-xl sm:text-2xl font-bold text-white tracking-tight whitespace-nowrap">Zero Forcing Set Analyzer</h1>

                        <div className="flex items-center space-x-2 z-10">
                            <button
                                onClick={toggleTheme}
                                className="text-white/90 hover:text-white transition-colors p-2 rounded-lg hover:bg-white/10"
                                aria-label="Toggle theme"
                            >
                                {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                            </button>
                            <a
                                href="https://github.com/tjvo1811/zero-forcing-set-analyzer-ver.-2"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-white/90 hover:text-white transition-colors p-2 rounded-lg hover:bg-white/10"
                                aria-label="View on GitHub"
                            >
                                <GithubIcon className="h-6 w-6" />
                            </a>
                        </div>
                    </div>
                </div>
            </header>

            {/* Main content wrapper - gets dark mode */}
            <div className={`flex-grow flex flex-col ${theme === 'dark' ? 'dark bg-slate-900 text-slate-100' : 'bg-slate-50 text-slate-800'}`}>
            {/* Main content */}
            <main className="flex-grow w-full max-w-screen-2xl mx-auto p-4 sm:p-6 lg:p-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-full">
                    {/* Sidebar */}
                    <AnimatePresence mode="wait">
                        {!sidebarCollapsed && (
                            <motion.div
                                key="sidebar"
                                initial={{ opacity: 0, x: -20, width: 0 }}
                                animate={{ opacity: 1, x: 0, width: 'auto' }}
                                exit={{ opacity: 0, x: -20, width: 0 }}
                                transition={{ duration: 0.3, ease: 'easeInOut' }}
                                className="lg:col-span-3 space-y-6"
                            >
                                <div className="card overflow-hidden">
                                    <div className="flex border-b border-slate-200 dark:border-slate-700">
                                        <button
                                            onClick={() => setSidebarTab('input')}
                                            className={`flex-1 py-3 px-4 text-sm font-medium text-center transition-colors relative ${sidebarTab === 'input'
                                                ? 'bg-white dark:bg-slate-800 text-st-red-700 dark:text-st-red-400'
                                                : 'bg-slate-50 dark:bg-slate-900 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                }`}
                                        >
                                            Input & Settings
                                            {sidebarTab === 'input' && (
                                                <motion.div
                                                    layoutId="activeTab"
                                                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-st-red-700 dark:bg-st-red-400"
                                                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                                                />
                                            )}
                                        </button>
                                        <button
                                            onClick={() => setSidebarTab('results')}
                                            disabled={!results && !competitiveResults}
                                            className={`flex-1 py-3 px-4 text-sm font-medium text-center transition-colors relative ${sidebarTab === 'results'
                                                ? 'bg-white dark:bg-slate-800 text-st-red-700 dark:text-st-red-400'
                                                : 'bg-slate-50 dark:bg-slate-900 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed'
                                                }`}
                                        >
                                            Results
                                            {sidebarTab === 'results' && (
                                                <motion.div
                                                    layoutId="activeTab"
                                                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-st-red-700 dark:bg-st-red-400"
                                                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                                                />
                                            )}
                                        </button>
                                    </div>

                                    <div className="p-0 relative overflow-hidden">
                                        <AnimatePresence mode="wait">
                                            {sidebarTab === 'input' && (
                                                <motion.div
                                                    key="input-tab"
                                                    initial={{ opacity: 0, x: -10 }}
                                                    animate={{ opacity: 1, x: 0 }}
                                                    exit={{ opacity: 0, x: 10 }}
                                                    transition={{ duration: 0.2 }}
                                                    className="p-6 custom-scrollbar max-h-[calc(100vh-200px)] overflow-y-auto"
                                                >
                                                    <GraphInput
                                                        onGraphUpdate={handleGraphUpdate}
                                                        onCalculate={handleCalculate}
                                                        onImageAnalysis={handleImageAnalysis}
                                                        isCalculating={calculationState === 'calculating'}
                                                        geminiAvailable={!!ai}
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
                                                    <AnimatePresence>
                                                        {calculationState === 'error' && (
                                                            <motion.div
                                                                initial={{ opacity: 0, y: -10 }}
                                                                animate={{ opacity: 1, y: 0 }}
                                                                exit={{ opacity: 0, y: -10 }}
                                                                className="mt-4 bg-red-100 dark:bg-red-900/30 border-l-4 border-red-500 text-red-700 dark:text-red-300 p-4 rounded-md"
                                                                role="alert"
                                                            >
                                                                <p className="font-bold">Error</p>
                                                                <p>{error}</p>
                                                            </motion.div>
                                                        )}
                                                    </AnimatePresence>
                                                </motion.div>
                                            )}

                                            {sidebarTab === 'results' && (results || competitiveResults) && (
                                                <motion.div
                                                    key="results-tab"
                                                    initial={{ opacity: 0, x: 10 }}
                                                    animate={{ opacity: 1, x: 0 }}
                                                    exit={{ opacity: 0, x: -10 }}
                                                    transition={{ duration: 0.2 }}
                                                    className="p-6 custom-scrollbar max-h-[calc(100vh-200px)] overflow-y-auto"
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
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Graph visualization */}
                    <motion.div
                        layout
                        transition={{ duration: 0.3, ease: 'easeInOut' }}
                        className={`${sidebarCollapsed ? 'lg:col-span-12' : 'lg:col-span-9'} card p-4 flex flex-col min-h-[500px] lg:min-h-0`}
                    >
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
                                    (isManualCompetitiveMode || isIntegratedManualCompetitiveMode)
                                        ? (selectedCompetitivePair?.setBlue ?? manualBlueSet)
                                        : (selectedCompetitivePair?.setBlue ?? [])
                                )}
                                initialRed={new Set(
                                    (isManualCompetitiveMode || isIntegratedManualCompetitiveMode)
                                        ? (selectedCompetitivePair?.setRed ?? manualRedSet)
                                        : (selectedCompetitivePair?.setRed ?? [])
                                )}
                                competitiveStarterMode={competitiveStarterMode}
                                playModeState={playModeState}
                                setPlayModeState={setPlayModeState}
                                selectedCompetitivePair={selectedCompetitivePair}
                                selectedPathIndex={selectedPathIndex}
                                manualSelectionTarget={manualSelectionTarget}
                                onManualSetNodeToggle={handleManualSetNodeToggle}
                                transparentBg={transparentBg}
                                onTransparentBgChange={setTransparentBg}
                                svgRefCallback={svgRefCallback}
                                onExportPlayModeSteps={handleExportPlayModeSteps}
                            />
                        </div>
                    </motion.div>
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
