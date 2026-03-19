import React, { useEffect, useRef, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { CalculationResult, CompetitiveCalculationResult, AnalysisMode, GameState } from '../types';
import { PlayIcon, PauseIcon, RewindIcon, InfoIcon, ChevronLeftIcon, ChevronRightIcon, ChevronDownIcon, SearchIcon, XIcon, FilmIcon } from './IconComponents';

// Animation variants
const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
        opacity: 1,
        transition: {
            staggerChildren: 0.08,
            delayChildren: 0.1,
        },
    },
};

const itemVariants = {
    hidden: { opacity: 0, y: 10 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};

const statsVariants = {
    hidden: { opacity: 0, scale: 0.9 },
    visible: { opacity: 1, scale: 1, transition: { duration: 0.4, ease: 'easeOut' } },
};

interface ResultsDisplayProps {
    results: CalculationResult | null;
    competitiveResults: CompetitiveCalculationResult | null;
    onAnimate: () => void;
    animationState: { isPlaying: boolean; currentStep: number; history: string[][] } | null;
    setAnimationState: React.Dispatch<React.SetStateAction<{ isPlaying: boolean; currentStep: number; history: string[][] } | null>>;
    analysisMode: AnalysisMode;
    selectedSetIndex: number;
    onSelectSet: (index: number) => void;
    selectedCompetitivePairIndex: number;
    onSelectCompetitivePair: (index: number) => void;
    onResetCompetition: () => void;
    gameState: GameState | null;
    competitiveAnimationState: { isPlaying: boolean; currentStep: number; } | null;
    setCompetitiveAnimationState: React.Dispatch<React.SetStateAction<{ isPlaying: boolean; currentStep: number; } | null>>;
    onStartCompetitiveAnimation: () => void;
    selectedPathIndex?: number;
    onSelectPath?: (index: number) => void;
    onExportAllStandardSteps?: (history: string[][]) => Promise<void>;
    onExportAllCompetitiveSteps?: (history: GameState[]) => Promise<void>;
}

function getCompetitiveModeContent(analysisMode: AnalysisMode) {
    switch (analysisMode) {
        case 'simultaneousCompetitive':
            return {
                title: 'Simultaneous Competitive Analysis',
                pairLabel: 'Simultaneous Pair(s)',
                emptyStateMessage: 'No disjoint efficient sets found for simultaneous competitive propagation.',
            };
        case 'competitiveBalanced':
            return {
                title: 'Balanced Competitive Analysis',
                pairLabel: 'Balanced Pair(s)',
                emptyStateMessage: 'No balanced pairs found where the combined red/blue starters are a valid zero-forcing set.',
            };
        case 'manualDisjoint':
            return {
                title: 'Manual Disjoint Analysis',
                pairLabel: 'Manual Disjoint Pair(s)',
                emptyStateMessage: 'No valid manual disjoint pair is available for the current selection.',
            };
        case 'manualBalanced':
            return {
                title: 'Manual Balanced Competitive Analysis',
                pairLabel: 'Manual Balanced Pair(s)',
                emptyStateMessage: 'No valid manual balanced pair is available where Blue union Red is a zero-forcing set.',
            };
        case 'competitive':
        default:
            return {
                title: 'Competitive Analysis',
                pairLabel: 'Disjoint Pair(s)',
                emptyStateMessage: 'No disjoint efficient sets found.',
            };
    }
}

const ResultsDisplay: React.FC<ResultsDisplayProps> = (props) => {
    if (props.analysisMode === 'competitive' || props.analysisMode === 'simultaneousCompetitive' || props.analysisMode === 'competitiveBalanced' || props.analysisMode === 'manualDisjoint' || props.analysisMode === 'manualBalanced') {
        return <CompetitiveDisplay {...props} />;
    }
    return <StandardDisplay {...props} />;
};

const CompetitiveDisplay: React.FC<ResultsDisplayProps> = ({
    competitiveResults,
    analysisMode,
    selectedCompetitivePairIndex,
    onSelectCompetitivePair,
    onResetCompetition,
    gameState,
    competitiveAnimationState,
    setCompetitiveAnimationState,
    onStartCompetitiveAnimation,
    selectedPathIndex: externalSelectedPathIndex,
    onSelectPath,
    onExportAllCompetitiveSteps
}) => {
    const intervalRef = useRef<number | null>(null);
    const [isInfoExpanded, setIsInfoExpanded] = React.useState(false);
    const [isExportingSteps, setIsExportingSteps] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [internalSelectedPathIndex, setInternalSelectedPathIndex] = useState(0);
    const [competitiveSubTab, setCompetitiveSubTab] = useState<'complete' | 'incomplete'>('complete');
    const [showReversalsOnly, setShowReversalsOnly] = useState(false);
    
    // Use external path index if provided, otherwise use internal state
    const selectedPathIndex = externalSelectedPathIndex !== undefined ? externalSelectedPathIndex : internalSelectedPathIndex;
    const setSelectedPathIndex = onSelectPath || setInternalSelectedPathIndex;
    const { title, pairLabel, emptyStateMessage } = getCompetitiveModeContent(analysisMode);
    const isSimultaneousMode = analysisMode === 'simultaneousCompetitive';

    // Clear search and reset sub-tab when results change
    useEffect(() => {
        setSearchQuery('');
        setCompetitiveSubTab('complete');
        setShowReversalsOnly(false);
    }, [competitiveResults]);

    const mutualReversalCount = useMemo(() => {
        if (!competitiveResults) return 0;
        return competitiveResults.results.filter(pair => pair.isMutualReversal).length;
    }, [competitiveResults]);

    // Compute sub-tab counts (before search filtering) for badge display
    const subTabCounts = useMemo(() => {
        if (!competitiveResults) return { complete: 0, incomplete: 0 };
        let complete = 0;
        let incomplete = 0;
        for (const pair of competitiveResults.results) {
            const paths = pair.allPaths && pair.allPaths.length > 0 ? pair.allPaths : [];
            const hasComplete = paths.some(p => p.fillsGraph);
            const hasIncomplete = paths.some(p => !p.fillsGraph);
            if (hasComplete) complete++;
            if (hasIncomplete) incomplete++;
        }
        return { complete, incomplete };
    }, [competitiveResults]);

    // Filter results based on sub-tab and search query.
    // Each pair is transformed to only contain paths matching the active sub-tab.
    // Pairs with zero matching paths for the active sub-tab are excluded.
    const filteredPairs = useMemo(() => {
        if (!competitiveResults) return [];

        const isComplete = competitiveSubTab === 'complete';

        // Step 1: Filter each pair's paths by sub-tab, keep only pairs with matching paths
        const tabFiltered = competitiveResults.results
            .map((pair, i) => {
                const paths = pair.allPaths && pair.allPaths.length > 0 ? pair.allPaths : [];
                const matchingPaths = paths.filter(p => isComplete ? p.fillsGraph : !p.fillsGraph);
                return { ...pair, allPaths: matchingPaths, originalIndex: i };
            })
            .filter(pair => pair.allPaths.length > 0);

        const reversalFiltered = showReversalsOnly
            ? tabFiltered.filter(pair => pair.isMutualReversal === true)
            : tabFiltered;

        // Step 2: Apply search query
        const query = searchQuery.trim().toLowerCase();
        if (!query) return reversalFiltered;

        const searchNodes = query.split(/[\s,]+/).filter(n => n.length > 0);
        if (searchNodes.length === 0) return reversalFiltered;

        return reversalFiltered.filter(pair => {
            const allNodes = [...pair.setBlue, ...pair.setRed].map(n => n.toLowerCase());
            return searchNodes.every(searchNode => allNodes.includes(searchNode));
        });
    }, [competitiveResults, searchQuery, competitiveSubTab, showReversalsOnly]);

    const visiblePairCountBeforeSearch = useMemo(() => {
        if (!competitiveResults) return 0;
        const isComplete = competitiveSubTab === 'complete';
        const countAfterTab = competitiveResults.results.filter(pair => {
            const paths = pair.allPaths && pair.allPaths.length > 0 ? pair.allPaths : [];
            return paths.some(p => (isComplete ? p.fillsGraph : !p.fillsGraph));
        });
        if (!showReversalsOnly) return countAfterTab.length;
        return countAfterTab.filter(pair => pair.isMutualReversal === true).length;
    }, [competitiveResults, competitiveSubTab, showReversalsOnly]);

    // Auto-select first visible pair when switching sub-tabs if current selection is not visible
    useEffect(() => {
        if (filteredPairs.length === 0) return;
        const currentVisible = filteredPairs.some(p => p.originalIndex === selectedCompetitivePairIndex);
        if (!currentVisible) {
            onSelectCompetitivePair(filteredPairs[0].originalIndex);
        }
    }, [competitiveSubTab, filteredPairs]);

    const selectedPair = competitiveResults?.results[selectedCompetitivePairIndex];

    // Reset path index when pair changes (play mode uses selected pair's default path)
    useEffect(() => {
        setSelectedPathIndex(0);
    }, [selectedCompetitivePairIndex]);

    // Get the currently selected path
    const selectedPath = useMemo(() => {
        if (!selectedPair) return null;
        if (selectedPair.allPaths && selectedPair.allPaths.length > 0) {
            return selectedPair.allPaths[selectedPathIndex] || selectedPair.allPaths[0];
        }
        // Fallback to default history if allPaths is not available
        return {
            pathId: 'Path 1',
            history: selectedPair.history,
            choices: [],
            fillsGraph: false
        };
    }, [selectedPair, selectedPathIndex]);

    // Get the history to use (from selected path or default)
    const currentHistory = selectedPath?.history || selectedPair?.history || [];

    useEffect(() => {
        if (competitiveAnimationState?.isPlaying) {
            intervalRef.current = window.setInterval(() => {
                setCompetitiveAnimationState!(prev => {
                    if (!prev || !currentHistory.length) return null;
                    const nextStep = prev.currentStep + 1;
                    if (nextStep >= currentHistory.length) {
                        clearInterval(intervalRef.current!);
                        return { ...prev, isPlaying: false, currentStep: currentHistory.length - 1 };
                    }
                    return { ...prev, currentStep: nextStep };
                });
            }, 1000);
        } else if (intervalRef.current) {
            clearInterval(intervalRef.current);
        }
        return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
    }, [competitiveAnimationState?.isPlaying, setCompetitiveAnimationState, currentHistory]);

    const handlePlayPause = () => {
        if (!competitiveAnimationState) onStartCompetitiveAnimation();
        else setCompetitiveAnimationState!(prev => prev ? { ...prev, isPlaying: !prev.isPlaying } : null);
    };

    const handlePreviousStep = () => setCompetitiveAnimationState!(prev => prev ? { ...prev, isPlaying: false, currentStep: Math.max(0, prev.currentStep - 1) } : null);

    const handleNextStep = () => {
        setCompetitiveAnimationState!(prev => {
            if (!currentHistory.length) return null;
            if (!prev) return { isPlaying: false, currentStep: 1 };
            return { ...prev, isPlaying: false, currentStep: Math.min(currentHistory.length - 1, prev.currentStep + 1) };
        });
    };

    const handleExportAllSteps = async () => {
        if (!onExportAllCompetitiveSteps || currentHistory.length === 0 || isExportingSteps) return;
        setIsExportingSteps(true);
        try {
            await onExportAllCompetitiveSteps(currentHistory);
        } finally {
            setIsExportingSteps(false);
        }
    };

    const countColors = (state: GameState | null) => {
        if (!state) return { blue: 0, red: 0, purple: 0 };
        let blue = 0;
        let red = 0;
        let purple = 0;
        for (const color of state.values()) {
            if (color === 'blue') blue++;
            if (color === 'red') red++;
            if (color === 'purple') purple++;
        }
        return { blue, red, purple };
    };

    const nodeCounts = useMemo(() => countColors(gameState), [gameState]);
    const finalCounts = useMemo(() => {
        if (!currentHistory.length) return { blue: 0, red: 0, purple: 0 };
        const finalState = currentHistory[currentHistory.length - 1] ?? null;
        return countColors(finalState);
    }, [currentHistory]);

    if (!competitiveResults || !selectedPair) {
        return (
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-lg space-y-5"
            >
                <h2 className="text-lg font-semibold text-slate-700 dark:text-slate-300">{title}</h2>
                <p className="text-slate-500">{emptyStateMessage}</p>
            </motion.div>
        )
    }

    const totalSteps = currentHistory.length > 0 ? currentHistory.length - 1 : 0;

    return (
        <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-5"
        >
            <motion.h2 variants={itemVariants} className="text-lg font-semibold text-slate-700 dark:text-slate-300">{title}</motion.h2>

            <motion.div variants={itemVariants} className={`grid ${isSimultaneousMode ? 'grid-cols-3' : 'grid-cols-2'} gap-4 text-center`}>
                <motion.div
                    variants={statsVariants}
                    className="bg-blue-100 dark:bg-blue-900/30 p-3 rounded-lg"
                >
                    <p className="text-sm font-medium text-blue-600 dark:text-blue-400">Blue</p>
                    <motion.p
                        key={`blue-${nodeCounts.blue}`}
                        initial={{ scale: 1.2, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-2xl font-bold text-blue-700 dark:text-blue-300"
                    >
                        {nodeCounts.blue}
                    </motion.p>
                    <p className="mt-1 text-xs text-blue-600/80 dark:text-blue-300/80">Final</p>
                    <p className="text-lg font-semibold text-blue-700 dark:text-blue-200">{finalCounts.blue}</p>
                </motion.div>
                <motion.div
                    variants={statsVariants}
                    className="bg-red-100 dark:bg-red-900/30 p-3 rounded-lg"
                >
                    <p className="text-sm font-medium text-red-600 dark:text-red-400">Red</p>
                    <motion.p
                        key={`red-${nodeCounts.red}`}
                        initial={{ scale: 1.2, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-2xl font-bold text-red-700 dark:text-red-300"
                    >
                        {nodeCounts.red}
                    </motion.p>
                    <p className="mt-1 text-xs text-red-600/80 dark:text-red-300/80">Final</p>
                    <p className="text-lg font-semibold text-red-700 dark:text-red-200">{finalCounts.red}</p>
                </motion.div>
                {isSimultaneousMode && (
                    <motion.div
                        variants={statsVariants}
                        className="bg-purple-100 dark:bg-purple-900/30 p-3 rounded-lg"
                    >
                        <p className="text-sm font-medium text-purple-600 dark:text-purple-400">Purple</p>
                        <motion.p
                            key={`purple-${nodeCounts.purple}`}
                            initial={{ scale: 1.2, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className="text-2xl font-bold text-purple-700 dark:text-purple-300"
                        >
                            {nodeCounts.purple}
                        </motion.p>
                        <p className="mt-1 text-xs text-purple-600/80 dark:text-purple-300/80">Final</p>
                        <p className="text-lg font-semibold text-purple-700 dark:text-purple-200">{finalCounts.purple}</p>
                    </motion.div>
                )}
            </motion.div>

            <motion.div
                variants={itemVariants}
                className="bg-slate-50 dark:bg-slate-900 border-l-4 border-slate-400 p-4 rounded-md cursor-pointer transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                onClick={() => setIsInfoExpanded(!isInfoExpanded)}
            >
                <div className="flex justify-between items-start">
                    <div className="flex">
                        <div className="flex-shrink-0 pt-0.5">
                            <InfoIcon className="h-5 w-5 text-slate-500" />
                        </div>
                        <div className="ml-3">
                            <AnimatePresence mode="wait">
                                {isInfoExpanded ? (
                                    <motion.p
                                        key="expanded"
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="text-sm text-slate-700 dark:text-slate-300"
                                    >
                                        {isSimultaneousMode
                                            ? <>Each round, Blue and Red apply every valid <span className="font-semibold">zero force</span> at the same time. If both colors validly force the same uncolored node, neighbor support decides the winner; ties create <span className="font-semibold">purple</span>, which cannot force but counts as support for both colors.</>
                                            : <>A player's turn has two move types. First, a <span className="font-semibold">forcing move</span> colors a node's only uncolored neighbor, but only if all other neighbors are the same color. If no forcing move is made, a <span className="font-semibold">majority vote</span> colors uncolored nodes (no tie-breakers) or flips opponent nodes.</>}
                                    </motion.p>
                                ) : (
                                    <motion.p
                                        key="collapsed"
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="text-sm text-slate-700 dark:text-slate-300"
                                    >
                                        {isSimultaneousMode
                                            ? <>Each round resolves simultaneous <span className="font-semibold">zero forces</span>; ties on uncolored nodes become <span className="font-semibold">purple</span>.</>
                                            : <>A player's turn has two move types: <span className="font-semibold">Forcing Move</span> or <span className="font-semibold">Majority Vote</span>.</>}
                                    </motion.p>
                                )}
                            </AnimatePresence>
                        </div>
                    </div>
                    <motion.div
                        animate={{ rotate: isInfoExpanded ? 180 : 0 }}
                        className="ml-2 flex-shrink-0"
                    >
                        <ChevronDownIcon className="h-5 w-5 text-slate-400" />
                    </motion.div>
                </div>
            </motion.div>

            <motion.div variants={itemVariants} className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Mutual Reversals Only</span>
                    <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-100 dark:bg-violet-900/40 text-violet-700 dark:text-violet-300">
                        {mutualReversalCount}
                    </span>
                </div>
                <button
                    type="button"
                    role="switch"
                    aria-checked={showReversalsOnly}
                    onClick={() => setShowReversalsOnly(prev => !prev)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        showReversalsOnly ? 'bg-violet-600' : 'bg-slate-300 dark:bg-slate-600'
                    }`}
                >
                    <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                            showReversalsOnly ? 'translate-x-5' : 'translate-x-1'
                        }`}
                    />
                </button>
            </motion.div>

            {/* Complete / Incomplete sub-tabs */}
            <motion.div variants={itemVariants} className="flex rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
                <button
                    onClick={() => setCompetitiveSubTab('complete')}
                    className={`flex-1 py-2 px-3 text-sm font-medium text-center transition-colors relative ${
                        competitiveSubTab === 'complete'
                            ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                            : 'bg-slate-50 dark:bg-slate-900 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                >
                    Complete
                    <span className={`ml-1.5 inline-flex items-center justify-center px-1.5 py-0.5 rounded-full text-xs font-semibold ${
                        competitiveSubTab === 'complete'
                            ? 'bg-green-200 dark:bg-green-800 text-green-800 dark:text-green-200'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                    }`}>
                        {subTabCounts.complete}
                    </span>
                </button>
                <button
                    onClick={() => setCompetitiveSubTab('incomplete')}
                    className={`flex-1 py-2 px-3 text-sm font-medium text-center transition-colors relative ${
                        competitiveSubTab === 'incomplete'
                            ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400'
                            : 'bg-slate-50 dark:bg-slate-900 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                >
                    Incomplete
                    <span className={`ml-1.5 inline-flex items-center justify-center px-1.5 py-0.5 rounded-full text-xs font-semibold ${
                        competitiveSubTab === 'incomplete'
                            ? 'bg-amber-200 dark:bg-amber-800 text-amber-800 dark:text-amber-200'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                    }`}>
                        {subTabCounts.incomplete}
                    </span>
                </button>
            </motion.div>

            <motion.div variants={itemVariants}>
                <div className="flex items-center justify-between mb-2">
                    <h3 className="font-semibold text-slate-600 dark:text-slate-400">
                        {searchQuery.trim()
                            ? `Found ${filteredPairs.length} of ${visiblePairCountBeforeSearch} ${pairLabel}`
                            : `Found ${visiblePairCountBeforeSearch} ${pairLabel}`}
                    </h3>
                </div>
                <div className="mb-2 relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <SearchIcon className="h-4 w-4 text-slate-400" />
                    </div>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by node ID (e.g., a b c or a,b,c)..."
                        className="w-full pl-10 pr-10 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
                    />
                    {searchQuery && (
                        <button
                            onClick={() => setSearchQuery('')}
                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            aria-label="Clear search"
                        >
                            <XIcon className="h-4 w-4" />
                        </button>
                    )}
                </div>
                <div className="max-h-32 overflow-y-auto bg-slate-50 dark:bg-slate-900 p-2 rounded-md border border-slate-200 dark:border-slate-700 space-y-2">
                    {filteredPairs.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-2">
                            {searchQuery.trim()
                                ? `No ${pairLabel.toLowerCase()} match your search`
                                : showReversalsOnly
                                    ? 'No mutual reversal pairs for this tab'
                                : competitiveSubTab === 'complete'
                                    ? 'No pairs with complete graph coverage'
                                    : 'No pairs with incomplete graph coverage'}
                        </p>
                    ) : (
                        filteredPairs.map((pair, i) => {
                            const originalIndex = pair.originalIndex ?? i;
                            
                            return (
                                <div 
                                    key={originalIndex} 
                                    className="space-y-2"
                                    onClick={(e) => {
                                        // Prevent clicks on the container from interfering
                                        e.stopPropagation();
                                    }}
                                >
                                    <div className="flex items-center gap-2">
                                        <motion.button
                                            initial={{ opacity: 0, x: -10 }}
                                            animate={{ opacity: 1, x: 0 }}
                                            transition={{ delay: i * 0.05 }}
                                            onClick={() => onSelectCompetitivePair(originalIndex)}
                                            whileHover={{ scale: 1.01 }}
                                            whileTap={{ scale: 0.99 }}
                                            className={`flex-1 text-left text-sm font-mono p-2 rounded-md transition-all duration-150 border-2 ${originalIndex === selectedCompetitivePairIndex
                                                ? 'bg-red-100 dark:bg-red-900/30 border-red-500 shadow-md'
                                                : 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-700 hover:bg-red-100 dark:hover:bg-red-900/30 shadow-sm'
                                                }`}
                                            aria-current={originalIndex === selectedCompetitivePairIndex}
                                        >
                                            <span className="font-semibold text-blue-600 dark:text-blue-400">{`{ ${pair.setBlue.join(', ')} }`}</span>
                                            <span className="font-bold text-slate-600 dark:text-slate-400 mx-1"> vs </span>
                                            <span className="font-semibold text-red-600 dark:text-red-400">{`{ ${pair.setRed.join(', ')} }`}</span>
                                        </motion.button>
                                    </div>
                                </div>
                            );
                        })
                    )}
                </div>
            </motion.div>

            <AnimatePresence>
                {totalSteps > 0 && (
                    <motion.div
                        variants={itemVariants}
                        initial="hidden"
                        animate="visible"
                        exit={{ opacity: 0, y: -10 }}
                        className="pt-4 border-t border-slate-200 dark:border-slate-700"
                    >
                        <h3 className="font-semibold text-slate-600 dark:text-slate-400 mb-3">Propagation Visualization</h3>
                        <div className="flex items-center justify-between space-x-2">
                            <div className="flex items-center space-x-2">
                                <motion.button
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={onResetCompetition}
                                    className="p-2 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Reset Animation"
                                    disabled={!competitiveAnimationState || competitiveAnimationState.currentStep === 0}
                                >
                                    <RewindIcon className="h-5 w-5" />
                                </motion.button>
                                <motion.button
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={handlePlayPause}
                                    className="p-3 rounded-full bg-red-600 text-white hover:bg-red-700 transition shadow-lg"
                                    aria-label={competitiveAnimationState?.isPlaying ? "Pause" : "Play"}
                                >
                                    {competitiveAnimationState?.isPlaying ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="h-6 w-6" />}
                                </motion.button>
                            </div>
                            <div className="flex items-center space-x-2">
                                <motion.button
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={handlePreviousStep}
                                    className="p-2 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Previous Step"
                                    disabled={!competitiveAnimationState || competitiveAnimationState.currentStep === 0}
                                >
                                    <ChevronLeftIcon className="h-5 w-5" />
                                </motion.button>
                                <div className="text-center w-16">
                                    <p className="text-sm text-slate-500 dark:text-slate-400">Step</p>
                                    <motion.p
                                        key={competitiveAnimationState?.currentStep ?? 0}
                                        initial={{ y: -5, opacity: 0 }}
                                        animate={{ y: 0, opacity: 1 }}
                                        className="text-xl font-bold text-slate-800 dark:text-slate-200"
                                    >
                                        {competitiveAnimationState?.currentStep ?? 0} / {totalSteps}
                                    </motion.p>
                                </div>
                                <motion.button
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={handleNextStep}
                                    className="p-2 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Next Step"
                                    disabled={!!competitiveAnimationState && competitiveAnimationState.currentStep >= totalSteps}
                                >
                                    <ChevronRightIcon className="h-5 w-5" />
                                </motion.button>
                            </div>
                        </div>
                        {onExportAllCompetitiveSteps && (
                            <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.98 }}
                                onClick={handleExportAllSteps}
                                disabled={isExportingSteps || currentHistory.length === 0}
                                className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition text-sm font-medium disabled:opacity-50"
                            >
                                <FilmIcon className="h-4 w-4" />
                                {isExportingSteps ? 'Exporting...' : 'Export All Steps as ZIP'}
                            </motion.button>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

const StandardDisplay: React.FC<ResultsDisplayProps> = ({ results, onAnimate, animationState, setAnimationState, analysisMode, selectedSetIndex, onSelectSet, onExportAllStandardSteps }) => {
    const intervalRef = useRef<number | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [isExportingSteps, setIsExportingSteps] = useState(false);

    // Clear search when results change
    useEffect(() => {
        setSearchQuery('');
    }, [results]);

    useEffect(() => {
        if (animationState?.isPlaying) {
            intervalRef.current = window.setInterval(() => {
                setAnimationState!(prev => {
                    if (!prev) return null;
                    const nextStep = prev.currentStep + 1;
                    if (nextStep >= prev.history.length) {
                        clearInterval(intervalRef.current!);
                        return { ...prev, isPlaying: false, currentStep: prev.history.length - 1 };
                    }
                    return { ...prev, currentStep: nextStep };
                });
            }, 1000);
        } else if (intervalRef.current) {
            clearInterval(intervalRef.current);
        }
        return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
    }, [animationState?.isPlaying, setAnimationState]);

    const selectedResult = results?.results[selectedSetIndex];

    // Filter results based on search query
    const filteredResults = useMemo(() => {
        if (!results) return [];
        const query = searchQuery.trim().toLowerCase();
        if (!query) return results.results.map((r, i) => ({ ...r, originalIndex: i }));
        
        // Split query by spaces and commas, filter out empty strings
        const searchNodes = query.split(/[\s,]+/).filter(n => n.length > 0);
        if (searchNodes.length === 0) return results.results.map((r, i) => ({ ...r, originalIndex: i }));
        
        return results.results
            .map((r, i) => ({ ...r, originalIndex: i }))
            .filter(r => {
                const setNodes = r.set.map(n => n.toLowerCase());
                // Check if ALL searched nodes are present (order-independent)
                return searchNodes.every(searchNode => setNodes.includes(searchNode));
            });
    }, [results, searchQuery]);

    const titles = {
        efficient: { size: "Zero Forcing Number", time: "Min Propagation Time", sets: (c: number) => `Found ${c} Efficient Set${c > 1 ? 's' : ''}`, info: "An Efficient Zero Forcing Set is a minimum set that also achieves the minimum propagation time." },
        minimumSet: { size: "Zero Forcing Number", time: "Propagation Time", sets: (c: number) => `Found ${c} Minimum Set${c > 1 ? 's' : ''}`, info: "A Minimum Set is a zero forcing set of the smallest possible size (the Zero Forcing Number)." },
        minimumTime: { size: "Set Size", time: "Min Propagation Time", sets: (c: number) => `Found ${c} Fastest Set${c > 1 ? 's' : ''}`, info: "A Fastest Set is a zero forcing set that colors the graph in the minimum number of steps, regardless of its size." },
        competitive: { size: "", time: "", sets: () => "", info: "" }
    };
    const currentTitles = titles[analysisMode];

    const handlePlayPause = () => {
        if (!animationState) onAnimate();
        else setAnimationState!(prev => prev ? { ...prev, isPlaying: !prev.isPlaying } : null);
    };
    const handleReset = () => setAnimationState!(prev => prev ? { ...prev, isPlaying: false, currentStep: 0 } : null);
    const handlePreviousStep = () => setAnimationState!(prev => prev ? { ...prev, isPlaying: false, currentStep: Math.max(0, prev.currentStep - 1) } : null);
    const handleNextStep = () => {
        setAnimationState!(prev => {
            if (!selectedResult) return null;
            if (!prev) return { isPlaying: false, currentStep: 1, history: selectedResult.history };
            return { ...prev, isPlaying: false, currentStep: Math.min(selectedResult.history.length - 1, prev.currentStep + 1) };
        });
    };

    const handleExportAllSteps = async () => {
        if (!onExportAllStandardSteps || !selectedResult || isExportingSteps) return;
        setIsExportingSteps(true);
        try {
            await onExportAllStandardSteps(selectedResult.history);
        } finally {
            setIsExportingSteps(false);
        }
    };

    if (!results || !selectedResult) {
        return (
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-lg space-y-5"
            >
                <h2 className="text-lg font-semibold text-slate-700 dark:text-slate-300">Analysis Results</h2>
                <p className="text-slate-500">No valid set found for this configuration.</p>
            </motion.div>
        )
    }

    const { set: selectedSet, propagationTime } = selectedResult;

    return (
        <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-5"
        >
            <motion.h2 variants={itemVariants} className="text-lg font-semibold text-slate-700 dark:text-slate-300">Analysis Results</motion.h2>
            
            <motion.div variants={itemVariants} className="grid grid-cols-2 gap-4 text-center">
                <motion.div
                    variants={statsVariants}
                    className="bg-slate-100 dark:bg-slate-700 p-4 rounded-lg"
                >
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{currentTitles.size}</p>
                    <motion.p
                        key={selectedSet.length}
                        initial={{ scale: 1.2, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-3xl font-bold text-red-600"
                    >
                        {selectedSet.length}
                    </motion.p>
                </motion.div>
                <motion.div
                    variants={statsVariants}
                    className="bg-slate-100 dark:bg-slate-700 p-4 rounded-lg"
                >
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">{currentTitles.time}</p>
                    <motion.p
                        key={propagationTime}
                        initial={{ scale: 1.2, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-3xl font-bold text-red-600"
                    >
                        {propagationTime}
                    </motion.p>
                </motion.div>
            </motion.div>
            
            <motion.div variants={itemVariants} className="bg-red-50 dark:bg-red-900/20 border-l-4 border-red-400 p-4 rounded-md">
                <div className="flex">
                    <div className="flex-shrink-0"><InfoIcon className="h-5 w-5 text-red-400" /></div>
                    <div className="ml-3"><p className="text-sm text-red-700 dark:text-red-300">{currentTitles.info}</p></div>
                </div>
            </motion.div>
            
            <motion.div variants={itemVariants}>
                <div className="flex items-center justify-between mb-2">
                    <h3 className="font-semibold text-slate-600 dark:text-slate-400">
                        {searchQuery.trim() 
                            ? `Found ${filteredResults.length} of ${results.results.length} ${currentTitles.sets(results.results.length).replace(/Found \d+ /, '')}`
                            : currentTitles.sets(results.results.length)}
                    </h3>
                </div>
                <div className="mb-2 relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <SearchIcon className="h-4 w-4 text-slate-400" />
                    </div>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by node ID (e.g., a b c or a,b,c)..."
                        className="w-full pl-10 pr-10 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
                    />
                    {searchQuery && (
                        <button
                            onClick={() => setSearchQuery('')}
                            className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            aria-label="Clear search"
                        >
                            <XIcon className="h-4 w-4" />
                        </button>
                    )}
                </div>
                <div className="max-h-32 overflow-y-auto bg-slate-50 dark:bg-slate-900 p-2 rounded-md border border-slate-200 dark:border-slate-700 space-y-2">
                    {filteredResults.length === 0 ? (
                        <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-2">No sets match your search</p>
                    ) : (
                        filteredResults.map((r, i) => {
                            const originalIndex = r.originalIndex ?? i;
                            return (
                                <motion.button
                                    key={originalIndex}
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: i * 0.05 }}
                                    onClick={() => onSelectSet!(originalIndex)}
                                    whileHover={{ scale: 1.01 }}
                                    whileTap={{ scale: 0.99 }}
                                    className={`w-full text-left text-sm text-slate-800 dark:text-slate-200 font-mono p-2 rounded-md transition-all duration-150 ${originalIndex === selectedSetIndex ? 'bg-red-100 dark:bg-red-900/30 ring-2 ring-red-500 shadow-md' : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 shadow-sm'}`}
                                    aria-current={originalIndex === selectedSetIndex}
                                >
                                    <span className="font-semibold">{`{ ${r.set.join(', ')} }`}</span>
                                    {analysisMode === 'minimumSet' && <span className="text-xs text-slate-500 ml-2 font-sans">(Time: {r.propagationTime})</span>}
                                </motion.button>
                            );
                        })
                    )}
                </div>
            </motion.div>
            
            <AnimatePresence>
                {propagationTime > 0 && (
                    <motion.div
                        variants={itemVariants}
                        initial="hidden"
                        animate="visible"
                        exit={{ opacity: 0, y: -10 }}
                        className="pt-4 border-t border-slate-200 dark:border-slate-700"
                    >
                        <h3 className="font-semibold text-slate-600 dark:text-slate-400 mb-3">Propagation Visualization</h3>
                        <div className="flex items-center justify-between space-x-2">
                            <div className="flex items-center space-x-2">
                                <motion.button
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={handleReset}
                                    className="p-2 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Reset Animation"
                                    disabled={!animationState || animationState.currentStep === 0}
                                >
                                    <RewindIcon className="h-5 w-5" />
                                </motion.button>
                                <motion.button
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={handlePlayPause}
                                    className="p-3 rounded-full bg-red-600 text-white hover:bg-red-700 transition shadow-lg"
                                    aria-label={animationState?.isPlaying ? "Pause" : "Play"}
                                >
                                    {animationState?.isPlaying ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="h-6 w-6" />}
                                </motion.button>
                            </div>
                            <div className="flex items-center space-x-2">
                                <motion.button
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={handlePreviousStep}
                                    className="p-2 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Previous Step"
                                    disabled={!animationState || animationState.currentStep === 0}
                                >
                                    <ChevronLeftIcon className="h-5 w-5" />
                                </motion.button>
                                <div className="text-center w-16">
                                    <p className="text-sm text-slate-500 dark:text-slate-400">Step</p>
                                    <motion.p
                                        key={animationState?.currentStep ?? 0}
                                        initial={{ y: -5, opacity: 0 }}
                                        animate={{ y: 0, opacity: 1 }}
                                        className="text-xl font-bold text-slate-800 dark:text-slate-200"
                                    >
                                        {animationState?.currentStep ?? 0} / {propagationTime}
                                    </motion.p>
                                </div>
                                <motion.button
                                    whileHover={{ scale: 1.1 }}
                                    whileTap={{ scale: 0.9 }}
                                    onClick={handleNextStep}
                                    className="p-2 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Next Step"
                                    disabled={!!animationState && animationState.currentStep >= propagationTime}
                                >
                                    <ChevronRightIcon className="h-5 w-5" />
                                </motion.button>
                            </div>
                        </div>
                        {onExportAllStandardSteps && (
                            <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.98 }}
                                onClick={handleExportAllSteps}
                                disabled={isExportingSteps || !selectedResult}
                                className="mt-3 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition text-sm font-medium disabled:opacity-50"
                            >
                                <FilmIcon className="h-4 w-4" />
                                {isExportingSteps ? 'Exporting...' : 'Export All Steps as ZIP'}
                            </motion.button>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

export default ResultsDisplay;
