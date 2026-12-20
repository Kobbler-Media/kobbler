import { onDestroy } from 'svelte';
import { invalidateAll } from '$app/navigation';
import type { JobEvent } from '#lib/api/types.js';
import { off, on, onDebounced } from '#lib/state/events.svelte.js';
import { refreshesLivetv } from './refresh.js';

/** Reloads the page's tuners and sources when a scan, sync or tuner lease changes them. Call while a component is set up. */
export function followLivetv() {
	const reload = () => void invalidateAll();
	const onJob = on('job', (e: JobEvent) => {
		if (refreshesLivetv(e)) reload();
	});
	const onLease = onDebounced('livetv_lease_changed', reload, 1000, 5000);
	onDestroy(() => {
		off('job', onJob);
		off('livetv_lease_changed', onLease);
	});
}
