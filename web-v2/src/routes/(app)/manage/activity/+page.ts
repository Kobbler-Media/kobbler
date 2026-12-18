import { getActivity, getChatLogs, getJobCounts, getJobs, getUsers } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';
import { JOBS_PAGE } from '#lib/manage/jobs.js';
import { auth } from '#lib/state/auth.svelte.js';

export async function load({ url }) {
	await gate('manage');
	const p = url.searchParams;
	const tab =
		p.get('tab') === 'log' ? 'log' : p.get('tab') === 'chat' && auth.isAdmin ? 'chat' : 'jobs';
	if (tab === 'log') return { tab, log: await must(getActivity(undefined, 50)) } as const;
	if (tab === 'chat') {
		const status = p.get('status');
		const filters = {
			limit: 40,
			transport: p.get('transport') || undefined,
			status: status === 'ok' || status === 'failed' ? status : undefined,
			user_id: p.get('user') || undefined,
			q: p.get('q') || undefined
		} as const;
		const [chat, users] = await must(Promise.all([getChatLogs(filters), getUsers()]));
		return { tab, chat, users, filters } as const;
	}
	const page = Math.max(0, Number(p.get('page') ?? 0) || 0);
	const status = p.get('status') || undefined;
	const routine = p.get('routine') === '1';
	const [jobs, counts] = await must(
		Promise.all([
			getJobs({ limit: JOBS_PAGE, offset: page * JOBS_PAGE, status, exclude_routine: !routine }),
			getJobCounts()
		])
	);
	return { tab, jobs, counts, page, status: status ?? '', routine } as const;
}
