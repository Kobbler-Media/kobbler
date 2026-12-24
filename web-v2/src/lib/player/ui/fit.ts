export interface Fit {
	words: boolean;
	/** The width the row needs with its words, known once it has been drawn with them. */
	need: number;
}

export const UNMEASURED: Fit = { words: true, need: 0 };

/** Words when the row fits, icons for the whole row when it does not. A row of icons cannot be
 *  measured for words, so the last width it needed decides when they come back. */
export function refit(fit: Fit, room: number, content: number): Fit {
	const need = fit.words ? content : fit.need;
	const words = need <= room;
	return words === fit.words && need === fit.need ? fit : { words, need };
}
