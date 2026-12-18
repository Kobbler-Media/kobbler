export type KeyAction =
	| 'toggle'
	| 'back'
	| 'forward'
	| 'volumeUp'
	| 'volumeDown'
	| 'fullscreen'
	| 'mute'
	| 'subtitles'
	| 'close';

export interface KeyInput {
	key: string;
	ctrlKey: boolean;
	metaKey: boolean;
	altKey: boolean;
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

/** The player's shortcut for a key, or null to leave the key to the browser. */
export function keyAction(e: KeyInput): KeyAction | null {
	// Ctrl/Cmd/Alt combos are the browser's and the OS's (Ctrl+F, Ctrl+R, Cmd+L).
	if (e.ctrlKey || e.metaKey || e.altKey) return null;
	const { tag, editable, type } = tagOf(e.target);
	if (editable || (TYPING.has(tag) && type !== 'range')) return null;
	const onControl = ACTIVATES.has(tag);
	const onSlider = tag === 'INPUT' && type === 'range';
	switch (e.key) {
		case ' ':
		case 'k':
		case 'K':
			return onControl || onSlider ? null : 'toggle';
		case 'ArrowLeft':
		case 'j':
			return onSlider ? null : 'back';
		case 'ArrowRight':
		case 'l':
			return onSlider ? null : 'forward';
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
			return null;
	}
}
