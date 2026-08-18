export interface ExportOptions {
    transparent: boolean;
    scale?: number;
    filename?: string;
}

function inlineStyles(clone: SVGElement, original: SVGElement) {
    const origChildren = original.children;
    const cloneChildren = clone.children;

    for (let i = 0; i < origChildren.length; i++) {
        const origChild = origChildren[i] as SVGElement;
        const cloneChild = cloneChildren[i] as SVGElement;
        if (!origChild || !cloneChild) continue;

        const computed = window.getComputedStyle(origChild);

        if (cloneChild instanceof SVGElement) {
            const tagName = origChild.tagName.toLowerCase();

            if (tagName === 'circle') {
                cloneChild.setAttribute('fill', computed.fill || origChild.getAttribute('fill') || '');
                cloneChild.setAttribute('stroke', computed.stroke || origChild.getAttribute('stroke') || '');
                cloneChild.setAttribute('stroke-width', computed.strokeWidth || origChild.getAttribute('stroke-width') || '');
                cloneChild.setAttribute('r', origChild.getAttribute('r') || '');
            } else if (tagName === 'line') {
                cloneChild.setAttribute('stroke', computed.stroke || origChild.getAttribute('stroke') || '');
                cloneChild.setAttribute('stroke-width', computed.strokeWidth || origChild.getAttribute('stroke-width') || '');
            } else if (tagName === 'text') {
                cloneChild.setAttribute('fill', computed.fill || origChild.getAttribute('fill') || '');
                cloneChild.style.fontSize = computed.fontSize;
                cloneChild.style.fontWeight = computed.fontWeight;
                cloneChild.style.fontFamily = computed.fontFamily;
                cloneChild.setAttribute('text-anchor', origChild.getAttribute('text-anchor') || 'middle');
                cloneChild.setAttribute('dy', origChild.getAttribute('dy') || '.35em');
                cloneChild.style.pointerEvents = 'none';
            } else if (tagName === 'g') {
                const transform = origChild.getAttribute('transform');
                if (transform) cloneChild.setAttribute('transform', transform);
            }

            if (origChild.children.length > 0) {
                inlineStyles(cloneChild, origChild);
            }
        }
    }
}

export async function svgToPng(svgEl: SVGSVGElement, options: ExportOptions): Promise<Blob> {
    const { transparent, scale = 2 } = options;

    const clone = svgEl.cloneNode(true) as SVGSVGElement;

    const width = svgEl.clientWidth || svgEl.getBoundingClientRect().width;
    const height = svgEl.clientHeight || svgEl.getBoundingClientRect().height;

    clone.setAttribute('width', String(width));
    clone.setAttribute('height', String(height));

    const viewBox = svgEl.getAttribute('viewBox');
    if (viewBox) clone.setAttribute('viewBox', viewBox);

    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

    inlineStyles(clone, svgEl);

    if (!transparent) {
        const isDark = document.documentElement.classList.contains('dark');
        const bgColor = isDark ? '#0f172a' : '#f8fafc';
        const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        const vb = viewBox?.split(/[\s,]+/).map(Number);
        if (vb && vb.length === 4) {
            bgRect.setAttribute('x', String(vb[0]));
            bgRect.setAttribute('y', String(vb[1]));
            bgRect.setAttribute('width', String(vb[2]));
            bgRect.setAttribute('height', String(vb[3]));
        } else {
            bgRect.setAttribute('width', '100%');
            bgRect.setAttribute('height', '100%');
        }
        bgRect.setAttribute('fill', bgColor);
        const container = clone.querySelector('g');
        if (container) {
            clone.insertBefore(bgRect, container);
        } else {
            clone.insertBefore(bgRect, clone.firstChild);
        }
    }

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(clone);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    return new Promise<Blob>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = width * scale;
            canvas.height = height * scale;
            const ctx = canvas.getContext('2d')!;

            if (!transparent) {
                const isDark = document.documentElement.classList.contains('dark');
                ctx.fillStyle = isDark ? '#0f172a' : '#f8fafc';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }

            ctx.scale(scale, scale);
            ctx.drawImage(img, 0, 0, width, height);
            URL.revokeObjectURL(url);

            canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error('Failed to create PNG blob'));
            }, 'image/png');
        };
        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('Failed to load SVG image'));
        };
        img.src = url;
    });
}

export function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

export async function exportCurrentGraph(svgEl: SVGSVGElement, options: ExportOptions) {
    const blob = await svgToPng(svgEl, options);
    downloadBlob(blob, options.filename || 'graph.png');
}

/**
 * Export all forcing steps as a ZIP of PNGs.
 * `applyStep(stepIndex)` should synchronously update the SVG node colors for that step.
 * `restoreState()` should restore the SVG to whatever state it was in before export.
 */
export async function exportAllSteps(
    svgEl: SVGSVGElement,
    totalSteps: number,
    applyStep: (stepIndex: number) => void,
    restoreState: () => void,
    options: ExportOptions,
    onProgress?: (current: number, total: number) => void,
): Promise<void> {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const folder = zip.folder('forcing-steps')!;
    const padLength = String(totalSteps - 1).length;

    try {
        for (let i = 0; i < totalSteps; i++) {
            applyStep(i);
            await new Promise(r => requestAnimationFrame(r));

            const blob = await svgToPng(svgEl, { ...options, filename: undefined });
            const stepNum = String(i).padStart(padLength, '0');
            folder.file(`step-${stepNum}.png`, blob);

            onProgress?.(i + 1, totalSteps);
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(zipBlob, options.filename || 'forcing-steps.zip');
    } finally {
        restoreState();
    }
}
