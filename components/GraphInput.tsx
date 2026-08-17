import { useState, useRef, useEffect, useCallback } from 'react';
import type { ChangeEvent, DragEvent, FC } from 'react';
import type { Graph, AnalysisMode } from '../types';
import { UploadCloudIcon, MousePointerIcon, PlusCircleIcon, Share2Icon, Trash2Icon, ChevronDownIcon } from './IconComponents';

interface GraphInputProps {
    onGraphUpdate: (graph: Graph) => void;
    onCalculate: () => void;
    onImageAnalysis: (file: File) => void;
    isCalculating: boolean;
    geminiAvailable: boolean;
    inputMode: 'manual' | 'image' | 'visual';
    setInputMode: (mode: 'manual' | 'image' | 'visual') => void;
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

// Constants for file validation
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_FILE_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'application/pdf'];

const analysisModeSections: Array<{
    id: 'standard' | 'competitive';
    title: string;
    description: string;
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
        description: 'Single-set zero forcing analyses.',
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
        description: 'Two colors take turns forcing across the graph.',
        collapsible: false,
        modes: [
            { value: 'competitive', label: 'Competitive Zero Forcing', description: 'Blue and Red alternate legal forcing moves.' }
        ]
    }
];

// Supports edges ("a-b") and isolated nodes ("a").
function parseTextToGraph(input: string): Graph {
    const tokens = input.split(',').map(token => token.trim()).filter(Boolean);
    const nodeIds = new Set<string>();
    const edges: Graph['edges'] = [];
    const seenEdges = new Set<string>();

    for (const token of tokens) {
        if (!token.includes('-')) {
            nodeIds.add(token);
            continue;
        }

        const [rawSource, rawTarget] = token.split('-');
        const source = rawSource?.trim();
        const target = rawTarget?.trim();
        if (!source || !target) continue;

        nodeIds.add(source);
        nodeIds.add(target);
        const edgeKey = `${source}-${target}`;
        if (seenEdges.has(edgeKey)) continue;

        seenEdges.add(edgeKey);
        edges.push({ source, target });
    }

    return {
        nodes: Array.from(nodeIds, id => ({ id })),
        edges,
    };
}

// Includes isolated nodes so text remains a round-trippable representation.
function graphToText(graph: Graph): string {
    const connectedNodeIds = new Set<string>();
    for (const edge of graph.edges) {
        connectedNodeIds.add(edge.source);
        connectedNodeIds.add(edge.target);
    }

    const edgeTokens = graph.edges.map(edge => `${edge.source}-${edge.target}`);
    const isolatedNodeIds = graph.nodes
        .map(node => node.id)
        .filter(nodeId => !connectedNodeIds.has(nodeId));

    return [...edgeTokens, ...isolatedNodeIds].join(', ');
}

function haveSameGraphStructure(first: Graph, second: Graph): boolean {
    const firstNodeIds = new Set(first.nodes.map(node => node.id));
    const secondNodeIds = new Set(second.nodes.map(node => node.id));
    if (firstNodeIds.size !== secondNodeIds.size ||
        [...firstNodeIds].some(nodeId => !secondNodeIds.has(nodeId))) {
        return false;
    }

    const firstEdges = new Set(first.edges.map(edge => `${edge.source}-${edge.target}`));
    const secondEdges = new Set(second.edges.map(edge => `${edge.source}-${edge.target}`));
    return firstEdges.size === secondEdges.size &&
        ![...firstEdges].some(edge => !secondEdges.has(edge));
}

function validateFile(file: File): string | null {
    if (!ALLOWED_FILE_TYPES.includes(file.type)) {
        return `Invalid file type "${file.type}". Please upload an image (PNG, JPG, GIF, WebP) or PDF.`;
    }
    if (file.size > MAX_FILE_SIZE) {
        const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
        return `File size (${sizeMB}MB) exceeds the 10MB limit.`;
    }
    return null;
}

const GraphInput: FC<GraphInputProps> = ({
    onGraphUpdate,
    onCalculate,
    onImageAnalysis,
    isCalculating,
    geminiAvailable,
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
    const [text, setText] = useState('a-b, b-c, c-d, d-e, e-f, f-g, g-h, h-c');
    const fileInputRef = useRef<HTMLInputElement>(null);
    const debouncedText = useDebounce(text, 300);
    const isUpdatingFromGraph = useRef(false);
    const [expandedSections, setExpandedSections] = useState<Record<'standard' | 'competitive', boolean>>({
        standard: true,
        competitive: true
    });
    // Image upload states
    const [isDragging, setIsDragging] = useState(false);
    const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);

    // Sync text when graph changes externally (e.g., from visual editor)
    useEffect(() => {
        // Skip if we're the ones updating the graph from text
        if (isUpdatingFromGraph.current) {
            isUpdatingFromGraph.current = false;
            return;
        }

        // Keep textarea in sync with external graph updates without
        // subscribing this effect to local text edits.
        const graphText = graphToText(graph);
        setText(prev => (prev === graphText ? prev : graphText));
    }, [graph]);

    // Auto-update graph when text changes (debounced)
    useEffect(() => {
        if (inputMode === 'manual' && debouncedText.trim()) {
            const newGraph = parseTextToGraph(debouncedText);
            if (!haveSameGraphStructure(graph, newGraph)) {
                isUpdatingFromGraph.current = true;
                onGraphUpdate(newGraph);
            }
        }
    }, [debouncedText, inputMode, onGraphUpdate, graph]);

    const parseAndSetGraph = () => {
        const newGraph = parseTextToGraph(text);
        isUpdatingFromGraph.current = true;
        onGraphUpdate(newGraph);
    };

    const handleClearGraph = () => {
        if (window.confirm("Are you sure you want to remove the whole graph? This action cannot be undone.")) {
            onGraphUpdate({ nodes: [], edges: [] });
        }
    };

    const handleTextChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
        setText(e.target.value);
    };

    // Handle file processing (used by both click and drag-and-drop)
    const handleFile = useCallback((file: File) => {
        setFileError(null);
        
        const validationError = validateFile(file);
        if (validationError) {
            setFileError(validationError);
            setSelectedFileName(null);
            return;
        }
        
        setSelectedFileName(file.name);
        onImageAnalysis(file);
        
        // Reset file input to allow re-uploading the same file
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    }, [onImageAnalysis]);

    const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) handleFile(file);
    };

    // Drag and drop handlers
    const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    }, []);

    const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    }, []);

    const handleDrop = useCallback((e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            handleFile(files[0]);
        }
    }, [handleFile]);

    const handleAnalyze = () => {
        if (inputMode === 'manual') {
            parseAndSetGraph();
            setTimeout(onCalculate, 0); // Allow state to update before calculating
        } else {
            onCalculate();
        }
    };

    const activeTabClasses = "bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-st-red-600 dark:text-st-red-400";
    const inactiveTabClasses = "bg-slate-50 dark:bg-slate-800 border-transparent text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200";

    const activeToolClasses = "bg-st-red-600 text-white";
    const inactiveToolClasses = "bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600";
    const isCompetitiveMode = analysisMode === 'competitive';
    const manualModeDescription = 'Choose a target color, then click nodes in the graph to build two disjoint starter sets for competitive forcing.';
    const toggleAnalysisSection = (sectionId: 'standard' | 'competitive') => {
        setExpandedSections(prev => ({ ...prev, [sectionId]: !prev[sectionId] }));
    };

    return (
        <div className="space-y-4 min-w-0">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-200">Define Graph</h2>

            <div>
                <div className="grid grid-cols-2 gap-1 border border-slate-200 dark:border-slate-700 rounded-md p-0.5 bg-slate-100 dark:bg-slate-800">
                    <button onClick={() => setInputMode('manual')} className={`px-1 py-1.5 rounded text-xs font-medium transition-colors ${inputMode === 'manual' ? activeTabClasses : inactiveTabClasses}`}>
                        Manual
                    </button>
                    <button onClick={() => setInputMode('visual')} className={`px-1 py-1.5 rounded text-xs font-medium transition-colors ${inputMode === 'visual' ? activeTabClasses : inactiveTabClasses}`}>
                        Visual
                    </button>
                </div>
            </div>

            {inputMode === 'manual' && (
                <div className="space-y-2">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Enter edges separated by commas (e.g., a-b, b-c).</p>
                    <textarea
                        value={text}
                        onChange={handleTextChange}
                        className="w-full h-20 p-2 text-sm border border-slate-300 dark:border-slate-600 rounded-md focus:ring-2 focus:ring-st-red-500 focus:border-st-red-500 transition bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100"
                        placeholder="a-b, b-c, c-d, a-d"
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

            {inputMode === 'image' && (
                <div className="space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">Upload an image or PDF of a graph for Gemini to analyze.</p>
                    <div
                        className={`border-2 border-dashed rounded-md p-4 text-center transition-all duration-200 ${
                            isCalculating 
                                ? 'border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800 cursor-wait' 
                                : isDragging 
                                    ? 'border-st-red-500 bg-st-red-50 dark:bg-st-red-900/20 scale-[1.02]' 
                                    : 'border-slate-300 dark:border-slate-600 cursor-pointer hover:border-st-red-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                        onClick={() => !isCalculating && fileInputRef.current?.click()}
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                    >
                        {isCalculating ? (
                            <>
                                <svg className="animate-spin mx-auto h-8 w-8 text-st-red-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                <p className="mt-2 text-sm font-medium text-st-red-600 dark:text-st-red-400">
                                    Analyzing image with Gemini...
                                </p>
                                {selectedFileName && (
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{selectedFileName}</p>
                                )}
                            </>
                        ) : isDragging ? (
                            <>
                                <UploadCloudIcon className="mx-auto h-8 w-8 text-st-red-500" />
                                <p className="mt-2 text-sm font-semibold text-st-red-600 dark:text-st-red-400">
                                    Drop your file here
                                </p>
                            </>
                        ) : (
                            <>
                                <UploadCloudIcon className="mx-auto h-8 w-8 text-slate-400" />
                                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                                    <span className="font-semibold text-st-red-600 dark:text-st-red-400">Click to upload</span> or drag and drop
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">PNG, JPG, GIF, WebP, PDF up to 10MB</p>
                                {selectedFileName && !fileError && (
                                    <p className="text-xs text-green-600 dark:text-green-400 mt-2 font-medium">
                                        Last uploaded: {selectedFileName}
                                    </p>
                                )}
                            </>
                        )}
                    </div>
                    {fileError && (
                        <div className="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-lg p-3">
                            <p className="text-sm text-red-600 dark:text-red-400">{fileError}</p>
                        </div>
                    )}
                    <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*,application/pdf" />
                </div>
            )}

            <div className="space-y-2 pt-3 mt-2 border-t border-slate-200 dark:border-slate-700">
                <h3 className="text-sm font-medium text-slate-700 dark:text-slate-200">Analysis Mode</h3>
                <div className="space-y-2">
                    {analysisModeSections.map(section => section.collapsible ? (
                        <div key={section.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60">
                            <button
                                type="button"
                                onClick={() => toggleAnalysisSection(section.id)}
                                className="flex w-full items-center justify-between gap-2 px-2 py-2 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                                aria-expanded={expandedSections[section.id]}
                            >
                                <div>
                                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{section.title}</p>
                                    <p className="text-xs leading-snug text-slate-500 dark:text-slate-400">{section.description}</p>
                                </div>
                                <ChevronDownIcon className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expandedSections[section.id] ? 'rotate-0' : '-rotate-90'}`} />
                            </button>

                            {expandedSections[section.id] && (
                                <div className="space-y-1.5 border-t border-slate-200 p-2 dark:border-slate-700">
                                    {section.modes.map(mode => (
                                        <button
                                            key={mode.value}
                                            type="button"
                                            onClick={() => setAnalysisMode(mode.value)}
                                            className={`w-full rounded-md border p-2 text-left transition-colors ${analysisMode === mode.value ? 'bg-st-red-50 dark:bg-st-red-900/30 border-st-red-300 dark:border-st-red-700' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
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
                            className={`w-full rounded-md border p-2 text-left transition-colors ${analysisMode === mode.value ? 'bg-st-red-50 dark:bg-st-red-900/30 border-st-red-300 dark:border-st-red-700' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                        >
                            <span className={`text-sm font-semibold ${analysisMode === mode.value ? 'text-st-red-700 dark:text-st-red-400' : 'text-slate-800 dark:text-slate-200'}`}>{mode.label}</span>
                            <p className={`text-xs leading-snug ${analysisMode === mode.value ? 'text-st-red-600 dark:text-st-red-300' : 'text-slate-500 dark:text-slate-400'}`}>{mode.description}</p>
                        </button>
                    )))}
                </div>
            </div>

            {isCompetitiveMode && (
                <div className="space-y-2 rounded-md border border-slate-200 dark:border-slate-700 p-2 bg-slate-50 dark:bg-slate-800/60">
                    <div className="space-y-2">
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Starter Selection</p>
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                onClick={() => setCompetitiveStarterMode('automatic')}
                                type="button"
                                className={`rounded-md px-2 py-1.5 text-xs font-medium border transition-colors ${competitiveStarterMode === 'automatic'
                                    ? 'bg-st-red-100 dark:bg-st-red-900/40 border-st-red-300 dark:border-st-red-700 text-st-red-800 dark:text-st-red-200'
                                    : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-200'
                                    }`}
                            >
                                Automatic
                            </button>
                            <button
                                onClick={() => setCompetitiveStarterMode('manual')}
                                type="button"
                                className={`rounded-md px-2 py-1.5 text-xs font-medium border transition-colors ${competitiveStarterMode === 'manual'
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
                className="mt-3 w-full bg-st-red-700 text-white text-sm font-semibold py-2 px-3 rounded-md hover:bg-st-red-800 disabled:bg-slate-400 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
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
                    "Analyze Graph"
                )}
            </button>
        </div>
    );
};

export default GraphInput;
