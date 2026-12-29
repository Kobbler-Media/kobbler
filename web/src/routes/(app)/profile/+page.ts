import { redirect } from '@sveltejs/kit';
import {
	getAdminDevices,
	getMyNotificationPrefs,
	getSessions,
	getSyncProviders
} from '#lib/api/index.js';
import { getChatMemory } from '#lib/api/chat.js';
import { listVoicePresets } from '#lib/api/voices.js';
import { gate } from '#lib/manage/gate.js';
import { profilePage } from '#lib/profile/pages.js';
import {
	factsLine,
	alertsLine,
	readersLine,
	sessionsLine,
	trackersLine
} from '#lib/profile/summary.js';
import { counted } from '#lib/settings/count.js';
import { profileInUse } from '#lib/settings/inUse.js';
import { ownDevices } from '#lib/settings/devices/devices.js';
import { link } from '#lib/shell/link.js';
import { auth } from '#lib/state/auth.svelte.js';

export async function load({ url }) {
	await gate('member');
	const page = profilePage(url.searchParams.get('find') ?? '');
	if (page !== '/profile') redirect(307, link(page));
	const inUse = (id: string, line: () => Promise<string>) => (profileInUse(id) ? line() : '');
	// Not awaited: the rows show at once and their state fills in.
	return {
		lines: {
			signedin: getSessions().then(sessionsLine),
			alerts: getMyNotificationPrefs().then(alertsLine),
			readers: inUse('readers', () =>
				getAdminDevices().then((d) => readersLine(ownDevices(d, auth.me?.user_id)))
			),
			trackers: inUse('trackers', () => getSyncProviders().then(trackersLine)),
			voices: inUse('voices', () => listVoicePresets().then((v) => counted(v.length, 'preset'))),
			memory: getChatMemory().then((m) => factsLine(m.facts.length))
		}
	};
}
