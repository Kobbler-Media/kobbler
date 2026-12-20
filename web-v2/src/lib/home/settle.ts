import type { Tile } from '#lib/media/tile.js';

/** Long enough that a fling has come to rest, as in kobapp (Spotlight.kt). */
export const SETTLE_MS = 300;

export interface Span {
	start: number;
	end: number;
}

/** Which spans are wholly between `from` and `to`, or the ones partly there when none fits. */
export function inView(spans: Span[], from: number, to: number): number[] {
	const which = (test: (s: Span) => boolean) => spans.flatMap((s, i) => (test(s) ? [i] : []));
	const whole = which((s) => s.start >= from - 1 && s.end <= to + 1);
	return whole.length ? whole : which((s) => s.end > from && s.start < to);
}

/** The card a scroll settles on: a real backdrop over a poster, and anything over what is
 *  already showing, so a scroll changes the picture whenever it can. */
export function pickTile(tiles: Tile[], current?: string): Tile | undefined {
	const backed = tiles.filter((t) => t.backdrop);
	const best = backed.length ? backed : tiles.filter((t) => t.poster);
	return best.find((t) => t.key !== current) ?? best[0];
}

export interface Follow {
	/** The tiles of the row marked `data-row`, in the order its cards are drawn. */
	tiles: (row: string) => Tile[];
	current: () => string | undefined;
	point: (t: Tile) => void;
	/** The page is at its top, where it shows what it opened on. */
	home: () => void;
}

/** A finger has nothing to point with, so where a scroll stops says what is being looked at: along
 *  a row its first whole card, down the page a card in the lowest whole row. */
export function followScroll(f: Follow) {
	return (page: HTMLElement) => {
		let timer: ReturnType<typeof setTimeout>;
		const span = (e: Element): Span => {
			const r = e.getBoundingClientRect();
			return { start: r.left, end: r.right };
		};
		const seen = (row: HTMLElement) => {
			const cards = [...(row.querySelector('.scroller')?.children ?? [])];
			const tiles = f.tiles(row.dataset.row!);
			return inView(cards.slice(0, tiles.length).map(span), 0, innerWidth).map((i) => tiles[i]);
		};
		const lowestRow = () => {
			const rows = [...page.querySelectorAll<HTMLElement>('[data-row]')];
			const spans = rows.map((r) => {
				const b = r.getBoundingClientRect();
				return { start: b.top, end: b.bottom };
			});
			const tabs = parseFloat(getComputedStyle(page).getPropertyValue('--tabs-h')) || 0;
			const at = inView(spans, 0, innerHeight - tabs).at(-1);
			return at === undefined ? undefined : rows[at];
		};
		const atTop = () => scrollY < 8;
		const rest = (swiped: HTMLElement | null) => {
			if (!swiped && atTop()) return f.home();
			const row = swiped ?? lowestRow();
			const tile = row && pickTile(seen(row), f.current());
			if (tile) f.point(tile);
		};
		const onscroll = (e: Event) => {
			const swiped =
				e.target instanceof Element && page.contains(e.target)
					? e.target.closest<HTMLElement>('[data-row]')
					: null;
			if (!swiped && e.target !== document) return;
			clearTimeout(timer);
			timer = setTimeout(() => rest(swiped), SETTLE_MS);
		};
		// Coming back, the spotlight still holds what was last swiped to.
		timer = setTimeout(() => atTop() && f.home(), SETTLE_MS);
		// Scrolling a row doesn't bubble, but it can be captured.
		addEventListener('scroll', onscroll, { capture: true, passive: true });
		return () => {
			clearTimeout(timer);
			removeEventListener('scroll', onscroll, { capture: true });
		};
	};
}
