<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Check from '@lucide/svelte/icons/check';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import FolderCog from '@lucide/svelte/icons/folder-cog';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import * as api from '#lib/api/index.js';
	import { Confirm, toasts } from '@koblibs/ui';
	import FactGrid from '#lib/ui/FactGrid.svelte';
	import { facts, longDate } from '#lib/ui/facts.js';
	import { genreLinks } from '#lib/media/genres.js';
	import MoreMenu from '#lib/ui/MoreMenu.svelte';
	import PeopleRail from '#lib/ui/PeopleRail.svelte';
	import Scores from '#lib/ui/Scores.svelte';
	import Stars from '#lib/ui/Stars.svelte';
	import TitlePage from '#lib/ui/TitlePage.svelte';
	import EpisodeList from './EpisodeList.svelte';
	import ShowManage from './ShowManage.svelte';
	import { episodePlayHref } from './episodes.js';
	import { plural } from './episodeBulk.js';
	import { showStatusLabel, yearSpan } from './list.js';
	import { act } from './act.js';
	import type { ShowKind } from './kind.js';
	import type { ShowData } from './load.js';
	import { kept } from '#lib/state/kept.svelte.js';
	import ExtraRails from '#lib/library/ExtraRails.svelte';
	import TrailerButton from '#lib/library/TrailerButton.svelte';
	import { StreamOutlook } from '#lib/player/stream/outlook.svelte.js';
	import StreamsButton from '#lib/player/stream/StreamsButton.svelte';
	import WatchButton from '#lib/player/stream/WatchButton.svelte';
	import { canStream } from '#lib/library/streaming.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { onDebounced, off } from '#lib/state/events.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { formatRuntime, joinMeta } from '#lib/media/format.js';
	import { isWanting } from '#lib/media/status.js';

	let { data, kind }: { data: ShowData; kind: ShowKind } = $props();
	const s = $derived(data.show);

	const online = kept(
		() => data.show.id,
		() => data.online
	);

	let tab = $state('episodes');
	let confirmDelete = $state(false);
	/** Where the page opened: marking a finale watched must not swap the list under you. */
	let opened = $state<string>();

	// A new show id is a new page: reset per-show UI state (the component is reused across ids).
	// Only the id is tracked; invalidateAll after a write hands over a new show object and must
	// not throw you back to the first tab.
	const showId = $derived(data.show.id);
	$effect.pre(() => {
		void showId;
		untrack(() => {
			tab = page.url.searchParams.get('tab') ?? 'episodes';
			opened = kind.pickSeason(s);
			confirmDelete = false;
		});
	});
	const seasonId = $derived(kind.pickSeason(s, page.url.searchParams.get('season') ?? opened));

	function showSeason(key: string) {
		const url = new URL(page.url.href);
		url.searchParams.set('season', key);
		void goto(url, { replace: true, reset: false });
	}

	$effect(() => {
		const id = showId;
		const cb = onDebounced('tv_show_updated', (d: { show_id?: string }) => {
			if (!d?.show_id || d.show_id === id) void invalidateAll();
		});
		return () => off('tv_show_updated', cb);
	});

	const next = $derived(kind.nextUp(s, canStream()));
	const streams = $derived(!!next && !next.episode.is_in_library);
	const outlook = new StreamOutlook(() => (next && streams ? { href: next.href } : null));
	const nothingToWatch = $derived(!next || (streams && outlook.state === 'none'));
	const episodes = $derived((s.seasons ?? []).flatMap((x) => x.episodes ?? []));
	const have = $derived(episodes.filter((e) => e.is_in_library).length);
	const missing = $derived(episodes.length - have);
	const watchedCount = $derived(episodes.filter((e) => e.watched).length);
	const status = $derived(showStatusLabel(s.status, kind.running));
	const creators = $derived(
		s.crew?.filter((c) => c.job === 'Creator' || c.job === 'Executive Producer').slice(0, 3) ?? []
	);
	const nextAiring = $derived.by(() => {
		const date = kind.nextDate(s);
		return date
			? new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
			: null;
	});
	// A league's back catalogue is rarely what anyone is after.
	const offerNew = $derived(kind.id === 'sport' && !isWanting(s.auto_want_mode));

	const tabs = $derived([
		{ id: 'episodes', label: kind.id === 'tv' ? 'Episodes' : 'Events' },
		{ id: 'overview', label: 'Overview' },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	async function toggleWatchlist() {
		try {
			if (s.in_watchlist) await api.removeFromWatchlist('show', s.id);
			else await api.addToWatchlist('show', s.id);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not update your watchlist', e);
		}
	}

	const wantMissing = () =>
		act(
			() => api.wantAllMissing(s.id),
			`Wanted every missing ${kind.episode}`,
			`Could not want missing ${kind.episode}s`
		);

	const wantNew = () =>
		act(
			() => api.setTvShowAutoWant(s.id, 'new_only'),
			`New ${kind.episode}s are wanted as they air`,
			`Could not want new ${kind.episode}s`
		);

	const setAllWatched = (v: boolean) =>
		act(
			() => api.bulkUpdateShowWatchState(s.id, v),
			(r) => `Marked ${plural(r.updated_count, kind.episode)} as ${v ? 'watched' : 'unwatched'}`,
			'Could not update watched state'
		);

	async function rate(stars: number | null) {
		try {
			if (stars === null) await api.deleteTvShowRating(s.id);
			else await api.updateTvShowRating(s.id, stars);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not save your rating', e);
		}
	}

	// A league keeps its country here, which the sports list can't be narrowed by.
	const genres = (names: string[] | null | undefined) =>
		kind.id === 'tv' ? genreLinks('/tv', names) : names?.join(', ');
</script>

<svelte:head><title>{s.title} · kobbler</title></svelte:head>

<TitlePage
	hero={{
		title: s.title,
		backdrop: s.backdrop_url,
		poster: s.poster_url,
		logo: s.logo_url,
		back: { label: kind.section, href: kind.listHref() },
		facts: [
			joinMeta(yearSpan(s), nextAiring ? `Next ${kind.episode} ${nextAiring}` : status, s.network),
			{ chip: s.content_rating },
			{ clock: formatRuntime(s.runtime) },
			genres(s.genres)
		],
		overview: s.description,
		progress: next?.progress
	}}
	{tabs}
	bind:tab
	label="{kind.show === 'show' ? 'Show' : 'League'} sections"
>
	{#snippet scores()}
		{#if kind.id === 'tv'}
			<Scores tmdb={s.rating} votes={s.rating_count} scores={online.current?.scores} />
		{/if}
	{/snippet}
	{#snippet rating()}
		<Stars
			inline
			community={kind.id === 'tv' ? null : s.rating}
			scale={10}
			count={s.rating_count}
			mine={data.rating}
			onrate={rate}
		/>
	{/snippet}
	{#snippet pills()}
		{#if episodes.length && watchedCount === episodes.length}<span class="pill">
				<Check size={13} /> Watched
			</span>{/if}
	{/snippet}
	{#snippet actions()}
		{#if next}
			<WatchButton href={next.href} label={next.label} file={!streams} {outlook} />
			{#if streams && !nothingToWatch}
				<StreamsButton href={next.href} source={outlook.source} />
			{/if}
		{/if}
		{#if auth.canManage && !have && missing && (kind.id === 'tv' || offerNew)}
			<button
				class="btn {nothingToWatch ? 'btn-primary' : 'btn-ghost'}"
				onclick={offerNew ? wantNew : wantMissing}
			>
				<Bookmark size={18} /> Want {offerNew ? 'new' : 'all'}
			</button>
		{/if}
		{#if online.current?.trailer}<TrailerButton trailer={online.current.trailer} />{/if}
		<button class="btn btn-ghost" onclick={toggleWatchlist} aria-pressed={!!s.in_watchlist}>
			{#if s.in_watchlist}<Check size={18} />{:else}<Plus size={18} />{/if} Watchlist
		</button>
		<MoreMenu>
			{#if next?.position}
				<a role="menuitem" href={episodePlayHref(next.episode, 0, kind.episode)}>
					<RotateCcw size={18} /> Play {kind.ref(next.season, next.episode)} from the beginning
				</a>
			{/if}
			{#if watchedCount < episodes.length}
				<button role="menuitem" onclick={() => setAllWatched(true)}>
					<Eye size={18} /> Mark all as watched
				</button>
			{/if}
			{#if watchedCount > 0}
				<button role="menuitem" onclick={() => setAllWatched(false)}>
					<EyeOff size={18} />
					{kind.unwatchAll}
				</button>
			{/if}
			{#if auth.canManage}
				{#if episodes.length}<hr />{/if}
				{#if missing}
					<button role="menuitem" onclick={wantMissing}>
						<Bookmark size={18} /> Want all missing {kind.episode}s
					</button>
				{/if}
				<button
					role="menuitem"
					onclick={() =>
						act(() => kind.refresh(s.id), 'Refreshing details', 'Could not refresh details')}
				>
					<RefreshCw size={18} /> Refresh details
				</button>
				<button role="menuitem" onclick={() => (tab = 'manage')}>
					<FolderCog size={18} /> Manage wanting, seasons and art
				</button>
				{#if auth.isAdmin}
					<hr />
					<button role="menuitem" class="danger" onclick={() => (confirmDelete = true)}>
						<Trash2 size={18} /> Delete {kind.show}…
					</button>
				{/if}
			{/if}
		</MoreMenu>
	{/snippet}

	{#if tab === 'episodes'}
		<div class="pad">
			<EpisodeList
				{kind}
				seasons={s.seasons ?? []}
				showTitle={s.title}
				fallbackArt={s.backdrop_url}
				{seasonId}
				onseason={(x) => showSeason(x.season_identifier)}
			/>
		</div>
	{:else if tab === 'overview'}
		<div class="pad">
			<FactGrid
				text={s.description}
				facts={facts(
					[
						'Created by',
						creators.map((c) => ({
							text: c.person_name,
							href: route('/people/[id]', { id: c.person_id })
						}))
					],
					['First aired', longDate(s.first_aired)],
					['Status', nextAiring && status],
					[
						kind.id === 'tv' ? 'Episodes' : 'Events',
						joinMeta(
							`${episodes.length} in ${plural((s.seasons ?? []).length, 'season')}`,
							missing ? `${have} in your library` : null
						)
					],
					['Original title', s.original_title !== s.title && s.original_title]
				)}
			/>
		</div>
		<PeopleRail
			people={(s.cast ?? []).map((c) => ({
				href: route('/people/[id]', { id: c.person_id }),
				name: c.person_name,
				role: c.character_name,
				image: c.person_image_url
			}))}
		/>
	{:else if tab === 'manage' && auth.canManage}
		<div class="pad"><ShowManage show={s} {kind} /></div>
	{/if}
	{#if tab !== 'manage'}<ExtraRails extras={online.current} />{/if}
</TitlePage>

{#if confirmDelete}
	<Confirm
		title="Delete {s.title}?"
		message="This removes the {kind.show}, its seasons and {kind.episode}s and their files from disk. Watch history is kept. This can't be undone."
		confirmLabel="Delete {kind.show}"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deleteTvShow(s.id);
			toasts.show(`Deleted ${s.title}`);
			await goto(kind.listHref());
		}}
	/>
{/if}
