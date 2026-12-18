import { link, route } from '#lib/shell/link.js';
import { v1PageRoute } from '#lib/shell/palette/pages.js';

/** The page here for a web v1 path, or null when v1 had no such page or it lives at the same path. */
export function legacyTarget(path: string, search: string): string | null {
	const seg = path.split('/').filter(Boolean);
	const to = (() => {
		if (seg[0] === 'library' && seg[1] === 'books' && seg[2]) {
			const id = seg[2];
			if (seg.length === 3) return route('/books/[id]', { id });
			if (seg[3] === 'read') return route('/books/[id]/read', { id });
			if (seg[3] === 'listen') return route('/audiobooks/[id]', { id });
			if (seg[3] === 'cast') return route('/audiobooks/[id]/cast', { id });
			return null;
		}
		if (seg[0] === 'ingest-queue' && seg.length === 2) return link('/manage/sort/sent-in');
		if (seg[0] === 'iptv' && seg.length === 2 && !v1PageRoute(path))
			return route('/livetv/iptv/[id]', { id: seg[1] });
		const page = v1PageRoute(path);
		return page && page !== path ? link(page) : null;
	})();
	return to && to + search;
}
