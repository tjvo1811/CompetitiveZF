
import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { Graph, AnalysisMode } from '../types';
import { UploadCloudIcon, MousePointerIcon, PlusCircleIcon, Share2Icon, Trash2Icon } from './IconComponents';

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
    setAnalysisMode
}) => {
    const [text, setText] = useState('a-b, b-c, c-d, d-e, e-f, f-g, g-h, h-c');
    const fileInputRef = useRef<HTMLInputElement>(null);
    const debouncedText = useDebounce(text, 300);
    const isUpdatingFromGraph = useRef(false);

    // Parse text into graph
    const parseTextToGraph = useCallback((input: string): Graph => {
        const edges = input.split(',').map(s => s.trim().split('-')).filter(arr => arr.length === 2 && arr[0] && arr[1]);
        const nodeSet = new Set<string>();
        edges.forEach(([source, target]) => {
            if (source) nodeSet.add(source.trim());
            if (target) nodeSet.add(target.trim());
        });

        return {
            nodes: Array.from(nodeSet).map(id => ({ id })),
            edges: edges.map(([source, target]) => ({ source: source.trim(), target: target.trim() }))
        };
    }, []);

    // Convert graph to text format
    const graphToText = useCallback((g: Graph): string => {
        if (g.edges.length === 0) {
            // If no edges, list isolated nodes
            return g.nodes.map(n => n.id).join(', ');
        }
        return g.edges.map(e => `${e.source}-${e.target}`).join(', ');
    }, []);

    // Sync text when graph changes externally (e.g., from visual editor)
    useEffect(() => {
        // Skip if we're the ones updating the graph from text
        if (isUpdatingFromGraph.current) {
            isUpdatingFromGraph.current = false;
            return;
        }

        // Convert current graph to text and update if different
        const graphText = graphToText(graph);
        const currentGraphFromText = parseTextToGraph(text);
        
        // Check if the graphs are different
        const graphEdgeSet = new Set(graph.edges.map(e => `${e.source}-${e.target}`));
        const textEdgeSet = new Set(currentGraphFromText.edges.map(e => `${e.source}-${e.target}`));
        const graphNodeSet = new Set(graph.nodes.map(n => n.id));
        const textNodeSet = new Set(currentGraphFromText.nodes.map(n => n.id));
        
        const edgesMatch = graphEdgeSet.size === textEdgeSet.size && 
            [...graphEdgeSet].every(e => textEdgeSet.has(e));
        const nodesMatch = graphNodeSet.size === textNodeSet.size && 
            [...graphNodeSet].every(n => textNodeSet.has(n));
        
        if (!edgesMatch || !nodesMatch) {
            setText(graphText);
        }
    }, [graph, graphToText, parseTextToGraph, text]);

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

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            onImageAnalysis(e.target.files[0]);
        }
    };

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
                        className="border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-lg p-8 text-center cursor-pointer hover:border-st-red-500 transition-colors"
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <UploadCloudIcon className="mx-auto h-12 w-12 text-slate-400" />
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                            <span className="font-semibold text-st-red-600 dark:text-st-red-400">Click to upload</span> or drag and drop
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">PNG, JPG, GIF, PDF up to 10MB</p>
                    </div>
                    <input type="file" ref={fileInputRef} onChange={handleFileChange} className="hidden" accept="image/*,application/pdf" />
                </div>
            )}

            <div className="space-y-4 pt-4 mt-4 border-t border-slate-200 dark:border-slate-700">
                <h3 className="text-base font-medium text-slate-700 dark:text-slate-200">Analysis Mode</h3>
                <div className="space-y-2">
                    <div>
                        <button onClick={() => setAnalysisMode('efficient')} className={`w-full text-left p-3 rounded-lg border transition-colors ${analysisMode === 'efficient' ? 'bg-st-red-50 dark:bg-st-red-900/30 border-st-red-300 dark:border-st-red-700' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>
                            <span className={`font-semibold ${analysisMode === 'efficient' ? 'text-st-red-700 dark:text-st-red-400' : 'text-slate-800 dark:text-slate-200'}`}>Efficient Set</span>
                            <p className={`text-sm ${analysisMode === 'efficient' ? 'text-st-red-600 dark:text-st-red-300' : 'text-slate-500 dark:text-slate-400'}`}>Smallest size & fastest time.</p>
                        </button>
                    </div>
                    <div>
                        <button onClick={() => setAnalysisMode('minimumSet')} className={`w-full text-left p-3 rounded-lg border transition-colors ${analysisMode === 'minimumSet' ? 'bg-st-red-50 dark:bg-st-red-900/30 border-st-red-300 dark:border-st-red-700' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>
                            <span className={`font-semibold ${analysisMode === 'minimumSet' ? 'text-st-red-700 dark:text-st-red-400' : 'text-slate-800 dark:text-slate-200'}`}>Minimum Set</span>
                            <p className={`text-sm ${analysisMode === 'minimumSet' ? 'text-st-red-600 dark:text-st-red-300' : 'text-slate-500 dark:text-slate-400'}`}>Smallest size (Zero Forcing Number).</p>
                        </button>
                    </div>
                    <div>
                        <button onClick={() => setAnalysisMode('minimumTime')} className={`w-full text-left p-3 rounded-lg border transition-colors ${analysisMode === 'minimumTime' ? 'bg-st-red-50 dark:bg-st-red-900/30 border-st-red-300 dark:border-st-red-700' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>
                            <span className={`font-semibold ${analysisMode === 'minimumTime' ? 'text-st-red-700 dark:text-st-red-400' : 'text-slate-800 dark:text-slate-200'}`}>Minimum Propagation Time</span>
                            <p className={`text-sm ${analysisMode === 'minimumTime' ? 'text-st-red-600 dark:text-st-red-300' : 'text-slate-500 dark:text-slate-400'}`}>Fastest time, regardless of size.</p>
                        </button>
                    </div>
                    <div>
                        <button onClick={() => setAnalysisMode('competitive')} className={`w-full text-left p-3 rounded-lg border transition-colors ${analysisMode === 'competitive' ? 'bg-st-red-50 dark:bg-st-red-900/30 border-st-red-300 dark:border-st-red-700' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>
                            <span className={`font-semibold ${analysisMode === 'competitive' ? 'text-st-red-700 dark:text-st-red-400' : 'text-slate-800 dark:text-slate-200'}`}>Competitive Propagation</span>
                            <p className={`text-sm ${analysisMode === 'competitive' ? 'text-st-red-600 dark:text-st-red-300' : 'text-slate-500 dark:text-slate-400'}`}>Two disjoint efficient sets compete.</p>
                        </button>
                    </div>
                </div>
            </div>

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
