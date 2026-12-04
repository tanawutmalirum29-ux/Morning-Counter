/** Fit a capture aspect ratio inside the measured game column, without crop. */
export function fitCanvasToBox(boxWidth, boxHeight, aspect) {
  const width = Math.max(0, Number(boxWidth) || 0);
  const height = Math.max(0, Number(boxHeight) || 0);
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 9 / 16;
  if (!width || !height) return { width: 0, height: 0 };
  const fittedWidth = Math.min(width, height * ratio);
  // Keep subpixels: rounding up can create a one-pixel scroll range in an iframe.
  return { width: Math.floor(fittedWidth * 100) / 100, height: Math.floor(fittedWidth / ratio * 100) / 100 };
}
