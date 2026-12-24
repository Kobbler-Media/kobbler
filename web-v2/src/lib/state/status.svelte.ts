import {
	getLibraryStats,
	getRunningJobsCount,
	getUnreadNotificationCount,
	type LibraryStats
} from '#lib/api/index.js';
import type { MenuEntry } from '#lib/shell/menu.js';
import { auth } from './auth.svelte.js';
import { on, onDebounced, setOnReconnect } from './events.svelte.js';

/** Counts behind the account menu, the avatar attention dot and the bell. */
class Status {
	stats = $state<LibraryStats | null>(null);
	runningJobs = $state(0);
	unread = $state(0);

	get needsAttention() {
		return auth.canManage && (this.stats?.ingest_pending ?? 0) > 0;
	}

	refresh() {
		return Promise.all([this.#refreshStats(), this.refreshJobs(), this.refreshUnread()]);
	}

	// A count that fails to load keeps its last value; the next event asks again.
	async #refreshStats() {
		this.stats = await getLibraryStats().catch(() => this.stats);
	}

	async refreshJobs() {
		if (!auth.canManage) return;
		this.runningJobs = await getRunningJobsCount().then(
			(r) => r.count,
			() => this.runningJobs
		);
	}

	async refreshUnread() {
		this.unread = await getUnreadNotificationCount().catch(() => this.unread);
	}

	listen() {
		const stats = () => void this.#refreshStats();
		for (const t of [
			'library_updated',
			'movie_updated',
			'tv_show_updated',
			'ingest_queue',
			'kobload_download_created',
			'jobs_resync'
		] as const) {
			onDebounced(t, stats, 800, 5000);
		}
		const jobs = () => void this.refreshJobs();
		onDebounced('job', jobs, 400, 3000);
		on('jobs_resync', jobs);
		on('notification_created', () => this.unread++);
		on('menu_changed', (e: { menu: MenuEntry[] }) => auth.setMenu(e.menu));
		setOnReconnect(() => {
			void auth.refresh();
			void this.refresh();
		});
	}
}

export const status = new Status();
