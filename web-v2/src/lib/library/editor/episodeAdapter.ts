import * as api from '#lib/api/index.js';
import type { ProviderEpisode } from '#lib/api/index.js';
import type { TvEpisode, TvSeason, TvShow } from '#lib/api/types.js';
import { formatRuntime, joinMeta } from '#lib/media/format.js';
import { airLabel, episodeCode, episodeName } from '#lib/tv/episodes.js';
import { episodeForm, episodePatch, type EpisodeForm } from '#lib/tv/forms.js';
import type { Match, TitleAdapter } from './adapter.js';
import {
	episodePlace,
	episodeQuery,
	episodeValues,
	findEpisodeSources,
	matchesQuery
} from './episode.js';

const SKIP = ['thesportsdb'];

/** An episode has no ids of its own: its sources are the show's, read at this episode's number. */
export function episodeAdapter(e: TvEpisode, season: TvSeason, show: TvShow): TitleAdapter {
	const place = episodePlace(season, e);
	const code = episodeCode(season, e);
	let names: Record<string, string> = {};
	const showIds: Record<string, string> = {};
	const seasonOf = async (provider: string, showId: string, n: number) =>
		(await api.getVideoTvSeason(showId, n, provider)).episodes;
	const toMatch = (provider: string, n: number, ep: ProviderEpisode, byTitle: boolean): Match => ({
		provider,
		label: names[provider] ?? provider,
		title: episodeName({ title: ep.title, episode_identifier: String(ep.episode_number) }),
		meta: joinMeta(`S${n} E${ep.episode_number}`, airLabel(ep), formatRuntime(ep.runtime)),
		art: ep.still_url,
		byTitle,
		values: episodeValues(ep),
		images: { still: ep.still_url ? [ep.still_url] : [] },
		raw: ep
	});

	return {
		noun: 'episode',
		title: `${code} · ${episodeName(e)}`,
		sub: joinMeta(show.title, code),
		posterRatio: '16 / 9',
		poster: e.still_url,
		form: { ...episodeForm(e), still: e.still_url },
		fields: [
			{ key: 'title', label: 'Title', input: 'text', wide: true },
			{ key: 'air_date', label: 'Air date', input: 'date' },
			{ key: 'runtime', label: 'Length (minutes)', input: 'number', maxlength: 4 },
			{ key: 'description', label: 'Description', input: 'textarea', wide: true }
		],
		compare: [
			{ key: 'title', label: 'Title', kind: 'text' },
			{ key: 'air_date', label: 'Air date', kind: 'text' },
			{ key: 'runtime', label: 'Length', kind: 'text' },
			{ key: 'description', label: 'Description', kind: 'long' },
			{ key: 'still', label: 'Still', kind: 'art' }
		],
		art: [
			{
				key: 'still',
				label: 'Still',
				ratio: '16 / 9',
				current: e.still_url,
				upload: (f) => api.uploadEpisodeStill(e.id, f)
			}
		],
		matchHelp: `Each source's record of ${code}. Tick the ones to choose from here. If one numbers its episodes differently, pick the right one.`,
		genres: async () => [],
		find: async () => {
			const providers = (await api.getVideoMetadataProviders()).filter(
				(p) =>
					p.enabled && p.capabilities?.includes('season_details') && !SKIP.includes(p.provider_type)
			);
			names = Object.fromEntries(providers.map((p) => [p.provider_type, p.display_name]));
			const types = providers.map((p) => p.provider_type);
			const out = place
				? await findEpisodeSources(show, place, types, {
						season: seasonOf,
						search: (provider, title) => api.searchTvShows(title, { provider })
					})
				: { found: [], failed: [], missing: types };
			for (const f of out.found) showIds[f.provider] = f.showId;
			return {
				matches: out.found.map((f) => toMatch(f.provider, place!.season, f.episode, f.byTitle)),
				failed: out.failed.map((p) => names[p]),
				missing: out.missing.map((p) => names[p]),
				asked: providers.length
			};
		},
		candidates: async (provider, q) => {
			const at = episodeQuery(q, place?.season ?? 1);
			const eps = await seasonOf(provider, showIds[provider], at.season);
			return eps
				.filter((x) => matchesQuery(x, at.text))
				.map((x) => {
					const m = toMatch(provider, at.season, x, false);
					return {
						id: `${at.season}:${x.episode_number}`,
						title: m.title,
						meta: m.meta,
						art: m.art
					};
				});
		},
		pick: async (provider, id) => {
			const [n, number] = id.split(':').map(Number);
			const eps = await seasonOf(provider, showIds[provider], n);
			const ep = eps.find((x) => x.episode_number === number);
			if (!ep) throw new Error('That episode is not listed any more.');
			return toMatch(provider, n, ep, false);
		},
		save: async ({ form, original }) => {
			const patch: Record<string, unknown> = episodePatch(form as unknown as EpisodeForm);
			if (form.still && form.still !== original.still) patch.still_url = form.still;
			await api.updateEpisode(e.id, patch);
		}
	};
}
