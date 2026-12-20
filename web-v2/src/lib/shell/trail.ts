import type { AfterNavigate } from '$app/navigation';

/** The in-app pages behind this one, so a back button can step back (keeping the scroll
 *  position) when the page it points at is the one you came from. */
export interface Trail {
	paths: string[];
	at: number;
}

export interface Step {
	type: string;
	path: string;
	delta?: number;
}

export const EMPTY: Trail = { paths: [], at: -1 };

export function step(t: Trail, s: Step): Trail {
	if (s.type === 'popstate') {
		const delta = s.delta ?? -1;
		// The player replaces its entry as it moves through episodes, so match the page before counting.
		const found =
			delta < 0
				? t.at > 0
					? t.paths.lastIndexOf(s.path, t.at - 1)
					: -1
				: t.paths.indexOf(s.path, t.at + 1);
		const at = found >= 0 ? found : t.at + delta;
		if (at < 0 || at >= t.paths.length) return { paths: [s.path], at: 0 };
		return { paths: t.paths.with(at, s.path), at };
	}
	if (t.paths[t.at] === s.path) return t;
	if (s.type === 'enter') return { paths: [s.path], at: 0 };
	return { paths: [...t.paths.slice(0, t.at + 1), s.path], at: t.at + 1 };
}

export function previous(t: Trail): string | undefined {
	return t.paths[t.at - 1];
}

let trail = EMPTY;

export function trackTrail(nav: AfterNavigate) {
	if (!nav.to) return;
	trail = step(trail, {
		type: nav.type,
		path: nav.to.url.pathname,
		delta: nav.type === 'popstate' ? nav.delta : undefined
	});
}

/** For a back link's click: steps back in history when that lands on the link's own page, or,
 *  for an arrow that names no page, wherever you came from. */
export function backClick(e: MouseEvent & { currentTarget: HTMLAnchorElement }, anywhere = false) {
	if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
	const from = previous(trail);
	if (!from || (from !== e.currentTarget.pathname && !anywhere) || from.includes('/play/')) return;
	e.preventDefault();
	history.back();
}
