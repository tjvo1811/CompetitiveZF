import { useState, useRef, useEffect } from 'react';
import type { ChangeEvent, FC } from 'react';
import type { Graph, AnalysisMode } from '../types';
import { MousePointerIcon, PlusCircleIcon, Share2Icon, Trash2Icon, ChevronDownIcon } from './IconComponents';
import { formatEdgeList, haveSameGraphStructure, parseEdgeList } from '../services/graphFormat';

interface GraphInputProps {
    onGraphUpdate: (graph: Graph) => void;
    onCalculate: (graphOverride?: Graph) => void;
    isCalculating: boolean;
    inputMode: 'manual' | 'visual';
    setInputMode: (mode: 'manual' | 'visual') => void;
    visualEditorTool: 'select' | 'addNode' | 'addEdge' | 'remove';
    setVisualEditorTool: (tool: 'select' | 'addNode' | 'addEdge' | 'remove') => void;
    graph: Graph;
    analysisMode: AnalysisMode;
    setAnalysisMode: (mode: AnalysisMode) => void;
    competitiveStarterMode: 'automatic' | 'manual';
    setCompetitiveStarterMode: (mode: 'automatic' | 'manual') => void;
    manualBlueSet: string[];
    manualRedSet: string[];
    manualSelectionTarget: 'blue' | 'red';
    setManualSelectionTarget: (target: 'blue' | 'red') => void;
    onClearManualSets: () => void;
}

// Custom debounce hook
function useDebounce<T>(value: T, delay: number): T {
    const [debouncedValue, setDebouncedValue] = useState<T>(value);

    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedValue(value);
        }, delay);

        return () => {
            clearTimeout(handler);
        };
    }, [value, delay]);

    return debouncedValue;
}

const analysisModeSections: Array<{
    id: 'standard' | 'competitive';
    title: string;
    collapsible: boolean;
    modes: Array<{
        value: AnalysisMode;
        label: string;
        description: string;
    }>;
}> = [
    {
        id: 'standard',
        title: 'Standard Zero Forcing',
        collapsible: true,
        modes: [
            { value: 'efficient', label: 'Efficient Set', description: 'Smallest size & fastest time.' },
            { value: 'minimumSet', label: 'Minimum Set', description: 'Smallest size (Zero Forcing Number).' },
            { value: 'minimumTime', label: 'Minimum Propagation Time', description: 'Fastest time, regardless of size.' }
        ]
    },
    {
        id: 'competitive',
        title: 'Competitive Zero Forcing',
        collapsible: false,
        modes: [
            { value: 'competitive', label: 'Competitive Zero Forcing', description: 'Blue and Red force simultaneously in rounds.' }
        ]
    }
];

const GraphInput: FC<GraphInputProps> = ({
    onGraphUpdate,
    onCalculate,
    isCalculating,
    inputMode,
    setInputMode,
    visualEditorTool,
    setVisualEditorTool,
    graph,
    analysisMode,
    setAnalysisMode,
    competitiveStarterMode,
    setCompetitiveStarterMode,
    manualBlueSet,
    manualRedSet,
    manualSelectionTarget,
    setManualSelectionTarget,
    onClearManualSets
}) => {
    const [text, setText] = useState(() => formatEdgeList(graph));
    const textInputRef = useRef<HTMLTextAreaElement>(null);
    const graphRef = useRef(graph);
    const onGraphUpdateRef = useRef(onGraphUpdate);
    graphRef.current = graph;
    onGraphUpdateRef.current = onGraphUpdate;
    const debouncedText = useDebounce(text, 300);
    const [expandedSections, setExpandedSections] = useState<Record<'standard' | 'competitive', boolean>>({
        standard: false,
        competitive: true
    });
    // Preserve equivalent user formatting, but replace stale text after a preset
    // or visual edit changes the graph structure.
    useEffect(() => {
        setText(currentText => haveSameGraphStructure(parseEdgeList(currentText), graph)
            ? currentText
            : formatEdgeList(graph));
    }, [graph]);

    // Auto-update graph when text changes (debounced)
    useEffect(() => {
        if (inputMode === 'manual') {
            const newGraph = parseEdgeList(debouncedText);
            if (!haveSameGraphStructure(graphRef.current, newGraph)) {
                onGraphUpdateRef.current(newGraph);
            }
        }
    }, [debouncedText, inputMode]);

    const handleClearGraph = () => {
        if (window.confirm("Are you sure you want to remove the whole graph? This action cannot be undone.")) {
            onGraphUpdate({ nodes: [], edges: [] });
        }
    };

    const handleTextChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
        setText(e.target.value);
    };

    const handleAnalyze = () => {
        if (inputMode === 'manual') {
            const currentText = textInputRef.current?.value ?? text;
            const newGraph = parseEdgeList(currentText);
            onCalculate(newGraph);
        } else {
            onCalculate();
        }
    };

    const activeTabClasses = "bg-[var(--lab-panel)] border-[var(--lab-red)] text-st-red-700 dark:border-[var(--lab-amber)] dark:text-amber-400";
    const inactiveTabClasses = "bg-transparent border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200";

    const activeToolClasses = "bg-st-red-600 text-white";
    const inactiveToolClasses = "bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600";
    const isCompetitiveMode = analysisMode === 'competitive';
    const manualModeDescription = 'Choose a color, then click nodes to build disjoint starter sets. Either set may be empty, and the result may be complete or incomplete.';
    const toggleAnalysisSection = (sectionId: 'standard' | 'competitive') => {
        setExpandedSections(prev => ({ ...prev, [sectionId]: !prev[sectionId] }));
    };

    return (
        <div className="space-y-3.5 min-w-0">
            <h2 className="lab-section-label">01 // Define Graph</h2>

            <div>
                <div className="grid grid-cols-2 gap-px border border-[var(--lab-line)] bg-black/5 dark:bg-white/5">
                    <button onClick={() => setInputMode('manual')} className={`lab-mono border px-1 py-1.5 text-[11px] font-bold uppercase tracking-wide transition-colors ${inputMode === 'manual' ? activeTabClasses : inactiveTabClasses}`}>
                        Edge List
                    </button>
                    <button onClick={() => setInputMode('visual')} className={`lab-mono border px-1 py-1.5 text-[11px] font-bold uppercase tracking-wide transition-colors ${inputMode === 'visual' ? activeTabClasses : inactiveTabClasses}`}>
                        Visual
                    </button>
                </div>
            </div>

            {inputMode === 'manual' && (
                <div className="space-y-2">
                    <p className="lab-mono text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">Enter comma-separated edges, e.g. 1-2, 2-3.</p>
                    <textarea
                        ref={textInputRef}
                        value={text}
                        onChange={handleTextChange}
                        className="w-full h-20 p-2 text-sm border transition"
                        placeholder="1-2, 2-3, 3-4, 1-4"
                    />
                </div>
            )}

            {inputMode === 'visual' && (
                <div className="space-y-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Use the tools below on the canvas.</p>
                    <div className="flex justify-between items-center bg-slate-100 dark:bg-slate-800 p-1.5 rounded-md">
                        <div className="flex items-center space-x-1 border border-slate-200 dark:border-slate-600 rounded-md">
                            <button onClick={() => setVisualEditorTool('select')} className={`p-1.5 transition-colors rounded-l-md ${visualEditorTool === 'select' ? activeToolClasses : inactiveToolClasses}`} aria-label="Select Tool" title="Select Tool"><MousePointerIcon className="h-4 w-4" /></button>
                            <button onClick={() => setVisualEditorTool('addNode')} className={`p-1.5 transition-colors border-l border-slate-200 dark:border-slate-600 ${visualEditorTool === 'addNode' ? activeToolClasses : inactiveToolClasses}`} aria-label="Add Node Tool" title="Add Node"><PlusCircleIcon className="h-4 w-4" /></button>
                            <button onClick={() => setVisualEditorTool('addEdge')} className={`p-1.5 transition-colors border-l border-slate-200 dark:border-slate-600 ${visualEditorTool === 'addEdge' ? activeToolClasses : inactiveToolClasses}`} aria-label="Add Edge Tool" title="Add Edge"><Share2Icon className="h-4 w-4" /></button>
                            <button onClick={() => setVisualEditorTool('remove')} className={`p-1.5 transition-colors border-l border-slate-200 dark:border-slate-600 rounded-r-md ${visualEditorTool === 'remove' ? activeToolClasses : inactiveToolClasses}`} aria-label="Remove Tool" title="Remove Node/Edge"><Trash2Icon className="h-4 w-4" /></button>
                        </div>
                        <button onClick={handleClearGraph} className="p-1.5 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-st-red-500 hover:text-white border border-slate-200 dark:border-slate-600 rounded-md transition-colors" aria-label="Clear Graph" title="Remove Whole Graph"><Trash2Icon className="h-4 w-4" /></button>
                    </div>
                </div>
            )}

            <div className="space-y-2 pt-3 mt-2 border-t border-slate-200 dark:border-slate-700">
                <h3 className="lab-section-label">02 // Analysis</h3>
                <div className="space-y-2">
                    {analysisModeSections.map(section => section.collapsible ? (
                        <div key={section.id} className="overflow-hidden border border-[var(--lab-line)] bg-transparent">
                            <button
                                type="button"
                                onClick={() => toggleAnalysisSection(section.id)}
                                className="flex w-full items-center justify-between gap-2 px-2 py-2 text-left transition-colors hover:bg-black/[0.035] dark:hover:bg-white/[0.035]"
                                aria-expanded={expandedSections[section.id]}
                            >
                                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{section.title}</p>
                                <ChevronDownIcon className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expandedSections[section.id] ? 'rotate-0' : '-rotate-90'}`} />
                            </button>

                            {expandedSections[section.id] && (
                                <div className="space-y-1.5 border-t border-[var(--lab-line)] p-2">
                                    {section.modes.map(mode => (
                                        <button
                                            key={mode.value}
                                            type="button"
                                            onClick={() => setAnalysisMode(mode.value)}
                                            className={`w-full border p-2 text-left transition-colors ${analysisMode === mode.value ? 'bg-st-red-50/70 dark:bg-st-red-900/20 border-st-red-700 dark:border-[var(--lab-amber)]' : 'bg-transparent border-[var(--lab-line)] hover:bg-black/[0.035] dark:hover:bg-white/[0.035]'}`}
                                        >
                                            <span className={`text-sm font-semibold ${analysisMode === mode.value ? 'text-st-red-700 dark:text-st-red-400' : 'text-slate-800 dark:text-slate-200'}`}>{mode.label}</span>
                                            <p className={`text-xs leading-snug ${analysisMode === mode.value ? 'text-st-red-600 dark:text-st-red-300' : 'text-slate-500 dark:text-slate-400'}`}>{mode.description}</p>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    ) : section.modes.map(mode => (
                        <button
                            key={mode.value}
                            type="button"
                            onClick={() => setAnalysisMode(mode.value)}
                            className={`w-full border p-2 text-left transition-colors ${analysisMode === mode.value ? 'bg-st-red-50/70 dark:bg-st-red-900/20 border-st-red-700 dark:border-[var(--lab-amber)]' : 'bg-transparent border-[var(--lab-line)] hover:bg-black/[0.035] dark:hover:bg-white/[0.035]'}`}
                        >
                            <span className={`text-sm font-semibold ${analysisMode === mode.value ? 'text-st-red-700 dark:text-st-red-400' : 'text-slate-800 dark:text-slate-200'}`}>{mode.label}</span>
                        </button>
                    )))}
                </div>
            </div>

            {isCompetitiveMode && (
                <div className="space-y-2 border-t border-[var(--lab-line)] pt-3">
                    <div className="space-y-2">
                        <p className="lab-section-label">03 // Starters</p>
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                onClick={() => setCompetitiveStarterMode('automatic')}
                                type="button"
                                className={`lab-mono px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide border transition-colors ${competitiveStarterMode === 'automatic'
                                    ? 'bg-st-red-100 dark:bg-st-red-900/40 border-st-red-300 dark:border-st-red-700 text-st-red-800 dark:text-st-red-200'
                                    : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-200'
                                    }`}
                            >
                                Automatic
                            </button>
                            <button
                                onClick={() => setCompetitiveStarterMode('manual')}
                                type="button"
                                className={`lab-mono px-2 py-1.5 text-[11px] font-bold uppercase tracking-wide border transition-colors ${competitiveStarterMode === 'manual'
                                    ? 'bg-st-red-100 dark:bg-st-red-900/40 border-st-red-300 dark:border-st-red-700 text-st-red-800 dark:text-st-red-200'
                                    : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-200'
                                    }`}
                            >
                                Manual
                            </button>
                        </div>
                    </div>

                    {competitiveStarterMode === 'manual' && (
                        <>
                            <p className="text-sm text-slate-600 dark:text-slate-300">
                                {manualModeDescription}
                            </p>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    onClick={() => setManualSelectionTarget('blue')}
                                    className={`rounded-md px-2 py-1.5 text-xs font-medium border transition-colors ${manualSelectionTarget === 'blue'
                                        ? 'bg-blue-100 dark:bg-blue-900/40 border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200'
                                        : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-200'
                                        }`}
                                >
                                    Blue
                                </button>
                                <button
                                    onClick={() => setManualSelectionTarget('red')}
                                    className={`rounded-md px-2 py-1.5 text-xs font-medium border transition-colors ${manualSelectionTarget === 'red'
                                        ? 'bg-red-100 dark:bg-red-900/40 border-red-300 dark:border-red-700 text-red-800 dark:text-red-200'
                                        : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-200'
                                        }`}
                                >
                                    Red
                                </button>
                            </div>
                            <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                                <p><span className="font-semibold text-blue-700 dark:text-blue-300">Blue:</span> {manualBlueSet.length > 0 ? manualBlueSet.join(', ') : 'None selected'}</p>
                                <p><span className="font-semibold text-red-700 dark:text-red-300">Red:</span> {manualRedSet.length > 0 ? manualRedSet.join(', ') : 'None selected'}</p>
                            </div>
                            <button
                                onClick={onClearManualSets}
                                type="button"
                                className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                            >
                                Clear Manual Selections
                            </button>
                        </>
                    )}
                </div>
            )}

            <button
                onClick={handleAnalyze}
                disabled={isCalculating || (inputMode === 'manual' && text.trim() === '') || (inputMode !== 'manual' && graph.nodes.length === 0)}
                className="lab-run-button mt-3 w-full text-white text-sm font-bold py-2.5 px-3 disabled:bg-slate-400 disabled:cursor-not-allowed flex items-center justify-center transition-all"
            >
                {isCalculating ? (
                    <>
                        <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                        </svg>
                        Calculating...
                    </>
                ) : (
                    "Run Analysis ↵"
                )}
            </button>
        </div>
    );
};

export default GraphInput;
