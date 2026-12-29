export interface Turn {
	/** Which way the phone is held now. */
	landscape: boolean;
	phone: boolean;
	playing: boolean;
	pip: boolean;
	fullscreen: boolean;
	/** Turning the phone is what went full screen, not a button. */
	byTurn: boolean;
}

/** What turning the phone does to full screen: only what turning started is undone by turning back. */
export function onTurn(t: Turn): 'enter' | 'leave' | null {
	if (t.landscape) return t.phone && t.playing && !t.pip && !t.fullscreen ? 'enter' : null;
	return t.fullscreen && t.byTurn ? 'leave' : null;
}
