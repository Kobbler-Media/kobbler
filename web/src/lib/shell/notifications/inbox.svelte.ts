import { errorText } from '@koblibs/ui';
import * as api from '#lib/api/index.js';
import type { UserNotification } from '#lib/api/types.js';
import { status } from '#lib/state/status.svelte.js';
import { merge, nextOffset } from './inbox.js';

const PAGE = 30;

/** The notifications panel's list. Errors show in the panel, since a toast would sit under the sheet. */
export class Inbox {
	items = $state.raw<UserNotification[]>([]);
	unreadOnly = $state(false);
	loading = $state(true);
	done = $state(false);
	error = $state('');
	#turn = 0;

	async load(unreadOnly = this.unreadOnly) {
		this.unreadOnly = unreadOnly;
		this.items = [];
		this.done = false;
		this.loading = false;
		this.#turn++;
		await this.more();
	}

	async more() {
		if (this.loading || this.done) return;
		const turn = this.#turn;
		this.loading = true;
		await this.#try('Could not load notifications', async () => {
			const r = await this.#page(nextOffset(this.items, this.unreadOnly));
			if (turn !== this.#turn) return;
			this.items = merge(this.items, r.notifications);
			this.done = r.notifications.length < PAGE;
		});
		if (turn === this.#turn) {
			this.loading = false;
			// A failed page would otherwise be asked for again as long as the end is in view.
			if (this.error) this.done = true;
		}
	}

	/** Something arrived, or the connection came back. */
	async refresh() {
		const turn = this.#turn;
		const r = await this.#page(0).catch(() => null);
		if (r && turn === this.#turn) this.items = merge(this.items, r.notifications);
	}

	read(n: UserNotification) {
		if (n.read) return;
		return this.#try('Could not mark it read', async () => {
			await api.markNotificationRead(n.id);
			this.items = this.items.map((x) => (x.id === n.id ? { ...x, read: true } : x));
			void status.refreshUnread();
		});
	}

	readAll() {
		return this.#try('Could not mark everything read', async () => {
			await api.markAllNotificationsRead();
			this.items = this.items.map((x) => ({ ...x, read: true }));
			void status.refreshUnread();
		});
	}

	remove(n: UserNotification) {
		return this.#try('Could not remove it', async () => {
			await api.deleteNotification(n.id);
			this.items = this.items.filter((x) => x.id !== n.id);
			if (!n.read) void status.refreshUnread();
		});
	}

	clearRead() {
		return this.#try('Could not clear them', async () => {
			await api.deleteReadNotifications();
			await this.load();
		});
	}

	#page(offset: number) {
		return api.getNotificationInbox({ limit: PAGE, offset, unread_only: this.unreadOnly });
	}

	async #try(failed: string, run: () => Promise<void>) {
		this.error = '';
		try {
			await run();
		} catch (e) {
			this.error = errorText(e, failed);
		}
	}
}
