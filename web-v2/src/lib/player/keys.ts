export type KeyAction =
	| 'toggle'
	| 'back'
	| 'forward'
	| 'volumeUp'
	| 'volumeDown'
	| 'fullscreen'
	| 'mute'
	| 'subtitles'
	| 'close'
	| 'backMinute'
	| 'forwardMinute'
	| 'start'
	| 'end'
	| 'skip'
	| 'next'
	| 'previous'
	| 'episodes'
	| 'channels'
	| 'record'
	| 'channelUp'
	| 'channelDown'
	| 'lastChannel';

export interface KeyInput {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	altKey: boolean;
	shiftKey?: boolean;
	target: EventTarget | null;
}

const TYPING = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
// Space and Enter already mean "press" on these, and arrows move a slider.
const ACTIVATES = new Set(['BUTTON', 'A', 'SUMMARY']);

function tagOf(t: EventTarget | null): { tag: string; editable: boolean; type: string } {
	const el = t as { tagName?: string; isContentEditable?: boolean; type?: string } | null;
	return {
		tag: el?.tagName?.toUpperCase() ?? '',
		editable: !!el?.isContentEditable,
		type: el?.type ?? ''
	};
}

// A list or a menu moves its own focus with these.
const MOVES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter']);

function liveAction(e: KeyInput): KeyAction | null {
	switch (e.key) {
		case 'PageUp':
		case 'ChannelUp':
			return 'channelUp';
		case 'PageDown':
		case 'ChannelDown':
			return 'channelDown';
		case 'Backspace':
			return 'lastChannel';
		case 'g':
		case 'G':
			return 'channels';
		case 'r':
		case 'R':
			return 'record';
		default:
			return null;
	}
}

function titleAction(e: KeyInput): KeyAction | null {
	switch (e.key) {
		case 'N':
			return e.shiftKey ? 'next' : null;
		case 'P':
			return e.shiftKey ? 'previous' : null;
		case 'MediaTrackNext':
			return 'next';
		case 'MediaTrackPrevious':
			return 'previous';
		case 's':
		case 'S':
			return 'skip';
		case 'e':
		case 'E':
			return 'episodes';
		case 'Home':
			return 'start';
		case 'End':
			return 'end';
		default:
			return null;
	}
}

interface KeyContext {
	live?: boolean;
	/** A list or a menu is open and has the focus. */
	open?: boolean;
}

/** The player's shortcut for a key, or null to leave the key to the browser. */
export function keyAction(e: KeyInput, { live, open }: KeyContext = {}): KeyAction | null {
	// Ctrl/Cmd/Alt combos are the browser's and the OS's (Ctrl+F, Ctrl+R, Cmd+L).
	if (e.ctrlKey || e.metaKey || e.altKey) return null;
	const { tag, editable, type } = tagOf(e.target);
	if (editable || (TYPING.has(tag) && type !== 'range')) return null;
	if (open && MOVES.has(e.key)) return null;
	const onControl = ACTIVATES.has(tag);
	const onSlider = tag === 'INPUT' && type === 'range';
	switch (e.key) {
		case ' ':
		case 'k':
		case 'K':
		case 'Enter':
			return onControl || onSlider ? null : 'toggle';
		case 'ArrowLeft':
		case 'j':
			return onSlider ? null : e.shiftKey ? 'backMinute' : 'back';
		case 'ArrowRight':
		case 'l':
			return onSlider ? null : e.shiftKey ? 'forwardMinute' : 'forward';
		case 'ArrowUp':
			return onSlider ? null : 'volumeUp';
		case 'ArrowDown':
			return onSlider ? null : 'volumeDown';
		case 'f':
		case 'F':
			return 'fullscreen';
		case 'm':
		case 'M':
			return 'mute';
		case 'c':
		case 'C':
			return 'subtitles';
		case 'Escape':
			return 'close';
		default:
			return onSlider ? null : live ? liveAction(e) : titleAction(e);
	}
}
