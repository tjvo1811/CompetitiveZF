
import React, { useState, useRef, useEffect, useCallback } from 'react';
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

type AnalysisModeSectionId = 'standard' | 'competitive';

const competitiveAnalysisModes: AnalysisMode[] = ['simultaneousCompetitive', 'manualDisjoint'];

const analysisModeSections: Array<{
    id: AnalysisModeSectionId;
    title: string;
    description: string;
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
        modes: [
            { value: 'efficient', label: 'Efficient Set', description: 'Smallest size & fastest time.' },
            { value: 'minimumSet', label: 'Minimum Set', description: 'Smallest size (Zero Forcing Number).' },
            { value: 'minimumTime', label: 'Minimum Propagation Time', description: 'Fastest time, regardless of size.' }
        ]
    },
    {
        id: 'competitive',
        title: 'Simultaneous Propagation',
        description: 'Two-set propagation resolved at the same time.',
        modes: [
            { value: 'simultaneousCompetitive', label: 'Simultaneous Propagation', description: 'Both colors force simultaneously; ties create purple nodes.' }
        ]
    }
];

const GraphInput: React.FC<GraphInputProps> = ({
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
    const [expandedSections, setExpandedSections] = useState<Record<AnalysisModeSectionId, boolean>>(() => ({
        standard: false,
        competitive: true
    }));
    const hasInitializedExpandedSections = useRef(false);
    
    // Image upload states
    const [isDragging, setIsDragging] = useState(false);
    const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);

    useEffect(() => {
        if (!hasInitializedExpandedSections.current) {
            hasInitializedExpandedSections.current = true;
            return;
        }
        const activeSection: AnalysisModeSectionId = competitiveAnalysisModes.includes(analysisMode) ? 'competitive' : 'standard';
        setExpandedSections(prev => (prev[activeSection] ? prev : { ...prev, [activeSection]: true }));
    }, [analysisMode]);

    // Parse text into graph. Supports edges ("a-b") and isolated nodes ("a").
    const parseTextToGraph = useCallback((input: string): Graph => {
        const tokens = input.split(',').map(s => s.trim()).filter(Boolean);
        const nodeSet = new Set<string>();
        const edges: { source: string; target: string }[] = [];
        const seenEdges = new Set<string>();

        tokens.forEach(token => {
            if (token.includes('-')) {
                const [rawSource, rawTarget] = token.split('-');
                const source = rawSource?.trim();
                const target = rawTarget?.trim();
                if (source && target) {
                    nodeSet.add(source);
                    nodeSet.add(target);
                    const key = `${source}-${target}`;
                    if (!seenEdges.has(key)) {
                        seenEdges.add(key);
                        edges.push({ source, target });
                    }
                }
            } else {
                nodeSet.add(token);
            }
        });

        return {
            nodes: Array.from(nodeSet).map(id => ({ id })),
            edges
        };
    }, []);

    // Convert graph to text format. Includes edges AND any isolated nodes
    // so the text box is a complete round-trippable representation.
    const graphToText = useCallback((g: Graph): string => {
        const connected = new Set<string>();
        g.edges.forEach(e => {
            connected.add(e.source);
            connected.add(e.target);
        });
        const isolated = g.nodes.map(n => n.id).filter(id => !connected.has(id));
        const edgeTokens = g.edges.map(e => `${e.source}-${e.target}`);
        return [...edgeTokens, ...isolated].join(', ');
    }, []);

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
    }, [graph, graphToText]);

    // Auto-update graph when text changes (debounced)
    useEffect(() => {
        if (inputMode === 'manual' && debouncedText.trim()) {
            const newGraph = parseTextToGraph(debouncedText);
            // Only update if the graph actually changed
            const currentNodes = new Set(graph.nodes.map(n => n.id));
            const newNodes = new Set(newGraph.nodes.map(n => n.id));
            const currentEdges = new Set(graph.edges.map(e => `${e.source}-${e.target}`));
            const newEdges = new Set(newGraph.edges.map(e => `${e.source}-${e.target}`));
            
            const nodesChanged = currentNodes.size !== newNodes.size || 
                [...currentNodes].some(n => !newNodes.has(n));
            const edgesChanged = currentEdges.size !== newEdges.size || 
                [...currentEdges].some(e => !newEdges.has(e));
            
            if (nodesChanged || edgesChanged) {
                isUpdatingFromGraph.current = true;
                onGraphUpdate(newGraph);
            }
        }
    }, [debouncedText, inputMode, parseTextToGraph, onGraphUpdate, graph]);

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

    const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        setText(e.target.value);
    };

    // File validation function
    const validateFile = (file: File): string | null => {
        if (!ALLOWED_FILE_TYPES.includes(file.type)) {
            return `Invalid file type "${file.type}". Please upload an image (PNG, JPG, GIF, WebP) or PDF.`;
        }
        if (file.size > MAX_FILE_SIZE) {
            const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
            return `File size (${sizeMB}MB) exceeds the 10MB limit.`;
        }
        return null;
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

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            handleFile(e.target.files[0]);
        }
    };

    // Drag and drop handlers
    const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    }, []);

    const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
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

    const toggleAnalysisSection = (sectionId: AnalysisModeSectionId) => {
        setExpandedSections(prev => ({ ...prev, [sectionId]: !prev[sectionId] }));
    };

    const activeTabClasses = "bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-st-red-600 dark:text-st-red-400";
    const inactiveTabClasses = "bg-slate-50 dark:bg-slate-800 border-transparent text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200";

    const activeToolClasses = "bg-st-red-600 text-white";
    const inactiveToolClasses = "bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600";
    const isCompetitiveMode = analysisMode === 'simultaneousCompetitive';
    const isManualCompetitiveMode =
        analysisMode === 'manualDisjoint' ||
        (isCompetitiveMode && competitiveStarterMode === 'manual');
    const manualModeDescription = 'Choose a target color, then click nodes in the graph to build two disjoint starter sets for simultaneous propagation.';

    return (
        <div className="space-y-6">
            <h2 className="text-lg font-semibold mb-4 text-slate-700 dark:text-slate-200">Define Graph</h2>

            <div className="mb-4">
                <div className="grid grid-cols-3 border border-slate-200 dark:border-slate-700 rounded-lg p-1 space-x-1 bg-slate-100 dark:bg-slate-800">
                    <button onClick={() => setInputMode('manual')} className={`p-2 rounded-md text-sm font-medium transition-colors ${inputMode === 'manual' ? activeTabClasses : inactiveTabClasses}`}>
                        Manual
                    </button>
                    <button onClick={() => setInputMode('visual')} className={`p-2 rounded-md text-sm font-medium transition-colors ${inputMode === 'visual' ? activeTabClasses : inactiveTabClasses}`}>
                        Visual Editor
                    </button>
                    <button onClick={() => setInputMode('image')} className={`p-2 rounded-md text-sm font-medium transition-colors ${inputMode === 'image' ? activeTabClasses : inactiveTabClasses}`} disabled={!geminiAvailable}>
                        From Image
                    </button>
                </div>
            </div>

            {inputMode === 'manual' && (
                <div className="space-y-4">
                    <p className="text-sm text-slate-500 dark:text-slate-400">Enter edges separated by commas (e.g., a-b, b-c).</p>
                    <textarea
                        value={text}
                        onChange={handleTextChange}
                        className="w-full h-28 p-2 border border-slate-300 dark:border-slate-600 rounded-md focus:ring-2 focus:ring-st-red-500 focus:border-st-red-500 transition bg-white dark:bg-slate-700 text-slate-800 dark:text-slate-100"
                        placeholder="a-b, b-c, c-d, a-d"
                    />
                </div>
            )}

            {inputMode === 'visual' && (
                <div className="space-y-4">
                    <p className="text-sm text-slate-500 dark:text-slate-400">Use the tools below to build your graph on the canvas.</p>
                    <div className="flex justify-between items-center bg-slate-100 dark:bg-slate-800 p-2 rounded-lg">
                        <div className="flex items-center space-x-1 border border-slate-200 dark:border-slate-600 rounded-md">
                            <button onClick={() => setVisualEditorTool('select')} className={`p-2 transition-colors rounded-l-md ${visualEditorTool === 'select' ? activeToolClasses : inactiveToolClasses}`} aria-label="Select Tool" title="Select Tool"><MousePointerIcon className="h-5 w-5" /></button>
                            <button onClick={() => setVisualEditorTool('addNode')} className={`p-2 transition-colors border-l border-slate-200 dark:border-slate-600 ${visualEditorTool === 'addNode' ? activeToolClasses : inactiveToolClasses}`} aria-label="Add Node Tool" title="Add Node"><PlusCircleIcon className="h-5 w-5" /></button>
                            <button onClick={() => setVisualEditorTool('addEdge')} className={`p-2 transition-colors border-l border-slate-200 dark:border-slate-600 ${visualEditorTool === 'addEdge' ? activeToolClasses : inactiveToolClasses}`} aria-label="Add Edge Tool" title="Add Edge"><Share2Icon className="h-5 w-5" /></button>
                            <button onClick={() => setVisualEditorTool('remove')} className={`p-2 transition-colors border-l border-slate-200 dark:border-slate-600 rounded-r-md ${visualEditorTool === 'remove' ? activeToolClasses : inactiveToolClasses}`} aria-label="Remove Tool" title="Remove Node/Edge"><Trash2Icon className="h-5 w-5" /></button>
                        </div>
                        <button onClick={handleClearGraph} className="p-2 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-st-red-500 hover:text-white border border-slate-200 dark:border-slate-600 rounded-md transition-colors" aria-label="Clear Graph" title="Remove Whole Graph"><Trash2Icon className="h-5 w-5" /></button>
                    </div>
                </div>
            )}

            {inputMode === 'image' && (
                <div className="space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">Upload an image or PDF of a graph for Gemini to analyze.</p>
                    <div
                        className={`border-2 border-dashed rounded-lg p-8 text-center transition-all duration-200 ${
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
                                <svg className="animate-spin mx-auto h-12 w-12 text-st-red-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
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
                                <UploadCloudIcon className="mx-auto h-12 w-12 text-st-red-500" />
                                <p className="mt-2 text-sm font-semibold text-st-red-600 dark:text-st-red-400">
                                    Drop your file here
                                </p>
                            </>
                        ) : (
                            <>
                                <UploadCloudIcon className="mx-auto h-12 w-12 text-slate-400" />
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

            <div className="space-y-4 pt-4 mt-4 border-t border-slate-200 dark:border-slate-700">
                <h3 className="text-base font-medium text-slate-700 dark:text-slate-200">Analysis Mode</h3>
                <div className="space-y-3">
                    {analysisModeSections.map(section => (
                        <div key={section.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/60">
                            <button
                                type="button"
                                onClick={() => toggleAnalysisSection(section.id)}
                                className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800"
                                aria-expanded={expandedSections[section.id]}
                            >
                                <p className="font-semibold text-slate-800 dark:text-slate-100">{section.title}</p>
                                <ChevronDownIcon className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${expandedSections[section.id] ? 'rotate-0' : '-rotate-90'}`} />
                            </button>

                            {expandedSections[section.id] && (
                                <div className="space-y-2 border-t border-slate-200 p-3 dark:border-slate-700">
                                    {section.modes.map(mode => (
                                        <button
                                            key={mode.value}
                                            type="button"
                                            onClick={() => setAnalysisMode(mode.value)}
                                            className={`w-full rounded-lg border p-3 text-left transition-colors ${analysisMode === mode.value ? 'bg-st-red-50 dark:bg-st-red-900/30 border-st-red-300 dark:border-st-red-700' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                                        >
                                            <span className={`font-semibold ${analysisMode === mode.value ? 'text-st-red-700 dark:text-st-red-400' : 'text-slate-800 dark:text-slate-200'}`}>{mode.label}</span>
                                            <p className={`text-sm ${analysisMode === mode.value ? 'text-st-red-600 dark:text-st-red-300' : 'text-slate-500 dark:text-slate-400'}`}>{mode.description}</p>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {isCompetitiveMode && (
                <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-700 p-3 bg-slate-50 dark:bg-slate-800/60">
                    <div className="space-y-2">
                        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Starter Selection</p>
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                onClick={() => setCompetitiveStarterMode('automatic')}
                                type="button"
                                className={`rounded-md px-3 py-2 text-sm font-medium border transition-colors ${competitiveStarterMode === 'automatic'
                                    ? 'bg-st-red-100 dark:bg-st-red-900/40 border-st-red-300 dark:border-st-red-700 text-st-red-800 dark:text-st-red-200'
                                    : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-200'
                                    }`}
                            >
                                Automatic
                            </button>
                            <button
                                onClick={() => setCompetitiveStarterMode('manual')}
                                type="button"
                                className={`rounded-md px-3 py-2 text-sm font-medium border transition-colors ${competitiveStarterMode === 'manual'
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
                                    className={`rounded-md px-3 py-2 text-sm font-medium border transition-colors ${manualSelectionTarget === 'blue'
                                        ? 'bg-blue-100 dark:bg-blue-900/40 border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200'
                                        : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-200'
                                        }`}
                                >
                                    Select Blue Nodes
                                </button>
                                <button
                                    onClick={() => setManualSelectionTarget('red')}
                                    className={`rounded-md px-3 py-2 text-sm font-medium border transition-colors ${manualSelectionTarget === 'red'
                                        ? 'bg-red-100 dark:bg-red-900/40 border-red-300 dark:border-red-700 text-red-800 dark:text-red-200'
                                        : 'bg-white dark:bg-slate-700 border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-200'
                                        }`}
                                >
                                    Select Red Nodes
                                </button>
                            </div>
                            <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                                <p><span className="font-semibold text-blue-700 dark:text-blue-300">Blue:</span> {manualBlueSet.length > 0 ? manualBlueSet.join(', ') : 'None selected'}</p>
                                <p><span className="font-semibold text-red-700 dark:text-red-300">Red:</span> {manualRedSet.length > 0 ? manualRedSet.join(', ') : 'None selected'}</p>
                            </div>
                            <button
                                onClick={onClearManualSets}
                                type="button"
                                className="w-full rounded-md border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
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
                className="mt-6 w-full bg-st-red-700 text-white font-semibold py-2 px-4 rounded-lg hover:bg-st-red-800 disabled:bg-slate-400 disabled:cursor-not-allowed flex items-center justify-center transition-all duration-200 ease-in-out transform hover:scale-105 disabled:scale-100 whitespace-nowrap"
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
