<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { Tabs, Menu, Confirm, StatusPill, toasts } from '@koblibs/ui';
	import PeopleRail from '#lib/ui/PeopleRail.svelte';
	import Stars from '#lib/ui/Stars.svelte';
	import MovieManage from '#lib/movie/MovieManage.svelte';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { link, route } from '#lib/shell/link.js';
	import { formatBytes, formatLeft, formatRuntime, joinMeta } from '#lib/media/format.js';
	import { statusPill } from '#lib/media/status.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { onDestroy, untrack } from 'svelte';

	let { data } = $props();
	const m = $derived(data.movie);

	shell.overArt = true;
	shell.solidAfter = 120;
	onDestroy(() => shell.reset());

	let tab = $state('overview');
	let menuOpen = $state(false);
	let confirmDelete = $state(false);
	let releases = $state(false);
	let tint = $state<string>();

	// A new movie id is a new page: reset per-movie UI state. Track the id
	// string, not the movie object, which is replaced after every write.
	const movieId = $derived(data.movie.id);
	$effect(() => {
		void movieId;
		untrack(() => {
			tab = page.url.searchParams.get('tab') ?? 'overview';
			menuOpen = confirmDelete = releases = false;
			tint = undefined;
		});
	});

	const playable = $derived(data.files.some((f) => f.available));
	// Without a file the movie can still play from the debrid service, through kobload.
	const watchable = $derived(
		playable ||
			(!!status.stats?.kobload_configured &&
				!(m.release_date && Date.parse(m.release_date) > Date.now()))
	);
	const watchHref = (from?: number) =>
		route(
			'/play/[kind]/[id]',
			{ kind: 'movie', id: m.id },
			{ debrid: playable ? undefined : 1, from }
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
	const watched = $derived(data.watch?.watched ?? m.watched ?? false);
	const pill = $derived(m.is_in_library ? null : statusPill(false, m.want_status));
	const trailer = $derived(data.extras.find((e) => e.kind === 'trailer'));
	const director = $derived(m.crew?.filter((c) => c.job === 'Director') ?? []);
	const writers = $derived(m.crew?.filter((c) => c.department === 'Writing').slice(0, 3) ?? []);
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

	async function refresh() {
		try {
			await api.refreshMovieMetadata(m.id);
			toasts.show('Refreshing metadata');
		} catch (e) {
			toasts.error('Could not refresh metadata', e);
		}
	}

	const playHref = $derived(route('/play/[kind]/[id]', { kind: 'movie', id: m.id }));
</script>

<svelte:head><title>{m.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title={m.title}
		backdrop={m.backdrop_url}
		poster={m.poster_url}
		logo={m.logo_url}
		back={{ label: 'Movies', href: link('/movies') }}
		facts={joinMeta(
			m.year,
			m.content_rating,
			formatRuntime(m.runtime),
			m.genres.slice(0, 3).join(', '),
			quality?.split(' ')[0]
		)}
		overview={m.description}
		{progress}
		bind:tint
	>
		{#snippet rating()}<Stars
				inline
				community={m.rating}
				scale={10}
				count={m.rating_count}
				mine={data.watch?.rating}
				onrate={rate}
			/>{/snippet}
		{#snippet pills()}
			{#if pill}<StatusPill {...pill} />{/if}
			{#if watched}<span class="pill"><Check size={13} /> Watched</span>{/if}
		{/snippet}
		{#snippet actions()}
			{#if watchable}
				<a class="btn btn-primary big" href={watchHref(resumeLeft ? undefined : 0)}>
					<Play size={18} fill="currentColor" />
					{resumeLeft ? `Resume · ${resumeLeft}` : 'Play'}
				</a>
			{:else if trailer}
				<a class="btn btn-primary big" href={extraHref(trailer)}>
					<Play size={18} fill="currentColor" /> Watch trailer
				</a>
			{:else if auth.canManage && !pill}
				<button class="btn btn-primary big" onclick={() => (releases = true)}>Find a copy</button>
			{/if}
			<button class="btn btn-ghost big" onclick={toggleWatchlist} aria-pressed={!!m.in_watchlist}>
				{#if m.in_watchlist}<Check size={18} /> On your watchlist{:else}<Plus size={18} /> Watchlist{/if}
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
					{#if watchable && resumeLeft}
						<a role="menuitem" href={watchHref(0)}>Play from the beginning</a>
					{/if}
					<button role="menuitem" onclick={() => setWatched(!watched)}>
						{watched ? 'Mark as unwatched' : 'Mark as watched'}
					</button>
					{#if auth.canManage}
						<hr />
						<button role="menuitem" onclick={() => (releases = true)}>Search releases…</button>
						<button role="menuitem" onclick={refresh}>Refresh metadata</button>
						<button role="menuitem" onclick={() => (tab = 'manage')}>
							Manage files and access
						</button>
						{#if auth.isAdmin}
							<hr />
							<button role="menuitem" class="danger" onclick={() => (confirmDelete = true)}>
								Delete from library…
							</button>
						{/if}
					{/if}
				</Menu>
			</div>
		{/snippet}
	</DetailHero>

	<Tabs {tabs} bind:value={tab} label="Movie sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'overview'}
			<div class="overview">
				<div class="facts-col">
					<dl>
						{#if director.length}<dt>Directed by</dt>
							<dd>
								{#each director as d, i (d.person_id)}{#if i},
									{/if}<a href={route('/people/[id]', { id: d.person_id })}>
										{d.person_name}
									</a>{/each}
							</dd>{/if}
						{#if writers.length}<dt>Written by</dt>
							<dd>
								{#each writers as d, i (d.person_id + d.job)}{#if i},
									{/if}<a href={route('/people/[id]', { id: d.person_id })}>
										{d.person_name}
									</a>{/each}
							</dd>{/if}
						{#if m.release_date}<dt>Released</dt>
							<dd>
								{new Date(m.release_date).toLocaleDateString('en-GB', {
									day: 'numeric',
									month: 'long',
									year: 'numeric'
								})}
							</dd>{/if}
						{#if m.genres.length}<dt>Genres</dt>
							<dd>{m.genres.join(', ')}</dd>{/if}
						{#if m.original_title && m.original_title !== m.title}<dt>Original title</dt>
							<dd>{m.original_title}</dd>{/if}
					</dl>
				</div>
			</div>
			<PeopleRail
				people={(m.cast ?? []).map((c) => ({
					id: c.person_id,
					name: c.person_name,
					role: c.character_name,
					image: c.person_image_url
				}))}
			/>
			{#if data.extras.length}
				<section class="extras">
					<h2>Extras</h2>
					<ul>
						{#each data.extras as x (x.file_id + x.disc_playlist)}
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
		{:else if tab === 'versions'}
			<ul class="versions">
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
			<MovieManage movie={m} files={data.files} tracks={data.tracks} />
		{/if}
	</div>
</div>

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
	.detail {
		padding-bottom: 64px;
	}
	:global(.big) {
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
		padding-top: 28px;
	}
	.overview,
	.extras,
	.versions {
		padding-inline: var(--gutter);
	}
	.overview {
		display: grid;
		gap: 24px;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 24px;
		margin: 20px 0 0;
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
	.extras {
		margin-top: 32px;
	}
	.extras h2 {
		font-size: var(--fs-xl);
		margin-bottom: 12px;
	}
	.extras ul,
	.versions {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-width: 760px;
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
