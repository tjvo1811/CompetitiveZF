import { useEffect, useRef, useMemo, useState } from 'react';
import type { Dispatch, FC, SetStateAction } from 'react';
import { motion, AnimatePresence, type Variants } from 'framer-motion';
import type { CalculationResult, CompetitiveCalculationResult, AnalysisMode, GameState } from '../types';
import { PlayIcon, PauseIcon, RewindIcon, InfoIcon, ChevronLeftIcon, ChevronRightIcon, ChevronDownIcon, SearchIcon, XIcon, FilmIcon } from './IconComponents';

// Animation variants
const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
        opacity: 1,
        transition: {
            staggerChildren: 0.08,
            delayChildren: 0.1,
        },
    },
};

const itemVariants: Variants = {
    hidden: { opacity: 0, y: 10 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.3, ease: 'easeOut' } },
};

const statsVariants: Variants = {
    hidden: { opacity: 0, scale: 0.9 },
    visible: { opacity: 1, scale: 1, transition: { duration: 0.4, ease: 'easeOut' } },
};

type StandardAnimationState = {
    isPlaying: boolean;
    currentStep: number;
    history: string[][];
};

type CompetitiveAnimationState = {
    isPlaying: boolean;
    currentStep: number;
};

interface ResultsDisplayProps {
    results: CalculationResult | null;
    competitiveResults: CompetitiveCalculationResult | null;
    onAnimate: () => void;
    animationState: StandardAnimationState | null;
    setAnimationState: Dispatch<SetStateAction<StandardAnimationState | null>>;
    analysisMode: AnalysisMode;
    selectedSetIndex: number;
    onSelectSet: (index: number) => void;
    selectedCompetitivePairIndex: number;
    onSelectCompetitivePair: (index: number) => void;
    onResetCompetition: () => void;
    gameState: GameState | null;
    competitiveAnimationState: CompetitiveAnimationState | null;
    setCompetitiveAnimationState: Dispatch<SetStateAction<CompetitiveAnimationState | null>>;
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
                title: 'Simultaneous Propagation Analysis',
                pairLabel: 'Simultaneous Pair(s)',
                emptyStateMessage: 'No disjoint efficient sets found for simultaneous propagation.',
            };
        case 'manualDisjoint':
            return {
                title: 'Manual Disjoint Analysis',
                pairLabel: 'Manual Disjoint Pair(s)',
                emptyStateMessage: 'No valid manual disjoint pair is available for the current selection.',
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

function getSearchNodes(searchQuery: string): string[] {
    return searchQuery
        .trim()
        .toLowerCase()
        .split(/[\s,]+/)
        .filter(Boolean);
}

function countColors(state: GameState | null) {
    const counts = { blue: 0, red: 0, purple: 0 };
    if (!state) return counts;

    for (const color of state.values()) {
        counts[color]++;
    }
    return counts;
}

function getStandardModeContent(analysisMode: AnalysisMode) {
    switch (analysisMode) {
        case 'minimumSet':
            return {
                size: 'Zero Forcing Number',
                time: 'Propagation Time',
                sets: (count: number) => `Found ${count} Minimum Set${count > 1 ? 's' : ''}`,
                info: 'A Minimum Set is a zero forcing set of the smallest possible size (the Zero Forcing Number).',
            };
        case 'minimumTime':
            return {
                size: 'Set Size',
                time: 'Min Propagation Time',
                sets: (count: number) => `Found ${count} Fastest Set${count > 1 ? 's' : ''}`,
                info: 'A Fastest Set is a zero forcing set that colors the graph in the minimum number of steps, regardless of its size.',
            };
        case 'efficient':
        default:
            return {
                size: 'Zero Forcing Number',
                time: 'Min Propagation Time',
                sets: (count: number) => `Found ${count} Efficient Set${count > 1 ? 's' : ''}`,
                info: 'An Efficient Zero Forcing Set is a minimum set that also achieves the minimum propagation time.',
            };
    }
}

const ResultsDisplay: FC<ResultsDisplayProps> = (props) => {
    if (props.analysisMode === 'competitive' || props.analysisMode === 'simultaneousCompetitive' || props.analysisMode === 'manualDisjoint') {
        return <CompetitiveDisplay {...props} />;
    }
    return <StandardDisplay {...props} />;
};

const CompetitiveDisplay: FC<ResultsDisplayProps> = ({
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
    const [isInfoExpanded, setIsInfoExpanded] = useState(false);
    const [isExportingSteps, setIsExportingSteps] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [internalSelectedPathIndex, setInternalSelectedPathIndex] = useState(0);
    const [competitiveSubTab, setCompetitiveSubTab] = useState<'complete' | 'incomplete'>('complete');
    
    // Use external path index if provided, otherwise use internal state
    const selectedPathIndex = externalSelectedPathIndex !== undefined ? externalSelectedPathIndex : internalSelectedPathIndex;
    const setSelectedPathIndex = onSelectPath ?? setInternalSelectedPathIndex;
    const { title, pairLabel, emptyStateMessage } = getCompetitiveModeContent(analysisMode);
    const isSimultaneousMode = analysisMode === 'simultaneousCompetitive';

    // Clear search and reset sub-tab when results change
    useEffect(() => {
        setSearchQuery('');
        setCompetitiveSubTab('complete');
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

    // Keep only paths matching the active sub-tab and remember source indexes.
    const tabFilteredPairs = useMemo(() => {
        if (!competitiveResults) return [];

        const isComplete = competitiveSubTab === 'complete';
        return competitiveResults.results
            .map((pair, i) => {
                const paths = pair.allPaths && pair.allPaths.length > 0 ? pair.allPaths : [];
                const matchingPaths = paths.filter(p => isComplete ? p.fillsGraph : !p.fillsGraph);
                return { ...pair, allPaths: matchingPaths, originalIndex: i };
            })
            .filter(pair => pair.allPaths.length > 0);
    }, [competitiveResults, competitiveSubTab]);

    const filteredPairs = useMemo(() => {
        const searchNodes = getSearchNodes(searchQuery);
        if (searchNodes.length === 0) return tabFilteredPairs;

        return tabFilteredPairs.filter(pair => {
            const allNodes = [...pair.setBlue, ...pair.setRed].map(n => n.toLowerCase());
            return searchNodes.every(searchNode => allNodes.includes(searchNode));
        });
    }, [tabFilteredPairs, searchQuery]);

    const visiblePairCountBeforeSearch = tabFilteredPairs.length;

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
                setCompetitiveAnimationState(prev => {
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
        else setCompetitiveAnimationState(prev => prev ? { ...prev, isPlaying: !prev.isPlaying } : null);
    };

    const handlePreviousStep = () => setCompetitiveAnimationState(prev => prev ? { ...prev, isPlaying: false, currentStep: Math.max(0, prev.currentStep - 1) } : null);

    const handleNextStep = () => {
        setCompetitiveAnimationState(prev => {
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
            className="space-y-3 min-w-0"
        >
            <motion.h2 variants={itemVariants} className="text-sm font-semibold text-slate-700 dark:text-slate-300 leading-snug">{title}</motion.h2>

            <motion.div variants={itemVariants} className={`grid ${isSimultaneousMode ? 'grid-cols-3' : 'grid-cols-2'} gap-1.5 text-center min-w-0`}>
                <motion.div
                    variants={statsVariants}
                    className="bg-blue-100 dark:bg-blue-900/30 p-1.5 rounded-md min-w-0"
                >
                    <p className="text-[10px] font-medium text-blue-600 dark:text-blue-400">Blue</p>
                    <motion.p
                        key={`blue-${nodeCounts.blue}`}
                        initial={{ scale: 1.2, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-base font-bold text-blue-700 dark:text-blue-300 leading-tight"
                    >
                        {nodeCounts.blue}
                    </motion.p>
                    <p className="text-[10px] text-blue-600/80 dark:text-blue-300/80">Final {finalCounts.blue}</p>
                </motion.div>
                <motion.div
                    variants={statsVariants}
                    className="bg-red-100 dark:bg-red-900/30 p-1.5 rounded-md min-w-0"
                >
                    <p className="text-[10px] font-medium text-red-600 dark:text-red-400">Red</p>
                    <motion.p
                        key={`red-${nodeCounts.red}`}
                        initial={{ scale: 1.2, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-base font-bold text-red-700 dark:text-red-300 leading-tight"
                    >
                        {nodeCounts.red}
                    </motion.p>
                    <p className="text-[10px] text-red-600/80 dark:text-red-300/80">Final {finalCounts.red}</p>
                </motion.div>
                {isSimultaneousMode && (
                    <motion.div
                        variants={statsVariants}
                        className="bg-purple-100 dark:bg-purple-900/30 p-1.5 rounded-md min-w-0"
                    >
                        <p className="text-[10px] font-medium text-purple-600 dark:text-purple-400">Purple</p>
                        <motion.p
                            key={`purple-${nodeCounts.purple}`}
                            initial={{ scale: 1.2, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className="text-base font-bold text-purple-700 dark:text-purple-300 leading-tight"
                        >
                            {nodeCounts.purple}
                        </motion.p>
                        <p className="text-[10px] text-purple-600/80 dark:text-purple-300/80">Final {finalCounts.purple}</p>
                    </motion.div>
                )}
            </motion.div>

            <motion.div
                variants={itemVariants}
                className="bg-slate-50 dark:bg-slate-900 border-l-2 border-slate-400 p-2 rounded-md cursor-pointer transition-colors hover:bg-slate-100 dark:hover:bg-slate-800 min-w-0"
                onClick={() => setIsInfoExpanded(!isInfoExpanded)}
            >
                <div className="flex justify-between items-start">
                    <div className="flex">
                        <div className="flex-shrink-0 pt-0.5">
                            <InfoIcon className="h-3.5 w-3.5 text-slate-500" />
                        </div>
                        <div className="ml-2 min-w-0">
                            <AnimatePresence mode="wait">
                                {isInfoExpanded ? (
                                    <motion.p
                                        key="expanded"
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="text-xs leading-snug text-slate-700 dark:text-slate-300"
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
                                        className="text-xs leading-snug text-slate-700 dark:text-slate-300"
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
                        <ChevronDownIcon className="h-3.5 w-3.5 text-slate-400" />
                    </motion.div>
                </div>
            </motion.div>

            {/* Complete / Incomplete sub-tabs */}
            <motion.div variants={itemVariants} className="flex rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 min-w-0">
                <button
                    onClick={() => setCompetitiveSubTab('complete')}
                    className={`flex-1 py-1.5 px-1.5 text-xs font-medium text-center transition-colors relative min-w-0 ${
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
                    className={`flex-1 py-1.5 px-1.5 text-xs font-medium text-center transition-colors relative min-w-0 ${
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

            <motion.div variants={itemVariants} className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5 leading-snug">
                        {searchQuery.trim()
                            ? `Found ${filteredPairs.length} of ${visiblePairCountBeforeSearch} ${pairLabel}`
                            : `Found ${visiblePairCountBeforeSearch} ${pairLabel}`}
                </h3>
                <div className="mb-1.5 relative">
                    <div className="absolute inset-y-0 left-0 pl-2 flex items-center pointer-events-none">
                        <SearchIcon className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search nodes..."
                        className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-red-500 focus:border-transparent"
                    />
                    {searchQuery && (
                        <button
                            onClick={() => setSearchQuery('')}
                            className="absolute inset-y-0 right-0 pr-2 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            aria-label="Clear search"
                        >
                            <XIcon className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>
                <div className="max-h-28 overflow-y-auto overflow-x-hidden bg-slate-50 dark:bg-slate-900 p-1.5 rounded-md border border-slate-200 dark:border-slate-700 space-y-1">
                    {filteredPairs.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-1.5">
                            {searchQuery.trim()
                                ? `No ${pairLabel.toLowerCase()} match your search`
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
                                            className={`flex-1 min-w-0 text-left text-xs font-mono p-1.5 rounded-md transition-all duration-150 border ${originalIndex === selectedCompetitivePairIndex
                                                ? 'bg-red-100 dark:bg-red-900/30 border-red-500'
                                                : 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-700 hover:bg-red-100 dark:hover:bg-red-900/30'
                                                } break-words`}
                                            aria-current={originalIndex === selectedCompetitivePairIndex}
                                        >
                                            <span className="font-semibold text-blue-600 dark:text-blue-400">{`{${pair.setBlue.join(',')}}`}</span>
                                            <span className="font-bold text-slate-600 dark:text-slate-400 mx-0.5">vs</span>
                                            <span className="font-semibold text-red-600 dark:text-red-400">{`{${pair.setRed.join(',')}}`}</span>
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
                        className="pt-3 border-t border-slate-200 dark:border-slate-700 min-w-0"
                    >
                        <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">Propagation</h3>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1">
                                <motion.button
                                    whileHover={{ scale: 1.05 }}
                                    whileTap={{ scale: 0.95 }}
                                    onClick={onResetCompetition}
                                    className="p-1.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Reset Animation"
                                    disabled={!competitiveAnimationState || competitiveAnimationState.currentStep === 0}
                                >
                                    <RewindIcon className="h-4 w-4" />
                                </motion.button>
                                <motion.button
                                    whileHover={{ scale: 1.05 }}
                                    whileTap={{ scale: 0.95 }}
                                    onClick={handlePlayPause}
                                    className="p-2 rounded-full bg-red-600 text-white hover:bg-red-700 transition"
                                    aria-label={competitiveAnimationState?.isPlaying ? "Pause" : "Play"}
                                >
                                    {competitiveAnimationState?.isPlaying ? <PauseIcon className="h-4 w-4" /> : <PlayIcon className="h-4 w-4" />}
                                </motion.button>
                            </div>
                            <div className="flex items-center gap-1">
                                <motion.button
                                    whileHover={{ scale: 1.05 }}
                                    whileTap={{ scale: 0.95 }}
                                    onClick={handlePreviousStep}
                                    className="p-1.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Previous Step"
                                    disabled={!competitiveAnimationState || competitiveAnimationState.currentStep === 0}
                                >
                                    <ChevronLeftIcon className="h-4 w-4" />
                                </motion.button>
                                <div className="text-center min-w-[3rem]">
                                    <p className="text-[10px] text-slate-500 dark:text-slate-400">Step</p>
                                    <motion.p
                                        key={competitiveAnimationState?.currentStep ?? 0}
                                        initial={{ y: -5, opacity: 0 }}
                                        animate={{ y: 0, opacity: 1 }}
                                        className="text-sm font-bold text-slate-800 dark:text-slate-200"
                                    >
                                        {competitiveAnimationState?.currentStep ?? 0}/{totalSteps}
                                    </motion.p>
                                </div>
                                <motion.button
                                    whileHover={{ scale: 1.05 }}
                                    whileTap={{ scale: 0.95 }}
                                    onClick={handleNextStep}
                                    className="p-1.5 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-600 transition disabled:opacity-50"
                                    aria-label="Next Step"
                                    disabled={!!competitiveAnimationState && competitiveAnimationState.currentStep >= totalSteps}
                                >
                                    <ChevronRightIcon className="h-4 w-4" />
                                </motion.button>
                            </div>
                        </div>
                        {onExportAllCompetitiveSteps && (
                            <motion.button
                                whileHover={{ scale: 1.01 }}
                                whileTap={{ scale: 0.99 }}
                                onClick={handleExportAllSteps}
                                disabled={isExportingSteps || currentHistory.length === 0}
                                className="mt-2 w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-600 transition text-xs font-medium disabled:opacity-50"
                            >
                                <FilmIcon className="h-3.5 w-3.5" />
                                {isExportingSteps ? 'Exporting...' : 'Export steps (ZIP)'}
                            </motion.button>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

const StandardDisplay: FC<ResultsDisplayProps> = ({ results, onAnimate, animationState, setAnimationState, analysisMode, selectedSetIndex, onSelectSet, onExportAllStandardSteps }) => {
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
                setAnimationState(prev => {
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
    const indexedResults = useMemo(
        () => results?.results.map((result, originalIndex) => ({ ...result, originalIndex })) ?? [],
        [results],
    );

    // Filter results based on search query
    const filteredResults = useMemo(() => {
        const searchNodes = getSearchNodes(searchQuery);
        if (searchNodes.length === 0) return indexedResults;

        return indexedResults.filter(result => {
                const setNodes = result.set.map(node => node.toLowerCase());
                return searchNodes.every(searchNode => setNodes.includes(searchNode));
            });
    }, [indexedResults, searchQuery]);

    const currentTitles = getStandardModeContent(analysisMode);

    const handlePlayPause = () => {
        if (!animationState) onAnimate();
        else setAnimationState(prev => prev ? { ...prev, isPlaying: !prev.isPlaying } : null);
    };
    const handleReset = () => setAnimationState(prev => prev ? { ...prev, isPlaying: false, currentStep: 0 } : null);
    const handlePreviousStep = () => setAnimationState(prev => prev ? { ...prev, isPlaying: false, currentStep: Math.max(0, prev.currentStep - 1) } : null);
    const handleNextStep = () => {
        setAnimationState(prev => {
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
            className="space-y-3 min-w-0"
        >
            <motion.h2 variants={itemVariants} className="text-sm font-semibold text-slate-700 dark:text-slate-300">Analysis Results</motion.h2>
            
            <motion.div variants={itemVariants} className="grid grid-cols-2 gap-1.5 text-center min-w-0">
                <motion.div
                    variants={statsVariants}
                    className="bg-slate-100 dark:bg-slate-700 p-2 rounded-md min-w-0"
                >
                    <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-tight">{currentTitles.size}</p>
                    <motion.p
                        key={selectedSet.length}
                        initial={{ scale: 1.2, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-lg font-bold text-red-600"
                    >
                        {selectedSet.length}
                    </motion.p>
                </motion.div>
                <motion.div
                    variants={statsVariants}
                    className="bg-slate-100 dark:bg-slate-700 p-2 rounded-md min-w-0"
                >
                    <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-tight">{currentTitles.time}</p>
                    <motion.p
                        key={propagationTime}
                        initial={{ scale: 1.2, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="text-lg font-bold text-red-600"
                    >
                        {propagationTime}
                    </motion.p>
                </motion.div>
            </motion.div>
            
            <motion.div variants={itemVariants} className="bg-red-50 dark:bg-red-900/20 border-l-2 border-red-400 p-2 rounded-md min-w-0">
                <div className="flex gap-2">
                    <div className="flex-shrink-0"><InfoIcon className="h-3.5 w-3.5 text-red-400" /></div>
                    <p className="text-xs leading-snug text-red-700 dark:text-red-300">{currentTitles.info}</p>
                </div>
            </motion.div>
            
            <motion.div variants={itemVariants} className="min-w-0">
                <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5 leading-snug">
                        {searchQuery.trim() 
                            ? `Found ${filteredResults.length} of ${results.results.length} ${currentTitles.sets(results.results.length).replace(/Found \d+ /, '')}`
                            : currentTitles.sets(results.results.length)}
                </h3>
                <div className="mb-1.5 relative">
                    <div className="absolute inset-y-0 left-0 pl-2 flex items-center pointer-events-none">
                        <SearchIcon className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search nodes..."
                        className="w-full pl-8 pr-8 py-1.5 text-xs border border-slate-300 dark:border-slate-600 rounded-md bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-red-500 focus:border-transparent"
                    />
                    {searchQuery && (
                        <button
                            onClick={() => setSearchQuery('')}
                            className="absolute inset-y-0 right-0 pr-2 flex items-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                            aria-label="Clear search"
                        >
                            <XIcon className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>
                <div className="max-h-28 overflow-y-auto overflow-x-hidden bg-slate-50 dark:bg-slate-900 p-1.5 rounded-md border border-slate-200 dark:border-slate-700 space-y-1">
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
                                    onClick={() => onSelectSet(originalIndex)}
                                    whileHover={{ scale: 1.01 }}
                                    whileTap={{ scale: 0.99 }}
                                    className={`w-full min-w-0 text-left text-xs text-slate-800 dark:text-slate-200 font-mono p-1.5 rounded-md transition-all duration-150 break-words ${originalIndex === selectedSetIndex ? 'bg-red-100 dark:bg-red-900/30 ring-1 ring-red-500' : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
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
