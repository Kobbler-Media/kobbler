import type { Page, Route } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** Stands in for the server, so every state of the player can be put on screen without one. */
export interface Fake {
	/** Minutes past a fixed evening hour that the clock shows. */
	now?: number;
	video?: Buffer;
	/** Art by name: 'still-2', 'show-4', 'logo-1'. Null leaves it out. */
	art?: (name: string) => string | null;
	/** More answers, or other ones. Undefined falls through to the ones here. */
	answer?: (method: string, path: string, query: URLSearchParams, usual: unknown) => unknown;
	/** Asked for, in order: "GET /me". */
	log?: string[];
}

export const EVENING = Date.parse('2026-12-24T09:42:00Z');
const MIN = 60_000;
const LENGTH = 3240;
const iso = (t: number) => new Date(t).toISOString();
const BLACK = new URL('./fixtures/black.webm', import.meta.url);

const SHOWS = [
	['Paddington in Peru', -70, 33, 87],
	['Pavarotti: The Man Who Moved the World Concert', -72, 33, 228],
	['', 0, 0, 35],
	['The Holiday', -20, 163, 14],
	['Carols by Candlelight', -30, 159, 30],
	['Mission: Impossible Rogue Nation', -40, 138, 0],
	['Young Sheldon', -28, 2, 24],
	['Hard Quiz Battle of the Networks 2026', -10, 24, 250],
	['Australian Story', -12, 18, 205]
] as const;
const NAMES = [
	'ABC TV',
	'SBS',
	'SBS Food',
	'Seven',
	'Nine HD',
	'Ten',
	'ABC Family',
	'ABC Kids',
	'ABC News'
];

export function fakeServer(page: Page, fake: Fake = {}): Promise<void> {
	const now = EVENING + (fake.now ?? 0) * MIN;
	const art = fake.art ?? (() => null);
	const video = fake.video ?? readFileSync(BLACK);

	const entry = (i: number, slot: 'now' | 'next') => {
		const [title, from, to, h] = SHOWS[i % SHOWS.length];
		if (!title) return null;
		const [start, end] = slot === 'now' ? [from, to] : [to, to + 60];
		return {
			id: `${slot}-${i}`,
			channel_id: `c${i}`,
			title: slot === 'now' ? title : 'Never Mind the Buzzcocks',
			start_time: iso(now + start * MIN),
			end_time: iso(now + end * MIN),
			episode_number: null,
			episode_title: null,
			synopsis:
				'A visit to an aunt leads to a misadventure on the river, with the whole family along.',
			series_id: null,
			genres: ['Comedy'],
			image_url: slot === 'now' ? art(`show-${i}`) : null,
			poster_url: null,
			tint: { h, s: 30 },
			tmdb: null,
			recording: null
		};
	};
	const channel = (i: number) => ({
		id: `c${i}`,
		name: NAMES[i] ?? `Channel ${i}`,
		lcn: i === 0 ? 2 : i + 2,
		logo_url: art(`logo-${i}`),
		network: null,
		alternate_ids: []
	});
	const channels = Array.from({ length: 30 }, (_, i) => i);
	const lease = (i: number) => ({ id: `l${i}`, channel_id: `c${i}`, channel_name: NAMES[i] });
	const tuned = (id: string) => ({
		session_id: `s-${id}`,
		channel_id: id,
		method: 'direct',
		playlist_url: null,
		direct_url: '/fake/video.webm',
		buffer_start_time: iso(now - LENGTH * 1000),
		thumbnails_url: null,
		tuners_in_use: 2,
		tuner_count: 4,
		now: entry(Number(id.slice(1)), 'now'),
		next: null
	});
	const episode = (n: number, over = {}) => ({
		id: `e${n}`,
		season_id: 's1',
		episode_identifier: String(n),
		episode_sort_order: n,
		title: n === 2 ? 'Why Would I Want to Hurt You?' : null,
		description: 'A letter arrives at the house, and someone has been in the garden.',
		still_url: art(`still-${n}`),
		air_date: '2026-11-01',
		runtime: 54,
		is_in_library: true,
		watched: n === 1,
		...over
	});
	const season = (n: number) => ({
		id: `s${n}`,
		show_id: 'show',
		season_identifier: String(n),
		season_sort_order: n,
		is_special: false,
		episodes:
			n === 1
				? [1, 2, 3, 4, 5, 6].map((e) => episode(e))
				: [episode(21, { is_in_library: false, air_date: '2027-01-03' })]
	});
	const part = (segment_type: string, start_seconds: number, end_seconds: number) => ({
		segment_type,
		start_seconds,
		end_seconds,
		source: 'audio'
	});
	const chapter = (i: number, start: number, end: number, title: string | null) => ({
		index: i,
		start_seconds: start,
		end_seconds: end,
		title
	});
	const track = (id: string, language: string, over = {}) => ({
		track_id: id,
		language,
		language_name: language,
		codec: 'subrip',
		title: null,
		format: 'vtt',
		url: '/fake/words.vtt',
		is_default: false,
		is_forced: false,
		is_hearing_impaired: false,
		requires_transcode: false,
		stream_index: 3,
		...over
	});
	const session = (over = {}) => ({
		session_id: 'play',
		method: 'direct_play',
		direct_url: '/fake/video.webm',
		playlist_url: null,
		duration_seconds: LENGTH,
		start_time: 0,
		file_id: 'file',
		subtitles: ['English', 'French', 'German', 'Spanish'].map((l) => track(l, l)),
		audio_tracks: [
			{
				stream_index: 1,
				language: 'eng',
				language_name: 'English',
				codec: 'eac3',
				channels: 6,
				title: null,
				is_default: true
			},
			{
				stream_index: 2,
				language: 'eng',
				language_name: 'English',
				codec: 'aac',
				channels: 2,
				title: 'Commentary',
				is_default: false
			}
		],
		chapters: [
			chapter(0, 0, 268, 'The letter'),
			chapter(1, 268, 372, 'Titles'),
			chapter(2, 372, 1440, 'The garden'),
			chapter(3, 1440, 2460, null),
			chapter(4, 2460, 3120, 'The boat'),
			chapter(5, 3120, 3240, 'Credits')
		],
		skip_segments: [part('recap', 10, 60), part('intro', 268, 372), part('credits', 3120, 3240)],
		...over
	});

	const answers: Record<string, unknown> = {
		'/me': { id: 'u', email: 'a@b.c', display_name: 'Test', role: 'admin', is_kids: false },
		'/livetv/guide/now': {
			items: channels.map((i) => ({
				channel: channel(i),
				now: entry(i, 'now'),
				next: entry(i, 'next')
			}))
		},
		'/livetv/leases': { total: 4, in_use: 2, items: [1, 3, 4, 7].map(lease) },
		'/livetv/follows': { items: [{ id: 'f1', term: 'The Holiday', match: 'title' }] },
		'/livetv/follows/airings': {
			items: [3, 6].map((i) => ({
				follow_id: `f${i}`,
				source: 'tuner',
				title: SHOWS[i][0],
				subtitle: null,
				description: null,
				sides: [],
				start_time: entry(i, 'now')!.start_time,
				end_time: entry(i, 'now')!.end_time,
				live: true,
				image_url: art(`show-${i}`),
				tint: { h: SHOWS[i][3], s: 30 },
				channel: { id: `c${i}`, name: NAMES[i], logo_url: null },
				channels: [],
				entry_id: `now-${i}`
			}))
		},
		'/tv/episodes/e2': episode(2),
		'/tv/episodes/e2/next': {
			episode_id: 'e3',
			title: null,
			episode_identifier: '3',
			season_identifier: '1',
			show_title: 'Cape Fear',
			still_url: art('still-3'),
			file_id: 'f3'
		},
		'/tv/episodes/e3': episode(3),
		'/tv/episodes/e3/next': null,
		'/tv/seasons/s1': season(1),
		'/tv/shows/show': {
			id: 'show',
			title: 'Cape Fear',
			poster_url: null,
			backdrop_url: art('still-2'),
			seasons: [season(1), season(2)]
		},
		'/movies/m1': {
			id: 'm1',
			title: 'Wonka',
			year: 2023,
			identifiers: {},
			runtime: 116,
			content_rating: 'PG',
			is_in_library: true,
			backdrop_url: art('film'),
			poster_url: null,
			logo_url: art('film-logo')
		},
		'/movies/m1/files': [{ id: 'f1', format: 'mkv', file_size: 4e9, available: true }],
		'/movies/m2': {
			id: 'm2',
			title: 'Clayface',
			year: 2024,
			identifiers: {},
			runtime: 100,
			is_in_library: false,
			release_date: '2024-09-11',
			backdrop_url: art('film-2'),
			poster_url: null
		},
		'/movies/m2/files': [],
		'/movies/m1/extras': [],
		'/movies/m2/extras': [],
		'/discover/movie/tmdb/438631': {
			media_type: 'movie',
			provider: 'tmdb',
			details: {
				title: 'Dune',
				year: 2021,
				runtime: 155,
				release_date: '2021-10-22',
				description: 'A gifted young man travels to the most dangerous planet in the universe.',
				identifiers: { tmdb_id: '438631' }
			}
		},
		'/discover/movie/tmdb/438631/extras': {
			related: [],
			collection: null,
			trailer: null,
			scores: null
		},
		'/stream/search': {
			errors: [],
			options: ['Clayface.2024.2160p.WEB', 'Clayface.2024.1080p.BluRay'].map((title, i) => ({
				id: `o${i}`,
				release_title: title,
				size: 8e9 - i * 3e9,
				indexer: 'Tracker',
				release_key: `key-${i}`,
				quality: { resolution: i ? '1080p' : '2160p', codec: 'HEVC' },
				total_score: 1,
				match_score: 1,
				quality_score: 1,
				debrid_provider: 'Debrid',
				debrid_provider_id: 'rd',
				cached: true,
				availability: 'ready',
				source_type: 'torrent',
				files: [{ id: 1, path: `${title}.mkv`, size: 8e9 - i * 3e9 }]
			}))
		},
		'/stream/resolve': session({ session_id: 'streamed', media_id: 'm2' }),
		'/api/v1/library/stats': { kobload_configured: true },
		'/playback/sessions': session(),
		'/livetv/recordings/r1/playback': session({
			skip_segments: [],
			chapters: [],
			subtitles: [],
			audio_tracks: []
		}),
		'/livetv/recordings/r1': {
			id: 'r1',
			title: 'The Death Investigator',
			channel_name: 'Seven',
			episode_number: 'S1 E4',
			episode_title: null,
			image_url: art('show-5'),
			ad_posture: 'button',
			ad_skip_disabled: false
		},
		'/livetv/recordings/r1/ad-breaks': {
			items: [
				{ id: 'a1', start_seconds: 600, end_seconds: 840, method: 'logo', confidence: 0.9 },
				{ id: 'a2', start_seconds: 1500, end_seconds: 1700, method: 'logo', confidence: 0.9 }
			]
		}
	};

	async function api(route: Route) {
		const request = route.request();
		const url = new URL(request.url());
		const path = url.pathname.replace('/api/v1/admin', '');
		const method = request.method();
		if (path.endsWith('/events') && !path.includes('iptv')) return;
		fake.log?.push(`${method} ${path}${url.search}`);
		const own = fake.answer?.(method, path, url.searchParams, answers[path]);
		if (typeof own === 'number')
			return route.fulfill({
				status: own,
				json: { error: 'All tuners are in use', code: 'tuners_busy' }
			});
		if (own !== undefined) return route.fulfill({ json: own });
		if (path === '/stream/local') return route.fulfill({ status: 404, json: {} });
		if (path === '/livetv/sessions')
			return route.fulfill({
				json: tuned((request.postDataJSON() as { channel_id: string }).channel_id)
			});
		if (/^\/livetv\/sessions\/[^/]+\/channel$/.test(path))
			return route.fulfill({
				json: tuned((request.postDataJSON() as { channel_id: string }).channel_id)
			});
		if (/^\/livetv\/sessions\/[^/]+\/buffer$/.test(path))
			return route.fulfill({ json: { preempted: false, tune_error: null } });
		if (path === '/livetv/guide') {
			const i = Number(url.searchParams.get('channel_ids')?.slice(1) ?? 0);
			const entries = [entry(i, 'now'), entry(i, 'next')].filter(Boolean);
			return route.fulfill({ json: { channels: [{ channel: channel(i), entries }] } });
		}
		if (path in answers) return route.fulfill({ json: answers[path] });
		return method === 'GET'
			? route.fulfill({ json: { items: [], total: 0 } })
			: route.fulfill({ status: 204 });
	}

	return (async () => {
		await page.clock.install({ time: now });
		await page.route(/\/api\/v1\//, api);
		await page.route('**/fake/words.vtt', (r) =>
			r.fulfill({
				contentType: 'text/vtt',
				body: 'WEBVTT\n\n00:00.000 --> 54:00.000\nI know exactly who you are, counsellor.\n'
			})
		);
		await page.route('**/fake/video.webm', (route) => {
			const asked = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '');
			const from = Number(asked?.[1] ?? 0);
			const to = asked?.[2] ? Number(asked[2]) : video.length - 1;
			return route.fulfill({
				status: 206,
				contentType: 'video/webm',
				headers: {
					'accept-ranges': 'bytes',
					'content-range': `bytes ${from}-${to}/${video.length}`
				},
				body: video.subarray(from, to + 1)
			});
		});
	})();
}
