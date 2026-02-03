import React, { useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import type { CalculationResult, CompetitiveCalculationResult, AnalysisMode, GameState } from '../types';
import { PlayIcon, PauseIcon, RewindIcon, InfoIcon, ChevronLeftIcon, ChevronRightIcon, RotateCcwIcon, ChevronDownIcon, ChevronUpIcon } from './IconComponents';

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
}

const ResultsDisplay: React.FC<ResultsDisplayProps> = (props) => {
    if (props.analysisMode === 'competitive') {
        return <CompetitiveDisplay {...props} />;
    }
    return <StandardDisplay {...props} />;
};

const CompetitiveDisplay: React.FC<ResultsDisplayProps> = ({
    competitiveResults,
    selectedCompetitivePairIndex,
    onSelectCompetitivePair,
    onResetCompetition,
    gameState,
    competitiveAnimationState,
    setCompetitiveAnimationState,
    onStartCompetitiveAnimation
}) => {
    const intervalRef = useRef<number | null>(null);
    const selectedPair = competitiveResults?.results[selectedCompetitivePairIndex];
    const [isInfoExpanded, setIsInfoExpanded] = React.useState(false);

    useEffect(() => {
        if (competitiveAnimationState?.isPlaying) {
            intervalRef.current = window.setInterval(() => {
                setCompetitiveAnimationState!(prev => {
                    if (!prev || !selectedPair) return null;
                    const nextStep = prev.currentStep + 1;
                    if (nextStep >= selectedPair.history.length) {
                        clearInterval(intervalRef.current!);
                        return { ...prev, isPlaying: false, currentStep: selectedPair.history.length - 1 };
                    }
                    return { ...prev, currentStep: nextStep };
                });
            }, 1000);
        } else if (intervalRef.current) {
            clearInterval(intervalRef.current);
        }
        return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
    }, [competitiveAnimationState?.isPlaying, setCompetitiveAnimationState, selectedPair]);

    const handlePlayPause = () => {
        if (!competitiveAnimationState) onStartCompetitiveAnimation();
        else setCompetitiveAnimationState!(prev => prev ? { ...prev, isPlaying: !prev.isPlaying } : null);
    };

    const handlePreviousStep = () => setCompetitiveAnimationState!(prev => prev ? { ...prev, isPlaying: false, currentStep: Math.max(0, prev.currentStep - 1) } : null);

    const handleNextStep = () => {
        setCompetitiveAnimationState!(prev => {
            if (!selectedPair) return null;
            if (!prev) return { isPlaying: false, currentStep: 1 };
            return { ...prev, isPlaying: false, currentStep: Math.min(selectedPair.history.length - 1, prev.currentStep + 1) };
        });
    };

    const countColors = (state: GameState | null) => {
        if (!state) return { blue: 0, red: 0 };
        let blue = 0;
        let red = 0;
        for (const color of state.values()) {
            if (color === 'blue') blue++;
            if (color === 'red') red++;
        }
        return { blue, red };
    };

    const nodeCounts = useMemo(() => countColors(gameState), [gameState]);
    const finalCounts = useMemo(() => {
        if (!selectedPair || selectedPair.history.length === 0) return { blue: 0, red: 0 };
        const finalState = selectedPair.history[selectedPair.history.length - 1] ?? null;
        return countColors(finalState);
    }, [selectedPair]);

    if (!competitiveResults || !selectedPair) {
        return (
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="bg-white dark:bg-slate-800 p-6 rounded-2xl shadow-lg space-y-5"
            >
                <h2 className="text-lg font-semibold text-slate-700 dark:text-slate-300">Competitive Analysis</h2>
                <p className="text-slate-500">No disjoint efficient sets found.</p>
            </motion.div>
        )
    }

    const totalSteps = selectedPair.history.length - 1;

    return (
        <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className="space-y-5"
        >
            <motion.h2 variants={itemVariants} className="text-lg font-semibold text-slate-700 dark:text-slate-300">Competitive Analysis</motion.h2>

            <motion.div variants={itemVariants} className="grid grid-cols-2 gap-4 text-center">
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
                                        A player's turn has two move types. First, a <span className="font-semibold">forcing move</span> colors a node's only uncolored neighbor, but only if all other neighbors are the same color. If no forcing move is made, a <span className="font-semibold">majority vote</span> colors uncolored nodes (no tie-breakers) or flips opponent nodes.
                                    </motion.p>
                                ) : (
                                    <motion.p
                                        key="collapsed"
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="text-sm text-slate-700 dark:text-slate-300"
                                    >
                                        A player's turn has two move types: <span className="font-semibold">Forcing Move</span> or <span className="font-semibold">Majority Vote</span>.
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

            <motion.div variants={itemVariants}>
                <h3 className="font-semibold text-slate-600 dark:text-slate-400 mb-2">{`Found ${competitiveResults.results.length} Disjoint Pair(s)`}</h3>
                <div className="max-h-32 overflow-y-auto bg-slate-50 dark:bg-slate-900 p-2 rounded-md border border-slate-200 dark:border-slate-700 space-y-2">
                    {competitiveResults.results.map((pair, i) => (
                        <motion.button
                            key={i}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: i * 0.05 }}
                            onClick={() => onSelectCompetitivePair(i)}
                            whileHover={{ scale: 1.01 }}
                            whileTap={{ scale: 0.99 }}
                            className={`w-full text-left text-sm font-mono p-2 rounded-md transition-all duration-150 ${i === selectedCompetitivePairIndex
                                ? 'bg-red-100 dark:bg-red-900/30 ring-2 ring-red-500 shadow-md'
                                : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 shadow-sm'
                                }`}
                            aria-current={i === selectedCompetitivePairIndex}
                        >
                            <span className="font-semibold text-blue-600 dark:text-blue-400">{`{ ${pair.setBlue.join(', ')} }`}</span>
                            <span className="font-bold text-slate-600 dark:text-slate-400 mx-1"> vs </span>
                            <span className="font-semibold text-red-600 dark:text-red-400">{`{ ${pair.setRed.join(', ')} }`}</span>
                        </motion.button>
                    ))}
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
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

const StandardDisplay: React.FC<ResultsDisplayProps> = ({ results, onAnimate, animationState, setAnimationState, analysisMode, selectedSetIndex, onSelectSet }) => {
    const intervalRef = useRef<number | null>(null);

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
                <h3 className="font-semibold text-slate-600 dark:text-slate-400 mb-2">{currentTitles.sets(results.results.length)}</h3>
                <div className="max-h-32 overflow-y-auto bg-slate-50 dark:bg-slate-900 p-2 rounded-md border border-slate-200 dark:border-slate-700 space-y-2">
                    {results.results.map((r, i) => (
                        <motion.button
                            key={i}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: i * 0.05 }}
                            onClick={() => onSelectSet!(i)}
                            whileHover={{ scale: 1.01 }}
                            whileTap={{ scale: 0.99 }}
                            className={`w-full text-left text-sm text-slate-800 dark:text-slate-200 font-mono p-2 rounded-md transition-all duration-150 ${i === selectedSetIndex ? 'bg-red-100 dark:bg-red-900/30 ring-2 ring-red-500 shadow-md' : 'bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 shadow-sm'}`}
                            aria-current={i === selectedSetIndex}
                        >
                            <span className="font-semibold">{`{ ${r.set.join(', ')} }`}</span>
                            {analysisMode === 'minimumSet' && <span className="text-xs text-slate-500 ml-2 font-sans">(Time: {r.propagationTime})</span>}
                        </motion.button>
                    ))}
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
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
};

export default ResultsDisplay;
