import { refreshSession } from '#lib/api/auth.js';
import { browserLabel } from '#lib/api/playback-identity.js';
import {
	DEFAULT_MENU,
	offeredIds,
	shownIds,
	usualOrder,
	type MenuEntry,
	type MenuState
} from '#lib/shell/menu.js';
import { loadMenu, saveMenu } from './menuCache.js';
import { classifyMe, type Me, type SessionStatus } from './session.js';

class Auth {
	status = $state<SessionStatus>('loading');
	me = $state<Me | null>(null);
	#cached = $state.raw<MenuEntry[]>(loadMenu() ?? DEFAULT_MENU);
	/** This person's menu; the last one seen until the server has answered. */
	readonly menu = $derived(this.me?.menu ?? this.#cached);
	/** Whether the order is this person's own. */
	menuOrdered = $state(false);
	/** The menu entries this person sees. */
	readonly shown = $derived(shownIds(this.menu));
	/** Those the server has, whether or not this person hides them. */
	readonly offered = $derived(offeredIds(this.menu));
	#renewed = false;
	#pending: Promise<SessionStatus> | null = null;

	get isAdmin() {
		return this.me?.role === 'admin' && !this.me.is_kids;
	}
	get canManage() {
		return (this.me?.role === 'admin' || this.me?.role === 'contributor') && !this.me.is_kids;
	}
	get isKids() {
		return this.me?.is_kids ?? false;
	}
	get roleLabel() {
		return this.isKids
			? 'Kids profile'
			: this.isAdmin
				? 'Admin'
				: this.canManage
					? 'Manager'
					: 'Member';
	}
	get name() {
		const m = this.me;
		return m?.display_name || m?.email.split('@')[0] || '';
	}

	setMenu({ menu: sent, menu_ordered }: MenuState) {
		const menu = menu_ordered ? sent : usualOrder(sent);
		this.menuOrdered = menu_ordered;
		if (this.me) this.me = { ...this.me, menu };
		this.#cached = menu;
		saveMenu(menu);
	}

	/** Page loads run before the root layout's first refresh, so they ask here instead of reading `me`. */
	async role(): Promise<string | undefined> {
		if (this.status === 'loading') await this.refresh();
		return this.me?.role;
	}

	refresh(): Promise<SessionStatus> {
		this.#pending ??= this.#load().finally(() => (this.#pending = null));
		return this.#pending;
	}

	async #load(): Promise<SessionStatus> {
		let status: number | null;
		let body: Me | null = null;
		try {
			const res = await fetch('/api/v1/admin/me', { credentials: 'include' });
			status = res.status;
			if (res.ok) body = (await res.json()) as Me;
		} catch {
			status = null;
		}
		const next = classifyMe(status);
		if (next === 'authed') {
			this.me = body;
			if (body?.menu) this.setMenu(body);
			this.#renew();
		} else if (next === 'anon') this.me = null;
		this.status = next;
		return next;
	}

	async login(email: string, password: string): Promise<void> {
		const res = await fetch('/api/v1/admin/login', {
			method: 'POST',
			credentials: 'include',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ email, password })
		});
		if (res.status === 401 || res.status === 400) throw new Error('Wrong email or password.');
		if (!res.ok) throw new Error('The server could not sign you in. Try again in a moment.');
		await this.refresh();
	}

	async logout(): Promise<void> {
		await fetch('/api/v1/admin/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
		this.me = null;
		this.status = 'anon';
	}

	// Sessions have a fixed expiry that only this call slides, so a browser in use never gets signed out.
	#renew() {
		if (this.#renewed) return;
		this.#renewed = true;
		refreshSession(browserLabel(), 'web').catch(() => (this.#renewed = false));
	}

	markSignedOut() {
		this.me = null;
		this.status = 'anon';
	}
}

export const auth = new Auth();
