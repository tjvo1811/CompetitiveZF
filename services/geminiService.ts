
import { GoogleGenAI, Type } from "@google/genai";
import type { Graph } from '../types';

async function fileToGenerativePart(file: File) {
  const base64EncodedDataPromise = new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
    reader.readAsDataURL(file);
  });
  return {
    inlineData: { data: await base64EncodedDataPromise, mimeType: file.type },
  };
}

export async function getGraphFromImage(ai: GoogleGenAI, file: File): Promise<Graph> {
  const imagePart = await fileToGenerativePart(file);

  const prompt = `You are an expert in graph theory. Analyze the provided image of a graph. Identify all vertices (nodes) and the edges (lines) connecting them. Represent the graph as a JSON object.

Instructions:
- The "nodes" key should be an array of objects, each with:
  * "id": a unique string identifier (use labels from image if available, otherwise "v1", "v2", "v3", etc.)
  * "x": the X coordinate of the vertex center in the image (as a number, use pixel coordinates from the image)
  * "y": the Y coordinate of the vertex center in the image (as a number, use pixel coordinates from the image)
- The "edges" key should be an array of objects, each with "source" and "target" properties, corresponding to the node IDs.
- Extract the EXACT pixel positions of each vertex as they appear in the image. Preserve the relative layout, spacing, and proportions.
- Coordinates should be relative to the top-left corner of the image (x=0, y=0 at top-left).
- Include ALL vertices visible in the image, even if they appear unlabeled.
- Include ALL edges visible in the image that connect the vertices.
- Do not skip any vertices or edges. Be thorough and complete.
- Ensure the output is only a valid JSON object with no additional text.`;

  try {
    const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts: [imagePart, { text: prompt }] },
        config: {
            responseMimeType: "application/json",
            responseSchema: {
                type: Type.OBJECT,
                properties: {
                    nodes: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                id: { type: Type.STRING },
                                x: { type: Type.NUMBER },
                                y: { type: Type.NUMBER }
                            },
                            required: ["id", "x", "y"]
                        }
                    },
                    edges: {
                        type: Type.ARRAY,
                        items: {
                            type: Type.OBJECT,
                            properties: {
                                source: { type: Type.STRING },
                                target: { type: Type.STRING }
                            },
                            required: ["source", "target"]
                        }
                    }
                },
                required: ["nodes", "edges"]
            }
        }
    });

    if (!response || !response.text) {
        console.error("Invalid response from API:", response);
        throw new Error("Invalid response from Gemini API. The API did not return any text content.");
    }

    const jsonText = response.text.trim();
    
    if (!jsonText) {
        throw new Error("Empty response from Gemini API. The API returned no content.");
    }
    
    // Log the raw response for debugging
    console.log("Gemini API raw response:", jsonText);
    
    let parsed;
    try {
        parsed = JSON.parse(jsonText);
    } catch (parseError) {
        console.error("Failed to parse JSON response:", parseError);
        console.error("Raw response:", jsonText);
        throw new Error(`Invalid JSON response from API. Response: ${jsonText.substring(0, 200)}...`);
    }
    
    // Basic validation
    if (!parsed.nodes || !parsed.edges || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
        console.error("Invalid structure:", parsed);
        throw new Error(`Invalid JSON structure received from API. Expected nodes and edges arrays, got: ${JSON.stringify(Object.keys(parsed))}`);
    }
    
    // Log parsed result for debugging
    console.log("Parsed graph:", { nodeCount: parsed.nodes.length, edgeCount: parsed.edges.length });

    // Deduplicate nodes and edges, preserving positions
    const nodeIds = new Set<string>();
    const uniqueNodes = [];
    const positions: Array<{x: number, y: number}> = [];
    
    // First pass: collect all valid positions
    for (const node of parsed.nodes) {
        if (node.id && typeof node.x === 'number' && typeof node.y === 'number') {
            positions.push({ x: node.x, y: node.y });
        }
    }
    
    // Calculate bounding box and center for normalization
    if (positions.length > 0) {
        const xs = positions.map(p => p.x);
        const ys = positions.map(p => p.y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const width = maxX - minX || 1; // Avoid division by zero
        const height = maxY - minY || 1;
        const centerX = (minX + maxX) / 2;
        const centerY = (minY + maxY) / 2;
        
        // Normalize to centered coordinates with reasonable scale (roughly -400 to +400 range)
        const scale = Math.max(width, height) || 1;
        const normalizedScale = 400 / (scale / 2); // Scale to fit roughly in -400 to +400
        
        for (const node of parsed.nodes) {
            if (node.id && !nodeIds.has(node.id)) {
                nodeIds.add(node.id);
                const nodeData: any = { id: String(node.id) };
                
                // Normalize and center coordinates
                if (typeof node.x === 'number' && typeof node.y === 'number') {
                    // Center around origin and scale appropriately
                    const normalizedX = (node.x - centerX) * normalizedScale;
                    const normalizedY = (node.y - centerY) * normalizedScale;
                    
                    nodeData.x = normalizedX;
                    nodeData.y = normalizedY;
                    // Store original positions for positioning forces (not fixed, allows some movement)
                    nodeData.originalX = normalizedX;
                    nodeData.originalY = normalizedY;
                }
                
                uniqueNodes.push(nodeData);
            }
        }
    } else {
        // Fallback: no positions provided, just use IDs
        for (const node of parsed.nodes) {
            if (node.id && !nodeIds.has(node.id)) {
                nodeIds.add(node.id);
                uniqueNodes.push({ id: String(node.id) });
            }
        }
    }

    const edgeKeys = new Set<string>();
    const uniqueEdges = [];
    for (const edge of parsed.edges) {
        if(edge.source && edge.target && nodeIds.has(edge.source) && nodeIds.has(edge.target)) {
            const key1 = `${edge.source}-${edge.target}`;
            const key2 = `${edge.target}-${edge.source}`;
            if (!edgeKeys.has(key1) && !edgeKeys.has(key2)) {
                edgeKeys.add(key1);
                uniqueEdges.push({source: String(edge.source), target: String(edge.target)});
            }
        }
    }

    return { nodes: uniqueNodes, edges: uniqueEdges };
  } catch (error: any) {
    console.error("Gemini API call failed:", error);
    
    // Preserve original error message if available
    if (error?.message) {
      // Check for specific API errors
      if (error.message.includes('API_KEY') || error.message.includes('API key') || error.message.includes('401')) {
        throw new Error("Authentication failed: Invalid or missing Gemini API key.");
      }
      if (error.message.includes('quota') || error.message.includes('429')) {
        throw new Error("API quota exceeded. Please check your API usage limits.");
      }
      if (error.message.includes('network') || error.message.includes('fetch') || error.message.includes('ENOTFOUND')) {
        throw new Error("Network error: Could not connect to Gemini API. Please check your internet connection.");
      }
      // Preserve the original error message
      throw new Error(error.message);
    }
    
    // Generic fallback
    throw new Error("Failed to parse graph from image. The model may have returned an unexpected format. Original error: " + String(error));
  }
}
