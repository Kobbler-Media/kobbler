import { getIptvChannels } from '#lib/api/iptv.js';
import { getLivetvChannels } from '#lib/api/livetv.js';
import { must } from '#lib/api/load.js';
import { auth } from '#lib/state/auth.svelte.js';

/** Tuner Live TV is contributor-only on the server, so other profiles never ask for it. */
export function canUseTuners(role: string | undefined): boolean {
	return role === 'admin' || role === 'contributor';
}

export async function forTunerProfiles<T>(
	run: () => Promise<T>,
	empty: T,
	role: () => Promise<string | undefined> = () => auth.role()
): Promise<T> {
	return canUseTuners(await role()) ? run() : empty;
}

export interface Available {
	tuner: boolean;
	iptv: boolean;
}

let known: Available | null = null;

/** Which kinds of channel this profile has. Once both exist that rarely changes, so it is asked
 *  for once; while one is missing every visit asks again, so a new provider shows up. */
export async function availableSources(): Promise<Available> {
	const has = known ?? (await findSources());
	await auth.role();
	const on = (id: string) =>
		auth.shown.has(id) || !(auth.shown.has('livetv') || auth.shown.has('iptv'));
	return { tuner: has.tuner && on('livetv'), iptv: has.iptv && on('iptv') };
}

async function findSources(): Promise<Available> {
	const [tuner, iptv] = await Promise.all([
		must(
			forTunerProfiles(
				() => getLivetvChannels({ enabled: true, limit: 1 }).then((r) => r.total > 0),
				false
			)
		),
		must(getIptvChannels({ enabled: true, limit: 1 }).then((r) => r.total > 0))
	]);
	const found = { tuner, iptv };
	if (tuner && iptv) known = found;
	return found;
}
