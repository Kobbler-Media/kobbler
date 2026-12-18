import { redirect } from '@sveltejs/kit';
import { link } from '#lib/shell/link.js';
import type { Me } from '#lib/state/session.js';

// Settings is admin-only. Checked here, not in the component, so no child load
// fires an admin request (and a 403 error page) for members first.
export async function load({ fetch }) {
	const res = await fetch('/api/v1/admin/me', { credentials: 'include' });
	if (res.ok) {
		const me = (await res.json()) as Me;
		if (me.role !== 'admin' || me.is_kids) redirect(307, link('/'));
	}
	return {};
}
