import { redirect, error } from '@sveltejs/kit';
import { auth } from '#lib/state/auth.svelte.js';
import type { SessionStatus, Me } from '#lib/state/session.js';
import { link } from '#lib/shell/link.js';

export type Need = 'manage' | 'admin' | 'member' | 'anyone';
export type Verdict = 'ok' | 'home' | 'login' | 'unreachable';

/** Who may open a page. 'member' is any signed-in grown-up profile, 'anyone' includes kids. */
export function verdict(status: SessionStatus, me: Me | null, need: Need): Verdict {
	if (status === 'unreachable') return 'unreachable';
	if (status !== 'authed' || !me) return 'login';
	if (need === 'anyone') return 'ok';
	if (me.is_kids) return 'home';
	if (need === 'admin') return me.role === 'admin' ? 'ok' : 'home';
	if (need === 'manage') return me.role === 'admin' || me.role === 'contributor' ? 'ok' : 'home';
	return 'ok';
}

/** First thing a gated page load awaits, so nothing is fetched for a profile
 *  that may not see it. Loads can run before the root layout's /me probe has
 *  settled, so this resolves the session itself when it is still loading. */
export async function gate(need: Need): Promise<void> {
	if (auth.status === 'loading') await auth.refresh();
	switch (verdict(auth.status, auth.me, need)) {
		case 'ok':
			return;
		case 'home':
			redirect(307, link('/'));
			break;
		case 'login':
			redirect(307, link('/login'));
			break;
		case 'unreachable':
			error(503, "Can't reach the kobbler server.");
	}
}
