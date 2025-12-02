import React, { useEffect, useRef, useMemo } from 'react';
import type { CalculationResult, CompetitiveCalculationResult, AnalysisMode, GameState } from '../types';
import { PlayIcon, PauseIcon, RewindIcon, InfoIcon, ChevronLeftIcon, ChevronRightIcon, RotateCcwIcon, ChevronDownIcon, ChevronUpIcon } from './IconComponents';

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

    const nodeCounts = useMemo(() => {
        if (!gameState) return { blue: 0, red: 0 };
        let blue = 0, red = 0;
        for (const color of gameState.values()) {
            if (color === 'blue') blue++;
            if (color === 'red') red++;
        }
        return { blue, red };
    }, [gameState]);

    if (!competitiveResults || !selectedPair) {
        return (
            <div className="bg-white p-6 rounded-2xl shadow-lg space-y-5">
                <h2 className="text-lg font-semibold text-slate-700">Competitive Analysis</h2>
                <p className="text-slate-500">No disjoint efficient sets found.</p>
            </div>
        )
    }

    const totalSteps = selectedPair.history.length - 1;

    return (
        <div className="space-y-5">
            <h2 className="text-lg font-semibold text-slate-700">Competitive Analysis</h2>

            <div className="grid grid-cols-2 gap-4 text-center">
                <div className="bg-blue-100 p-3 rounded-lg">
                    <p className="text-sm font-medium text-blue-600">Blue</p>
                    <p className="text-2xl font-bold text-blue-700">{nodeCounts.blue}</p>
                </div>
                <div className="bg-red-100 p-3 rounded-lg">
                    <p className="text-sm font-medium text-red-600">Red</p>
                    <p className="text-2xl font-bold text-red-700">{nodeCounts.red}</p>
                </div>
            </div>

            <div className="bg-slate-50 border-l-4 border-slate-400 p-4 rounded-md cursor-pointer transition-colors hover:bg-slate-100" onClick={() => setIsInfoExpanded(!isInfoExpanded)}>
                <div className="flex justify-between items-start">
                    <div className="flex">
                        <div className="flex-shrink-0 pt-0.5">
                            <InfoIcon className="h-5 w-5 text-slate-500" />
                        </div>
                        <div className="ml-3">
                            {isInfoExpanded ? (
                                <p className="text-sm text-slate-700">
                                    A player's turn has two move types. First, a <span className="font-semibold">forcing move</span> colors a node's only uncolored neighbor, but only if all other neighbors are the same color. If no forcing move is made, a <span className="font-semibold">majority vote</span> colors uncolored nodes (no tie-breakers) or flips opponent nodes.
                                </p>
                            ) : (
                                <p className="text-sm text-slate-700">
                                    A player's turn has two move types: <span className="font-semibold">Forcing Move</span> or <span className="font-semibold">Majority Vote</span>.
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="ml-2 flex-shrink-0">
                        {isInfoExpanded ? <ChevronUpIcon className="h-5 w-5 text-slate-400" /> : <ChevronDownIcon className="h-5 w-5 text-slate-400" />}
                    </div>
                </div>
            </div>

            <div>
                <h3 className="font-semibold text-slate-600 mb-2">{`Found ${competitiveResults.results.length} Disjoint Pair(s)`}</h3>
                <div className="max-h-32 overflow-y-auto bg-slate-50 p-2 rounded-md border border-slate-200 space-y-2">
                    {competitiveResults.results.map((pair, i) => (
                        <button
                            key={i}
                            onClick={() => onSelectCompetitivePair(i)}
                            className={`w-full text-left text-sm font-mono p-2 rounded-md transition-all duration-150 ${i === selectedCompetitivePairIndex
                                ? 'bg-red-100 ring-2 ring-red-500 shadow-md'
                                : 'bg-white hover:bg-slate-100 shadow-sm'
                                }`}
                            aria-current={i === selectedCompetitivePairIndex}
                        >
                            <span className="font-semibold text-blue-600">{`{ ${pair.setBlue.join(', ')} }`}</span>
                            <span className="font-bold text-slate-600 mx-1"> vs </span>
                            <span className="font-semibold text-red-600">{`{ ${pair.setRed.join(', ')} }`}</span>
                        </button>
                    ))}
                </div>
            </div>

            {totalSteps > 0 && (
                <div className="pt-4 border-t border-slate-200">
                    <h3 className="font-semibold text-slate-600 mb-3">Propagation Visualization</h3>
                    <div className="flex items-center justify-between space-x-2">
                        <div className="flex items-center space-x-2">
                            <button onClick={onResetCompetition} className="p-2 rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 transition disabled:opacity-50" aria-label="Reset Animation" disabled={!competitiveAnimationState || competitiveAnimationState.currentStep === 0}><RewindIcon className="h-5 w-5" /></button>
                            <button onClick={handlePlayPause} className="p-3 rounded-full bg-red-600 text-white hover:bg-red-700 transition" aria-label={competitiveAnimationState?.isPlaying ? "Pause" : "Play"}>{competitiveAnimationState?.isPlaying ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="h-6 w-6" />}</button>
                        </div>
                        <div className="flex items-center space-x-2">
                            <button onClick={handlePreviousStep} className="p-2 rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 transition disabled:opacity-50" aria-label="Previous Step" disabled={!competitiveAnimationState || competitiveAnimationState.currentStep === 0}><ChevronLeftIcon className="h-5 w-5" /></button>
                            <div className="text-center w-16"><p className="text-sm text-slate-500">Step</p><p className="text-xl font-bold text-slate-800">{competitiveAnimationState?.currentStep ?? 0} / {totalSteps}</p></div>
                            <button onClick={handleNextStep} className="p-2 rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 transition disabled:opacity-50" aria-label="Next Step" disabled={!!competitiveAnimationState && competitiveAnimationState.currentStep >= totalSteps}><ChevronRightIcon className="h-5 w-5" /></button>
                        </div>
                    </div>
                </div>
            )}
        </div>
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
            <div className="bg-white p-6 rounded-2xl shadow-lg space-y-5">
                <h2 className="text-lg font-semibold text-slate-700">Analysis Results</h2>
                <p className="text-slate-500">No valid set found for this configuration.</p>
            </div>
        )
    }

    const { set: selectedSet, propagationTime } = selectedResult;

    return (
        <div className="space-y-5">
            <h2 className="text-lg font-semibold text-slate-700">Analysis Results</h2>
            <div className="grid grid-cols-2 gap-4 text-center">
                <div className="bg-slate-100 p-4 rounded-lg"><p className="text-sm font-medium text-slate-500">{currentTitles.size}</p><p className="text-3xl font-bold text-red-600">{selectedSet.length}</p></div>
                <div className="bg-slate-100 p-4 rounded-lg"><p className="text-sm font-medium text-slate-500">{currentTitles.time}</p><p className="text-3xl font-bold text-red-600">{propagationTime}</p></div>
            </div>
            <div className="bg-red-50 border-l-4 border-red-400 p-4 rounded-md"><div className="flex"><div className="flex-shrink-0"><InfoIcon className="h-5 w-5 text-red-400" /></div><div className="ml-3"><p className="text-sm text-red-700">{currentTitles.info}</p></div></div></div>
            <div>
                <h3 className="font-semibold text-slate-600 mb-2">{currentTitles.sets(results.results.length)}</h3>
                <div className="max-h-32 overflow-y-auto bg-slate-50 p-2 rounded-md border border-slate-200 space-y-2">
                    {results.results.map((r, i) => (
                        <button key={i} onClick={() => onSelectSet!(i)} className={`w-full text-left text-sm text-slate-800 font-mono p-2 rounded-md transition-all duration-150 ${i === selectedSetIndex ? 'bg-red-100 ring-2 ring-red-500 shadow-md' : 'bg-white hover:bg-slate-100 shadow-sm'}`} aria-current={i === selectedSetIndex}>
                            <span className="font-semibold">{`{ ${r.set.join(', ')} }`}</span>
                            {analysisMode === 'minimumSet' && <span className="text-xs text-slate-500 ml-2 font-sans">(Time: {r.propagationTime})</span>}
                        </button>
                    ))}
                </div>
            </div>
            {propagationTime > 0 && (
                <div className="pt-4 border-t border-slate-200">
                    <h3 className="font-semibold text-slate-600 mb-3">Propagation Visualization</h3>
                    <div className="flex items-center justify-between space-x-2">
                        <div className="flex items-center space-x-2">
                            <button onClick={handleReset} className="p-2 rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 transition disabled:opacity-50" aria-label="Reset Animation" disabled={!animationState || animationState.currentStep === 0}><RewindIcon className="h-5 w-5" /></button>
                            <button onClick={handlePlayPause} className="p-3 rounded-full bg-red-600 text-white hover:bg-red-700 transition" aria-label={animationState?.isPlaying ? "Pause" : "Play"}>{animationState?.isPlaying ? <PauseIcon className="h-6 w-6" /> : <PlayIcon className="h-6 w-6" />}</button>
                        </div>
                        <div className="flex items-center space-x-2">
                            <button onClick={handlePreviousStep} className="p-2 rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 transition disabled:opacity-50" aria-label="Previous Step" disabled={!animationState || animationState.currentStep === 0}><ChevronLeftIcon className="h-5 w-5" /></button>
                            <div className="text-center w-16"><p className="text-sm text-slate-500">Step</p><p className="text-xl font-bold text-slate-800">{animationState?.currentStep ?? 0} / {propagationTime}</p></div>
                            <button onClick={handleNextStep} className="p-2 rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 transition disabled:opacity-50" aria-label="Next Step" disabled={!!animationState && animationState.currentStep >= propagationTime}><ChevronRightIcon className="h-5 w-5" /></button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ResultsDisplay;