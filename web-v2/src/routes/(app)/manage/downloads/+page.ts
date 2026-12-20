import { ApiError } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { firstDownloads } from '#lib/manage/downloadsFeed.js';
import { gate } from '#lib/manage/gate.js';

export async function load() {
	await gate('manage');
	try {
		return { ...(await firstDownloads()), unavailable: null };
	} catch (e) {
		// 503 here means Kobload is not set up, which is a state to explain, not a crash.
		if (e instanceof ApiError && e.status === 503)
			return { items: [], cursor: null, unavailable: e.message };
		return must(Promise.reject(e));
	}
}
