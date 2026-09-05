/** Choose the more legible label color for an opaque, six-digit hex node fill. */
export function getNodeLabelColor(fill: string): '#000000' | '#ffffff' {
    const [red, green, blue] = [1, 3, 5].map(offset => {
        const channel = parseInt(fill.slice(offset, offset + 2), 16) / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    const blackContrast = (luminance + 0.05) / 0.05;
    const whiteContrast = 1.05 / (luminance + 0.05);
    return blackContrast >= whiteContrast ? '#000000' : '#ffffff';
}
