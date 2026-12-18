const JOB_TYPES = new Set(['livetv_scan', 'livetv_guide_sync', 'iptv_sync']);
const RUNNING = new Set(['pending', 'queued', 'running', 'retrying', 'scheduled']);

/** A job event that changes what the Live TV settings page shows. */
export function refreshesLivetv(
	e: { job_type?: string; status?: string } | null | undefined
): boolean {
	return !!e && JOB_TYPES.has(e.job_type ?? '') && !RUNNING.has(e.status ?? '');
}
