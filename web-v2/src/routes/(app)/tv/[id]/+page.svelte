<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, untrack } from 'svelte';
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { Tabs, Menu, Confirm, toasts } from '@koblibs/ui';
	import PeopleRail from '#lib/ui/PeopleRail.svelte';
	import Stars from '#lib/ui/Stars.svelte';
	import EpisodeList from '#lib/tv/EpisodeList.svelte';
	import ShowManage from '#lib/tv/ShowManage.svelte';
	import { nextUp, pickSeason, episodeCode } from '#lib/tv/episodes.js';
	import { showStatusLabel, yearSpan } from '#lib/tv/list.js';
	import { act } from '#lib/tv/act.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { onDebounced, off } from '#lib/state/events.svelte.js';
	import { link, route } from '#lib/shell/link.js';
	import { formatRuntime, joinMeta } from '#lib/media/format.js';

	let { data } = $props();
	const s = $derived(data.show);

	shell.overArt = true;
	shell.solidAfter = 120;
	onDestroy(() => shell.reset());

	let tab = $state('episodes');
	let seasonId = $state<string>();
	let menuOpen = $state(false);
	let confirmDelete = $state(false);
	let tint = $state<string>();

	// A new show id is a new page: reset per-show UI state (the component is reused across ids).
	// Only the id is tracked; invalidateAll after a write hands over a new show object and must
	// not throw you back to the first tab.
	const showId = $derived(data.show.id);
	$effect(() => {
		void showId;
		untrack(() => {
			tab = page.url.searchParams.get('tab') ?? 'episodes';
			seasonId = pickSeason(s, page.url.searchParams.get('season'));
			menuOpen = confirmDelete = false;
			tint = undefined;
		});
	});

	$effect(() => {
		const id = showId;
		const cb = onDebounced('tv_show_updated', (d: { show_id?: string }) => {
			if (!d?.show_id || d.show_id === id) void invalidateAll();
		});
		return () => off('tv_show_updated', cb);
	});

	const next = $derived(nextUp(s));
	const playHref = (id: string) => route('/play/[kind]/[id]', { kind: 'episode', id });
	const episodes = $derived((s.seasons ?? []).flatMap((x) => x.episodes ?? []));
	const missing = $derived(episodes.filter((e) => !e.is_in_library).length);
	const watchedCount = $derived(episodes.filter((e) => e.watched).length);
	const status = $derived(showStatusLabel(s.status));
	const creators = $derived(
		s.crew?.filter((c) => c.job === 'Creator' || c.job === 'Executive Producer').slice(0, 3) ?? []
	);
	const nextAiring = $derived(
		s.next_airing
			? new Date(s.next_airing).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
			: null
	);

	const tabs = $derived([
		{ id: 'episodes', label: 'Episodes' },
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

	function setAllWatched(v: boolean) {
		menuOpen = false;
		void act(
			() => api.bulkUpdateShowWatchState(s.id, v),
			(r) =>
				`Marked ${r.updated_count} episode${r.updated_count === 1 ? '' : 's'} as ${v ? 'watched' : 'unwatched'}`,
			'Could not update watched state'
		);
	}

	async function rate(stars: number | null) {
		try {
			if (stars === null) await api.deleteTvShowRating(s.id);
			else await api.updateTvShowRating(s.id, stars);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not save your rating', e);
		}
	}
</script>

<svelte:head><title>{s.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title={s.title}
		backdrop={s.backdrop_url}
		poster={s.poster_url}
		logo={s.logo_url}
		back={{ label: 'TV shows', href: link('/tv') }}
		facts={joinMeta(yearSpan(s), s.content_rating, s.network, s.genres.slice(0, 3).join(', '))}
		overview={s.description}
		progress={next?.progress}
		bind:tint
	>
		{#snippet rating()}<Stars
				inline
				community={s.rating}
				scale={10}
				count={s.rating_count}
				mine={data.rating}
				onrate={rate}
			/>{/snippet}
		{#snippet pills()}
			{#if status}<span class="pill">{status}</span>{/if}
			{#if nextAiring && status === 'Returning'}<span class="pill">
					Next episode {nextAiring}
				</span>{/if}
			{#if episodes.length && watchedCount === episodes.length}<span class="pill">
					<Check size={13} /> Watched
				</span>{/if}
		{/snippet}
		{#snippet actions()}
			{#if next}
				<a
					class="btn btn-primary big"
					href={playHref(next.episode.id) + (next.position ? '' : '?from=0')}
				>
					<Play size={18} fill="currentColor" />
					{next.label}
				</a>
			{:else if auth.canManage && missing}
				<button
					class="btn btn-primary big"
					onclick={() =>
						act(
							() => api.wantAllMissing(s.id),
							'Wanted every missing episode',
							'Could not want missing episodes'
						)}
				>
					<Plus size={18} /> Want all episodes
				</button>
			{/if}
			<button class="btn btn-ghost big" onclick={toggleWatchlist} aria-pressed={!!s.in_watchlist}>
				{#if s.in_watchlist}<Check size={18} /> On your watchlist{:else}<Plus size={18} /> Watchlist{/if}
			</button>
			<div class="more">
				<button
					class="icon-btn ringed big-icon"
					aria-label="More actions"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					onclick={() => (menuOpen = !menuOpen)}
				>
					<Ellipsis size={22} />
				</button>
				<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="More actions" align="start">
					{#if next?.position}
						<a role="menuitem" href={playHref(next.episode.id) + '?from=0'}>
							Play {episodeCode(next.season, next.episode)} from the beginning
						</a>
					{/if}
					{#if watchedCount < episodes.length}<button
							role="menuitem"
							onclick={() => setAllWatched(true)}
						>
							Mark all as watched
						</button>{/if}
					{#if watchedCount > 0}<button role="menuitem" onclick={() => setAllWatched(false)}>
							Rewatch from the start
						</button>{/if}
					{#if auth.canManage}
						{#if next?.position || episodes.length}<hr />{/if}
						{#if missing}<button
								role="menuitem"
								onclick={() => {
									menuOpen = false;
									void act(
										() => api.wantAllMissing(s.id),
										'Wanted every missing episode',
										'Could not want missing episodes'
									);
								}}
							>
								Want all missing episodes
							</button>{/if}
						<button
							role="menuitem"
							onclick={() => {
								menuOpen = false;
								void act(
									() => api.refreshTvShowMetadata(s.id),
									'Refreshing details',
									'Could not refresh details'
								);
							}}
						>
							Refresh details
						</button>
						<button
							role="menuitem"
							onclick={() => {
								menuOpen = false;
								tab = 'manage';
							}}
						>
							Manage wanting, seasons and art
						</button>
						{#if auth.isAdmin}
							<hr />
							<button
								role="menuitem"
								class="danger"
								onclick={() => {
									menuOpen = false;
									confirmDelete = true;
								}}
							>
								Delete show…
							</button>
						{/if}
					{/if}
				</Menu>
			</div>
		{/snippet}
	</DetailHero>

	<Tabs {tabs} bind:value={tab} label="Show sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'episodes'}
			<div class="pad">
				<EpisodeList
					seasons={s.seasons ?? []}
					showTitle={s.title}
					fallbackArt={s.backdrop_url}
					bind:seasonId
				/>
			</div>
		{:else if tab === 'overview'}
			<div class="pad overview">
				{#if s.description}<p class="desc">{s.description}</p>{/if}
				<dl>
					{#if creators.length}<dt>Created by</dt>
						<dd>
							{#each creators as c, i (c.person_id + c.job)}{#if i},
								{/if}<a href={route('/people/[id]', { id: c.person_id })}>{c.person_name}</a>{/each}
						</dd>{/if}
					{#if s.network}<dt>Network</dt>
						<dd>{s.network}</dd>{/if}
					{#if s.first_aired}<dt>First aired</dt>
						<dd>
							{new Date(s.first_aired).toLocaleDateString('en-GB', {
								day: 'numeric',
								month: 'long',
								year: 'numeric'
							})}
						</dd>{/if}
					{#if status}<dt>Status</dt>
						<dd>{status}</dd>{/if}
					<dt>Episodes</dt>
					<dd>
						{joinMeta(
							`${episodes.length} in ${(s.seasons ?? []).length} season${(s.seasons ?? []).length === 1 ? '' : 's'}`,
							missing ? `${episodes.length - missing} in your library` : null
						)}
					</dd>
					{#if s.runtime}<dt>Episode length</dt>
						<dd>{formatRuntime(s.runtime)}</dd>{/if}
					{#if s.genres.length}<dt>Genres</dt>
						<dd>{s.genres.join(', ')}</dd>{/if}
					{#if s.original_title && s.original_title !== s.title}<dt>Original title</dt>
						<dd>{s.original_title}</dd>{/if}
				</dl>
			</div>
			<PeopleRail
				people={(s.cast ?? []).map((c) => ({
					id: c.person_id,
					name: c.person_name,
					role: c.character_name,
					image: c.person_image_url
				}))}
			/>
		{:else if tab === 'manage' && auth.canManage}
			<div class="pad"><ShowManage show={s} /></div>
		{/if}
	</div>
</div>

{#if confirmDelete}
	<Confirm
		title="Delete {s.title}?"
		message="This removes the show, its seasons and episodes and their files from disk. Watch history is kept. This can't be undone."
		confirmLabel="Delete show"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deleteTvShow(s.id);
			toasts.show(`Deleted ${s.title}`);
			await goto(link('/tv'));
		}}
	/>
{/if}

<style>
	.detail {
		padding-bottom: 64px;
	}
	.detail :global(.big) {
		min-height: 48px;
		padding: 0 24px;
		font-size: var(--fs-lg);
	}
	.big-icon {
		width: 48px;
		height: 48px;
	}
	.more {
		position: relative;
	}
	.panel {
		padding-top: 24px;
	}
	.pad {
		padding-inline: var(--gutter);
	}
	.overview {
		display: grid;
		gap: 16px;
		margin-bottom: 24px;
	}
	.desc {
		max-width: 760px;
		line-height: 1.6;
		color: var(--text-md);
		margin: 0;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 24px;
		margin: 4px 0 0;
		max-width: 720px;
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
	}
	dd a:hover {
		color: var(--action);
	}
</style>
