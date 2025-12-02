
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

  const prompt = `You are an expert in graph theory. Analyze the provided image of a graph. Identify all vertices and the edges connecting them. Represent the graph as a JSON object.
- The "nodes" key should be an array of objects, each with a unique "id" string. Use the labels from the image if available, otherwise generate simple labels like "v1", "v2".
- The "edges" key should be an array of objects, each with "source" and "target" properties, corresponding to the node IDs.
- Only include nodes and edges clearly visible in the image. Do not invent any.
- Ensure the output is only a valid JSON object.`;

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
                                id: { type: Type.STRING }
                            },
                            required: ["id"]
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

    const jsonText = response.text.trim();
    const parsed = JSON.parse(jsonText);
    
    // Basic validation
    if (!parsed.nodes || !parsed.edges || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
        throw new Error("Invalid JSON structure received from API.");
    }

    // Deduplicate nodes and edges
    const nodeIds = new Set<string>();
    const uniqueNodes = [];
    for (const node of parsed.nodes) {
        if (node.id && !nodeIds.has(node.id)) {
            nodeIds.add(node.id);
            uniqueNodes.push({id: String(node.id)});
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
  } catch (error) {
    console.error("Gemini API call failed:", error);
    throw new Error("Failed to parse graph from image. The model may have returned an unexpected format.");
  }
}
