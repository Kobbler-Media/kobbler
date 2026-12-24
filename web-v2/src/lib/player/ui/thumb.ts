export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

const GAP = 8;
const TOP = 8;

/** Where a phone's menu grows up from the button that was pressed: centred on it, inside the side
 *  margins, and never over the row of buttons. */
export function overButton(
	frame: { width: number; height: number },
	button: Box,
	width: number,
	side: number
): { left: number; bottom: number; maxHeight: number } {
	const middle = (button.left + button.right) / 2;
	const most = frame.width - Math.max(GAP, side - 12) - width;
	return {
		left: Math.max(side, Math.min(most, middle - width / 2)),
		bottom: frame.height - button.top + GAP,
		maxHeight: Math.max(0, button.top - GAP - TOP)
	};
}

const INSIDE = 24;

/** How far a thumb travels from the middle of the button it pressed to 24px inside a target. */
export function reach(button: Box, target: Box): number {
	const near = (v: number, lo: number, hi: number) => {
		const inset = Math.min(INSIDE, (hi - lo) / 2);
		return Math.min(hi - inset, Math.max(lo + inset, v));
	};
	const x = (button.left + button.right) / 2;
	const y = (button.top + button.bottom) / 2;
	return Math.hypot(near(x, target.left, target.right) - x, near(y, target.top, target.bottom) - y);
}

/** The option in use goes last, next to the thumb. Order it when the menu opens and never again
 *  while it is open, so nothing moves under a finger. */
export function usedLast<T extends { id: string }>(options: T[], used: string | null): T[] {
	const on = options.find((o) => o.id === used);
	return on ? [...options.filter((o) => o !== on), on] : options;
}

export const isPhone = (width: number, height: number, touch: boolean): boolean =>
	width < 700 || height < 500 || (touch && width < 1000);
