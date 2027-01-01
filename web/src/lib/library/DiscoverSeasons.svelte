<script lang="ts">
	import { untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Eye from '@lucide/svelte/icons/eye';
	import FolderCog from '@lucide/svelte/icons/folder-cog';
	import { goto } from '$app/navigation';
	import { toasts } from '@koblibs/ui';
	import { getDiscoverSeason, unwantEpisode, type DiscoverEpisode } from '#lib/api/index.js';
	import { discoverEpisodePlay } from '#lib/player/stream/links.js';
	import { discoverEpisode } from '#lib/tv/episodeView.js';
	import { isUnaired } from '#lib/tv/episodes.js';
	import EpisodeGrid from '#lib/tv/EpisodeGrid.svelte';
	import EpisodeRow from '#lib/tv/EpisodeRow.svelte';
	import SeasonPicker from '#lib/tv/SeasonPicker.svelte';
	import {
		listedSeasons,
		manageSeason,
		seasonLabel,
		seasonWantMessage,
		wantEpisode,
		wantSeason,
		watchedEpisode,
		watchedSeason,
		type DiscoverTitle,
		type Listed
	} from './discoverDetail.js';

	/** The episodes of a show that isn't in the library: the same list, streamed or wanted from here. */
	let {
		provider,
		providerId,
		title,
		season,
		streaming,
		canWant,
		onseason,
		ondo
	}: {
		provider: string;
		providerId: string;
		title: DiscoverTitle;
		season: number;
		streaming: boolean;
		canWant: boolean;
		onseason: (n: number) => void;
		/** Does what needs a place in the library, and goes to the page it names. */
		ondo: (run: (t: Listed) => Promise<string>, failed: string) => void;
	} = $props();

	const seasons = $derived(listedSeasons(title.seasons));
	const loaded = new SvelteMap<number, DiscoverEpisode[] | 'failed'>();
	/** "season:episode" to the library episode it became; empty while that is on its way. */
	const wanted = new SvelteMap<string, string>();
	const episodes = $derived(loaded.get(season));
	const label = $derived(seasonLabel({ season_number: season }));

	async function load(n: number) {
		try {
			loaded.set(n, (await getDiscoverSeason(provider, providerId, n)).episodes);
		} catch {
			loaded.set(n, 'failed');
		}
	}

	$effect(() => {
		const n = season;
		untrack(() => {
			if (!Array.isArray(loaded.get(n))) void load(n);
		});
	});

	const openShow = (href: string) => ({
		action: { label: 'Open show', run: () => void goto(href) }
	});

	async function toggle(n: number, want: boolean) {
		const key = `${season}:${n}`;
		const before = wanted.get(key);
		if (!want && !before) return;
		if (want) wanted.set(key, '');
		else wanted.delete(key);
		try {
			if (want) {
				const r = await wantEpisode(provider, providerId, title, season, n);
				wanted.set(key, r.episodeId);
				toasts.show(`Wanted S${season} E${n}`, openShow(r.href));
			} else await unwantEpisode(before!);
		} catch (e) {
			if (want) wanted.delete(key);
			else wanted.set(key, before!);
			toasts.error(want ? 'Could not want that episode' : 'Could not stop looking for it', e);
		}
	}

	async function wantAll() {
		const n = season;
		try {
			const { href, result } = await wantSeason(provider, providerId, title, n);
			for (const e of result.newly_wanted_episodes)
				wanted.set(`${n}:${e.episode_number}`, e.episode_id);
			toasts.show(seasonWantMessage(label, result), openShow(href));
		} catch (e) {
			toasts.error(`Could not want ${label}`, e);
		}
	}
</script>

{#snippet menu()}
	<button
		role="menuitem"
		onclick={() => ondo((t) => watchedSeason(t, season), `Could not mark ${label} as watched`)}
	>
		<Eye size={18} /> Mark season watched
	</button>
	<hr />
	<button role="menuitem" onclick={wantAll}><Bookmark size={18} /> Want {label}</button>
	<button
		role="menuitem"
		onclick={() => ondo((t) => manageSeason(t, season), `Could not open ${label}`)}
	>
		<FolderCog size={18} /> Manage season
	</button>
{/snippet}

{#if !seasons.length}
	<p class="empty">No seasons listed yet.</p>
{:else}
	<SeasonPicker
		seasons={seasons.map((s) => ({ id: String(s.season_number), label: seasonLabel(s) }))}
		value={String(season)}
		onpick={(id) => onseason(Number(id))}
		menu={canWant ? menu : undefined}
	/>
	{#if episodes === 'failed'}
		<p class="empty">
			Couldn't load this season.
			<button class="btn btn-quiet btn-sm" onclick={() => load(season)}>Try again</button>
		</p>
	{:else if !episodes}
		<p class="empty" role="status">Loading episodes…</p>
	{:else if !episodes.length}
		<p class="empty">No episodes listed.</p>
	{:else}
		<EpisodeGrid>
			{#each episodes as e (e.episode_number)}
				<EpisodeRow
					{title}
					episode={discoverEpisode(season, e, {
						play:
							streaming && !isUnaired(e)
								? discoverEpisodePlay(provider, providerId, season, e.episode_number)
								: null,
						wanted: wanted.has(`${season}:${e.episode_number}`),
						fallbackArt: title.backdropUrl ?? title.posterUrl
					})}
					onwant={canWant ? (v) => toggle(e.episode_number, v) : undefined}
					onwatched={canWant
						? () =>
								ondo(
									(t) => watchedEpisode(t, season, e.episode_number),
									`Could not mark S${season} E${e.episode_number} as watched`
								)
						: undefined}
				/>
			{/each}
		</EpisodeGrid>
	{/if}
{/if}

<style>
	.empty {
		padding: 32px 0;
		color: var(--text-lo);
	}
</style>
