import { formatBytes } from '@koblibs/ui';
import { getSessions } from '#lib/api/auth.js';
import { getChatIdentities } from '#lib/api/chat.js';
import { getStremioAccount } from '#lib/api/discover.js';
import { getIptvProviders } from '#lib/api/iptv.js';
import { getAdminDevices } from '#lib/api/kobo.js';
import { getLivetvTuners } from '#lib/api/livetv.js';
import { listMediaRoots } from '#lib/api/media-roots.js';
import { listNotificationAgents } from '#lib/api/notifications.js';
import { getIngestTokens } from '#lib/api/ops.js';
import { getPlexStatus } from '#lib/api/plex.js';
import { getSubtitleProviders, getVideoMetadataProviders } from '#lib/api/providers.js';
import { getMetadataProviders, type SystemConfig } from '#lib/api/settings.js';
import { getUsers } from '#lib/api/users.js';
import { route } from '#lib/shell/link.js';
import { deviceTitle, lastSyncLabel } from './devices/devices.js';
import { fileCounts } from './roots/roots.js';
import { counted, someOf } from './count.js';
import { anyOffered } from './inUse.js';

export interface PeekLink {
	label: string;
	detail: string;
	href: string;
}
export interface Peek {
	text: string;
	/** The things themselves, when opening one is the usual reason to come here. */
	links?: PeekLink[];
}

const text = (t: string): Peek => ({ text: t });

/** What a section holds right now, for its card. Only sections whose state isn't already a setting on the card. */
export const PEEKS: Record<string, () => Promise<Peek>> = {
	roots: async () => {
		const roots = await listMediaRoots();
		return {
			text: counted(roots.length, 'folder'),
			links: roots.map((r) => ({
				label: r.name || r.path,
				detail: fileCounts(r) || r.path,
				href: route('/settings/library/roots/[id]', { id: r.id })
			}))
		};
	},
	metadata: async () => {
		const lists = await Promise.all([
			anyOffered('movies', 'tv', 'sports') ? getVideoMetadataProviders() : [],
			anyOffered('books', 'audiobooks') ? getMetadataProviders() : []
		]);
		const on = lists.flat().filter((p) => p.enabled);
		return text(someOf(on.map((p) => p.display_name)) || 'No sources turned on');
	},
	subtitles: async () => {
		const on = (await getSubtitleProviders()).filter((p) => p.enabled);
		return text(someOf(on.map((p) => p.display_name)) || 'No sources turned on');
	},
	users: async () => text(counted((await getUsers()).length, 'person', 'people')),
	sessions: async () => text(`${(await getSessions(true)).length} signed in`),
	tokens: async () =>
		text(counted((await getIngestTokens()).filter((t) => !t.revoked).length, 'token')),
	stremio: async () => text((await getStremioAccount()).account?.email ?? 'No account linked'),
	devices: async () => {
		const devices = await getAdminDevices();
		return {
			text: counted(devices.length, 'device'),
			links: devices.map((d) => ({
				label: deviceTitle(d),
				detail: lastSyncLabel(d),
				href: route('/settings/devices/reader/[id]', { id: d.id })
			}))
		};
	},
	plex: async () => text((await getPlexStatus()).server?.base_url ?? 'Not connected'),
	tuners: async () => text(counted((await getLivetvTuners()).items.length, 'tuner')),
	iptvSources: async () => text(counted((await getIptvProviders()).length, 'source')),
	agents: async () => {
		const on = (await listNotificationAgents()).filter((a) => a.enabled);
		return text(someOf(on.map((a) => a.name)) || 'None set up');
	},
	identities: async () => text(counted((await getChatIdentities()).identities.length, 'account'))
};

const onOff = (v: boolean) => (v ? 'on' : 'off');

/** One line per group for the settings index. */
export const GROUP_STATE: Record<string, (c: SystemConfig) => string | Promise<string>> = {
	library: async () => (await PEEKS.roots()).text,
	people: async () => (await PEEKS.users()).text,
	playback: (c) => `Cache up to ${formatBytes(c.debrid_cache_max_bytes)}`,
	devices: async () => (await PEEKS.devices()).text,
	downloads: (c) => (c.kobload_base_url ? 'Kobload connected' : 'Kobload not set up'),
	livetv: async () => (await (anyOffered('livetv') ? PEEKS.tuners() : PEEKS.iptvSources())).text,
	search: (c) => `Assistant ${onOff(c.chat_enabled)}`,
	audio: (c) => `Read aloud ${onOff(c.tts_enabled)}`,
	notifications: async () => (await PEEKS.agents()).text,
	server: (c) => c.public_url?.replace(/^https?:\/\//, '') || 'No public address'
};
