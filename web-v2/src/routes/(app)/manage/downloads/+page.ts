import { ApiError, getDownloads } from '#lib/api/index.js';
import { must } from '#lib/api/load.js';
import { gate } from '#lib/manage/gate.js';

export async function load() {
	await gate('manage');
	try {
		const res = await getDownloads({ limit: 200 });
		return { items: res.items, cursor: res.next_cursor, unavailable: null };
	} catch (e) {
		// 503 here means Kobload is not set up, which is a state to explain, not a crash.
		if (e instanceof ApiError && e.status === 503)
			return { items: [], cursor: null, unavailable: e.message };
		return must(Promise.reject(e));
	}
}
