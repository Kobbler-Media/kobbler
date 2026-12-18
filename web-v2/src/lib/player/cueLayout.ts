import type { CuePlacement } from './pictureCrop.js';

const LIFTED_LINE = 80;
const PANEL_POSITION = 34;
const PANEL_SIZE = 60;

/**
 * Where VTT cues sit: inside a trimmed picture when bars are cropped, lifted
 * clear of the controls while they show, and left of centre while the side
 * panel covers the right. Null leaves the browser's default layout.
 */
export function cueLayout(
	crop: CuePlacement | null,
	controls: boolean,
	panel: boolean
): CuePlacement | null {
	if (!controls && !panel) return crop;
	const base = crop ?? { line: 94, position: 50, size: 100 };
	return {
		line: controls ? Math.min(base.line, LIFTED_LINE) : base.line,
		position: panel ? PANEL_POSITION : base.position,
		size: panel ? Math.min(base.size, PANEL_SIZE) : base.size
	};
}
