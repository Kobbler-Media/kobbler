import type { Component } from 'svelte';
import { errorText } from '@koblibs/ui';
import { getTranscriptBacklog, getTtsStatus } from '#lib/api/audiobooks.js';
import { getSessions } from '#lib/api/auth.js';
import { getChatIdentities, listChatMemoryUsers } from '#lib/api/chat.js';
import {
	getDiscoverWatchProviders,
	getHomeRows,
	getStremioAccount,
	getStremioKeys
} from '#lib/api/discover.js';
import { getIptvProviders, getIptvSettings } from '#lib/api/iptv.js';
import { getAdminDevices } from '#lib/api/kobo.js';
import { getLivetvTuners } from '#lib/api/livetv.js';
import { must } from '#lib/api/load.js';
import { getVisionHealth, listMediaRoots } from '#lib/api/media-roots.js';
import { listNotificationAgents, listNotificationTypes } from '#lib/api/notifications.js';
import { getIngestTokens, getJobConcurrency, getSearchStatus } from '#lib/api/ops.js';
import { getPlexStatus } from '#lib/api/plex.js';
import { getSubtitleProviders, getVideoMetadataProviders } from '#lib/api/providers.js';
import { getMetadataProviders, listDeviceBooks } from '#lib/api/settings.js';
import { getUsers } from '#lib/api/users.js';
import type { Provider } from './livetv/providers.js';

export interface Topic {
	view: () => Promise<{ default: Component<Record<string, unknown>> }>;
	load?: () => Promise<Record<string, unknown>>;
}

/** Ties a topic's component to the data it needs, so a missing prop fails the type check. */
function topic<P extends object>(
	view: () => Promise<{ default: Component<P> }>,
	...load: Record<string, never> extends P ? [] : [() => Promise<P>]
): Topic {
	return { view, load: load[0] } as unknown as Topic;
}

/** The count is a nice-to-have on each row; a failed lookup leaves it blank. */
async function bookCounts(ids: string[]): Promise<Record<string, number | null>> {
	const count = (id: string) =>
		listDeviceBooks(id).then(
			(b) => b.length,
			() => null
		);
	return Object.fromEntries(
		await Promise.all(ids.map(async (id) => [id, await count(id)] as const))
	);
}

/** Pages with more on them than plain settings. A section missing here shows its catalogue fields. */
const CUSTOM: Record<string, Topic> = {
	roots: topic(
		() => import('./roots/RootsSection.svelte'),
		async () => ({ roots: await must(listMediaRoots()) })
	),
	metadata: topic(
		() => import('./topics/Metadata.svelte'),
		async () => {
			const [books, video] = await Promise.all([
				must(getMetadataProviders()),
				must(getVideoMetadataProviders())
			]);
			return { books, video };
		}
	),
	analysis: topic(
		() => import('./topics/Analysis.svelte'),
		async () => ({ vision: await must(getVisionHealth()) })
	),
	subtitles: topic(
		() => import('./topics/Subtitles.svelte'),
		async () => ({ providers: await must(getSubtitleProviders()) })
	),
	discoverServices: topic(
		() => import('./library/StreamingServices.svelte'),
		async () => ({
			// TMDB answers this list; without a TMDB key the country still works.
			watch: await getDiscoverWatchProviders().then(
				(r) => ({ ...r, error: '' }),
				(e: unknown) => ({
					providers: null,
					region: '',
					error: errorText(e, 'Streaming services could not be loaded.')
				})
			)
		})
	),
	homeRows: topic(
		() => import('./library/HomeRows.svelte'),
		async () => ({ rows: await must(getHomeRows()) })
	),
	maintenance: topic(() => import('./library/MaintenanceSection.svelte')),
	users: topic(
		() => import('./people/UsersSection.svelte'),
		async () => ({ users: await must(getUsers()) })
	),
	sessions: topic(
		() => import('./people/SessionsSection.svelte'),
		async () => ({ sessions: await must(getSessions(true)) })
	),
	tokens: topic(
		() => import('./people/TokensSection.svelte'),
		async () => ({ tokens: await must(getIngestTokens()) })
	),
	cast: topic(() => import('./topics/Casting.svelte')),
	stremio: topic(
		() => import('./playback/StremioSection.svelte'),
		async () => {
			const [a, k] = await Promise.all([must(getStremioAccount()), must(getStremioKeys())]);
			return { account: a.account, keys: k.keys };
		}
	),
	debrid: topic(() => import('./topics/StreamingCache.svelte')),
	devices: topic(
		() => import('./devices/DevicesSection.svelte'),
		async () => {
			const [devices, users] = await Promise.all([must(getAdminDevices()), must(getUsers())]);
			return { devices, users, counts: await bookCounts(devices.map((d) => d.id)) };
		}
	),
	kobload: topic(() => import('./topics/Kobload.svelte')),
	migration: topic(
		() => import('./downloads/MigrationSection.svelte'),
		async () => ({ roots: await must(listMediaRoots()) })
	),
	plex: topic(
		() => import('./downloads/PlexSection.svelte'),
		async () => {
			const [status, users] = await Promise.all([must(getPlexStatus()), must(getUsers())]);
			return { status, users };
		}
	),
	tuners: topic(
		() => import('./topics/Tuners.svelte'),
		async () => ({ tuners: (await must(getLivetvTuners())).items })
	),
	iptvSources: topic(
		() => import('./livetv/IptvSources.svelte'),
		async () => ({ providers: await must(getIptvProviders() as Promise<Provider[]>) })
	),
	iptv: topic(
		() => import('./topics/IptvOptions.svelte'),
		async () => ({ settings: await must(getIptvSettings()) })
	),
	search: topic(
		() => import('./topics/SearchEngine.svelte'),
		async () => ({ status: await must(getSearchStatus()) })
	),
	assistant: topic(
		() => import('./topics/Assistant.svelte'),
		async () => ({ people: await listChatMemoryUsers().catch(() => []) })
	),
	// A speech service that is down, or a backlog query that fails, shows inline instead of failing the page.
	tts: topic(
		() => import('./topics/ReadAloud.svelte'),
		async () => ({ status: await getTtsStatus().catch(() => null) })
	),
	transcripts: topic(
		() => import('./topics/Transcripts.svelte'),
		async () => ({ backlog: await getTranscriptBacklog().catch(() => null) })
	),
	tools: topic(() => import('./audio/BookTools.svelte')),
	agents: topic(
		() => import('./notifications/AgentsSection.svelte'),
		async () => {
			const [types, agents] = await Promise.all([
				must(listNotificationTypes()),
				must(listNotificationAgents())
			]);
			return { types, agents };
		}
	),
	identities: topic(
		() => import('./notifications/IdentitiesSection.svelte'),
		async () => {
			const [chat, users, agents] = await Promise.all([
				must(getChatIdentities()),
				must(getUsers()),
				must(listNotificationAgents())
			]);
			return { chat, users, agents };
		}
	),
	backup: topic(() => import('./system/BackupSection.svelte')),
	jobs: topic(
		() => import('./system/JobsSection.svelte'),
		async () => ({ data: await must(getJobConcurrency()) })
	)
};

/** Sections whose page lives elsewhere in the app. */
export const ELSEWHERE = {
	iptvReview: '/livetv/iptv/review',
	sections: '/settings/sections'
} as const;

export const hasOwnPage = (id: string) => id in CUSTOM;

export const topicFor = (id: string): Topic =>
	CUSTOM[id] ??
	topic(
		() => import('./topics/FieldsTopic.svelte'),
		async () => ({ id })
	);
