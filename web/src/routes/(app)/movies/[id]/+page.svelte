<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import Clapperboard from '@lucide/svelte/icons/clapperboard';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import FolderCog from '@lucide/svelte/icons/folder-cog';
	import RefreshCw from '@lucide/svelte/icons/refresh-cw';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import Search from '@lucide/svelte/icons/search';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import * as api from '#lib/api/index.js';
	import { Confirm, StatusPill, toasts } from '@koblibs/ui';
	import FactGrid from '#lib/ui/FactGrid.svelte';
	import { facts, longDate } from '#lib/ui/facts.js';
	import MoreMenu from '#lib/ui/MoreMenu.svelte';
	import PeopleRail from '#lib/ui/PeopleRail.svelte';
	import Scores from '#lib/ui/Scores.svelte';
	import Stars from '#lib/ui/Stars.svelte';
	import TitlePage from '#lib/ui/TitlePage.svelte';
	import MovieManage from '#lib/movie/MovieManage.svelte';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { kept } from '#lib/state/kept.svelte.js';
	import ExtraRails from '#lib/library/ExtraRails.svelte';
	import TrailerButton from '#lib/library/TrailerButton.svelte';
	import { canStream, streamingKnown } from '#lib/library/streaming.js';
	import { StreamOutlook } from '#lib/player/stream/outlook.svelte.js';
	import ChooseStream from '#lib/player/stream/ChooseStream.svelte';
	import StreamsButton from '#lib/player/stream/StreamsButton.svelte';
	import WatchButton from '#lib/player/stream/WatchButton.svelte';
	import { link, route } from '#lib/shell/link.js';
	import { formatBytes, formatLeft, formatRuntime, joinMeta } from '#lib/media/format.js';
	import { releaseLine, saysDate } from '#lib/media/release.js';
	import { genreLinks } from '#lib/media/genres.js';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';
	import { untrack } from 'svelte';

	let { data } = $props();
	const m = $derived(data.movie);

	const online = kept(
		() => data.movie.id,
		() => data.online
	);

	let tab = $state('overview');
	let confirmDelete = $state(false);
	let releases = $state(false);
	let choosing = $state(false);

	// A new movie id is a new page: reset per-movie UI state. Track the id
	// string, not the movie object, which is replaced after every write.
	const movieId = $derived(data.movie.id);
	$effect.pre(() => {
		void movieId;
		untrack(() => {
			tab = page.url.searchParams.get('tab') ?? 'overview';
			confirmDelete = releases = choosing = false;
		});
	});

	const playable = $derived(data.files.some((f) => f.available));
	// Without a file the movie can still play from the debrid service, through kobload.
	const watchable = $derived(
		playable || (canStream() && !(m.release_date && Date.parse(m.release_date) > Date.now()))
	);
	const watchHref = (from?: number, stream = !playable) =>
		route(
			'/play/[kind]/[id]',
			{ kind: 'movie', id: m.id },
			{ debrid: stream ? 1 : undefined, from }
		);
	const extraHref = (x: { file_id: string; disc_playlist: number }) =>
		route(
			'/play/[kind]/[id]',
			{ kind: 'movie', id: m.id },
			{ extra: x.file_id, playlist: x.disc_playlist }
		);
	const position = $derived(data.watch?.position_seconds ?? m.watch_position_seconds ?? 0);
	const runtimeS = $derived((m.runtime ?? 0) * 60);
	const resumeLeft = $derived(
		position > 60 && runtimeS > position ? formatLeft(runtimeS - position) : null
	);
	const progress = $derived(resumeLeft && runtimeS ? (position / runtimeS) * 100 : null);
	const watchFrom = $derived(watchHref(resumeLeft ? undefined : 0));
	const outlook = new StreamOutlook(() => (watchable && !playable ? { href: watchFrom } : null));
	/** Wanting it is then the best there is to do. */
	const nothingToWatch = $derived(
		streamingKnown() && (!watchable || (!playable && outlook.state === 'none'))
	);
	const watched = $derived(data.watch?.watched ?? m.watched ?? false);
	const pill = $derived(m.is_in_library ? null : statusPill(false, m.want_status));
	const wanted = $derived(isActivelyWanted(m.want_status));
	const canWant = $derived(auth.canManage && !m.is_in_library && m.want_status !== 'ingesting');
	const director = $derived(m.crew?.filter((c) => c.job === 'Director') ?? []);
	const writers = $derived(m.crew?.filter((c) => c.department === 'Writing').slice(0, 3) ?? []);
	const release = $derived(playable ? null : releaseLine(m.release_dates, m.release_date));
	const quality = $derived(data.files.find((f) => f.available)?.quality);

	const tabs = $derived([
		{ id: 'overview', label: 'Overview' },
		...(data.files.length > 1 ? [{ id: 'versions', label: 'Versions' }] : []),
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	async function toggleWatchlist() {
		try {
			if (m.in_watchlist) await api.removeFromWatchlist('movie', m.id);
			else await api.addToWatchlist('movie', m.id);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not update your watchlist', e);
		}
	}

	async function setWatched(v: boolean) {
		try {
			await api.updateMovieWatchState(m.id, { watched: v, position_seconds: v ? null : 0 });
			toasts.show(v ? 'Marked as watched' : 'Marked as unwatched');
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not update watched state', e);
		}
	}

	async function rate(stars: number | null) {
		try {
			await api.updateMovieWatchState(m.id, { rating: stars });
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not save your rating', e);
		}
	}

	async function toggleWant() {
		try {
			if (wanted) await api.unwantMovie(m.id);
			else await api.wantMovie(m.id);
			toasts.show(wanted ? 'Removed from Wanted' : 'Added to Wanted');
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not update Wanted', e);
		}
	}

	async function refresh() {
		try {
			await api.refreshMovieMetadata(m.id);
			toasts.show('Refreshing metadata');
		} catch (e) {
			toasts.error('Could not refresh metadata', e);
		}
	}

	const playHref = $derived(route('/play/[kind]/[id]', { kind: 'movie', id: m.id }));
	const people = (xs: { person_id: string; person_name: string }[]) =>
		xs.map((p) => ({ text: p.person_name, href: route('/people/[id]', { id: p.person_id }) }));
</script>

<svelte:head><title>{m.title} · kobbler</title></svelte:head>

<TitlePage
	hero={{
		title: m.title,
		backdrop: m.backdrop_url,
		poster: m.poster_url,
		logo: m.logo_url,
		back: { label: 'Movies', href: link('/movies') },
		facts: [
			m.year?.toString(),
			{ chip: m.content_rating },
			{ clock: formatRuntime(m.runtime) },
			genreLinks('/movies', m.genres),
			{ chip: quality?.split(' ')[0] }
		],
		note: release,
		overview: m.description,
		progress
	}}
	{tabs}
	bind:tab
	label="Movie sections"
>
	{#snippet scores()}
		<Scores tmdb={m.rating} votes={m.rating_count} scores={online.current?.scores} />
	{/snippet}
	{#snippet rating()}<Stars inline scale={10} mine={data.watch?.rating} onrate={rate} />{/snippet}
	{#snippet pills()}
		{#if pill}<StatusPill {...pill} />{/if}
		{#if watched}<span class="pill"><Check size={13} /> Watched</span>{/if}
	{/snippet}
	{#snippet actions()}
		{#if watchable}
			<WatchButton
				href={watchFrom}
				label={resumeLeft ? `Resume · ${resumeLeft}` : playable ? 'Play' : 'Stream'}
				file={playable}
				{outlook}
			/>
			{#if !playable && outlook.listed}
				<StreamsButton href={watchFrom} source={outlook.source} />
			{/if}
		{/if}
		{#if canWant}
			<button
				class="btn {nothingToWatch && !wanted ? 'btn-primary' : 'btn-ghost'}"
				aria-pressed={wanted}
				onclick={toggleWant}
			>
				<Bookmark size={18} fill={wanted ? 'currentColor' : 'none'} />
				{wanted ? 'Wanted' : 'Want'}
			</button>
		{/if}
		{#await data.extras then extras}
			{const trailer = $derived(extras.find((x) => x.kind === 'trailer'))}
			{#if trailer}
				<a class="btn btn-ghost" href={extraHref(trailer)}><Clapperboard size={18} /> Trailer</a>
			{:else if online.current?.trailer}
				<TrailerButton trailer={online.current.trailer} />
			{/if}
		{/await}
		<button class="btn btn-ghost" onclick={toggleWatchlist} aria-pressed={!!m.in_watchlist}>
			{#if m.in_watchlist}<Check size={18} />{:else}<Plus size={18} />{/if} Watchlist
		</button>
		<MoreMenu>
			{#if watchable && resumeLeft}
				<a role="menuitem" href={watchHref(0)}><RotateCcw size={18} /> Play from the beginning</a>
			{/if}
			{#if playable && canStream()}
				<button role="menuitem" onclick={() => (choosing = true)}>
					<ListVideo size={18} /> Choose a stream
				</button>
			{/if}
			<button role="menuitem" onclick={() => setWatched(!watched)}>
				{#if watched}<EyeOff size={18} />{:else}<Eye size={18} />{/if}
				{watched ? 'Mark as unwatched' : 'Mark as watched'}
			</button>
			{#if auth.canManage}
				<hr />
				<button role="menuitem" onclick={() => (releases = true)}>
					<Search size={18} /> Search releases…
				</button>
				<button role="menuitem" onclick={refresh}><RefreshCw size={18} /> Refresh metadata</button>
				<button role="menuitem" onclick={() => (tab = 'manage')}>
					<FolderCog size={18} /> Manage files and access
				</button>
				{#if auth.isAdmin}
					<hr />
					<button role="menuitem" class="danger" onclick={() => (confirmDelete = true)}>
						<Trash2 size={18} /> Delete from library…
					</button>
				{/if}
			{/if}
		</MoreMenu>
	{/snippet}

	{#if tab === 'overview'}
		<div class="pad">
			<FactGrid
				text={m.description}
				facts={facts(
					['Directed by', people(director)],
					['Written by', people(writers)],
					['Released', !saysDate(release, m.release_date) && longDate(m.release_date)],
					['Original title', m.original_title !== m.title && m.original_title]
				)}
			/>
		</div>
		<PeopleRail
			people={(m.cast ?? []).map((c) => ({
				href: route('/people/[id]', { id: c.person_id }),
				name: c.person_name,
				role: c.character_name,
				image: c.person_image_url
			}))}
		/>
		<ExtraRails extras={online.current} />
		{#await data.extras then extras}
			{#if extras.length}
				<section class="pad extras">
					<h2>Extras</h2>
					<ul>
						{#each extras as x (x.file_id + x.disc_playlist)}
							<li>
								<a href={extraHref(x)}>
									<Play size={16} />
									<span>
										{x.name ??
											(x.kind === 'trailer'
												? 'Trailer'
												: x.kind === 'deleted_scene'
													? 'Deleted scene'
													: 'Extra')}
									</span>
									<span class="muted">
										{formatRuntime(Math.round(x.duration_seconds / 60)) || '<1m'}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
		{/await}
	{:else if tab === 'versions'}
		<ul class="pad versions">
			{#each data.files as f (f.id)}
				<li>
					<div>
						<strong>{f.quality ?? f.format.toUpperCase()}</strong>
						<span class="muted">
							{joinMeta(
								f.format.toUpperCase(),
								formatBytes(f.file_size),
								f.languages,
								f.available ? null : 'unavailable'
							)}
						</span>
					</div>
					{#if f.available}
						<a class="btn btn-quiet btn-sm" href={playHref + `?file=${f.id}`}>
							<Play size={16} /> Play this version
						</a>
					{/if}
				</li>
			{/each}
		</ul>
	{:else if tab === 'manage' && auth.canManage}
		<div class="pad"><MovieManage movie={m} files={data.files} tracks={data.tracks} /></div>
	{/if}
</TitlePage>

{#if choosing}
	<ChooseStream
		href={watchHref(resumeLeft ? undefined : 0, true)}
		onclose={() => (choosing = false)}
	/>
{/if}

{#if releases}
	<ReleaseDialog
		entityTitle={m.title + (m.year ? ` (${m.year})` : '')}
		scopeLabel="movie"
		searchFn={(q, scope) => api.searchMovieReleases(m.id, q, scope)}
		smartSearchFn={() => api.searchMovieReleases(m.id)}
		queueFn={async (r, source) => {
			await api.queueMovieRelease(m.id, r, source);
			await invalidateAll();
		}}
		wantFn={m.is_in_library
			? undefined
			: async () => {
					await api.wantMovie(m.id);
					await invalidateAll();
				}}
		onClose={() => (releases = false)}
	/>
{/if}

{#if confirmDelete}
	<Confirm
		title="Delete {m.title}?"
		message="This removes the movie and its files from disk. Watch history is kept. This can't be undone."
		confirmLabel="Delete movie"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deleteMovie(m.id);
			toasts.show(`Deleted ${m.title}`);
			await goto(link('/movies'));
		}}
	/>
{/if}

<style>
	h2 {
		font-size: var(--fs-xl);
		margin-bottom: 12px;
	}
	ul {
		list-style: none;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr));
		gap: 4px 16px;
	}
	.extras ul {
		padding: 0;
	}
	.extras a {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 0 12px;
		border-radius: var(--r2);
	}
	.extras a:hover {
		background: var(--elev1);
	}
	.extras .muted {
		margin-left: auto;
	}
	.versions li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 14px 16px;
		border-radius: var(--r3);
		background: var(--elev1);
	}
	.versions li div {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
</style>
