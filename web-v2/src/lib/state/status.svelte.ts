import {
	getLibraryStats,
	getRunningJobsCount,
	getUnreadNotificationCount,
	type LibraryStats
} from '#lib/api/index.js';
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

	async refresh() {
		const [stats, jobs, unread] = await Promise.allSettled([
			getLibraryStats(),
			auth.canManage ? getRunningJobsCount() : Promise.resolve({ count: 0 }),
			getUnreadNotificationCount()
		]);
		if (stats.status === 'fulfilled') this.stats = stats.value;
		if (jobs.status === 'fulfilled') this.runningJobs = jobs.value.count;
		if (unread.status === 'fulfilled') this.unread = unread.value;
	}

	listen() {
		const refresh = () => void this.refresh();
		for (const t of [
			'library_updated',
			'movie_updated',
			'tv_show_updated',
			'ingest_queue',
			'jobs_resync'
		] as const) {
			onDebounced(t, refresh, 800, 5000);
		}
		onDebounced('job', refresh, 800, 5000);
		on('notification_created', () => this.unread++);
		setOnReconnect(refresh);
	}
}

export const status = new Status();
