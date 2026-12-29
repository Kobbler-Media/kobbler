import { redirect } from '@sveltejs/kit';
import { link } from '#lib/shell/link.js';

/** Search is a layer over any page; this address keeps shared and old links to it working. */
export function load({ url }) {
	const p = url.searchParams;
	const q = p.get('q') ?? '';
	const add = p.get('add') === '1' ? 'find' : undefined;
	redirect(
		307,
		`${link('/')}?${new URLSearchParams({ search: q, in: add ?? p.get('in') ?? 'all' })}`
	);
}
