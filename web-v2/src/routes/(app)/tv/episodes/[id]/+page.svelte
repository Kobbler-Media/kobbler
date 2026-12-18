<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, untrack } from 'svelte';
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { Tabs, Menu, StatusPill, toasts } from '@koblibs/ui';
	import Stars from '#lib/ui/Stars.svelte';
	import PeopleRail from '#lib/ui/PeopleRail.svelte';
	import EpisodeManage from '#lib/tv/EpisodeManage.svelte';
	import { airLabel, episodeCode, episodeName } from '#lib/tv/episodes.js';
	import { fileSummary } from '#lib/tv/files.js';
	import { act } from '#lib/tv/act.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { formatLeft, formatRuntime, joinMeta } from '#lib/media/format.js';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';

	let { data } = $props();
	const e = $derived(data.episode);
	const season = $derived(data.season);
	const show = $derived(data.show);

	shell.overArt = true;
	shell.solidAfter = 120;
	onDestroy(() => shell.reset());

	let tab = $state('overview');
	let menuOpen = $state(false);
	let tint = $state<string>();
	const episodeId = $derived(data.episode.id);
	$effect(() => {
		void episodeId;
		untrack(() => {
			tab = page.url.searchParams.get('tab') ?? 'overview';
			menuOpen = false;
			tint = undefined;
		});
	});

	const code = $derived(episodeCode(season, e));
	const name = $derived(episodeName(e));
	const playable = $derived(data.files.some((f) => f.available));
	// An aired episode without a file can still play from the debrid service, through kobload.
	const streamable = $derived(
		!playable &&
			!!status.stats?.kobload_configured &&
			(!e.air_date || Date.parse(e.air_date) <= Date.now())
	);
	const watchable = $derived(playable || streamable);
	const watchHref = (from?: number) =>
		route(
			'/play/[kind]/[id]',
			{ kind: 'episode', id: e.id },
			{ debrid: playable ? undefined : 1, from }
		);
	const wantIt = () =>
		act(() => api.wantEpisode(e.id), 'Added to Wanted', 'Could not update Wanted');
	const watched = $derived(data.watch?.watched ?? false);
	const position = $derived(data.watch?.position_seconds ?? 0);
	const runtimeS = $derived((e.runtime ?? 0) * 60);
	const resumeLeft = $derived(
		!watched && position > 60 && runtimeS > position ? formatLeft(runtimeS - position) : null
	);
	const progress = $derived(resumeLeft ? (position / runtimeS) * 100 : null);
	const pill = $derived(e.is_in_library ? null : statusPill(false, e.want_status));
	const wanted = $derived(isActivelyWanted(e.want_status));
	const playHref = $derived(route('/play/[kind]/[id]', { kind: 'episode', id: e.id }));
	const people = $derived([
		...(data.cast?.series_regulars ?? []),
		...(data.cast?.guest_stars ?? [])
	]);
	const directors = $derived(data.cast?.crew.filter((c) => c.job === 'Director') ?? []);
	const writers = $derived(
		data.cast?.crew.filter((c) => c.department === 'Writing').slice(0, 3) ?? []
	);

	const tabs = $derived([
		{ id: 'overview', label: 'Overview' },
		...(data.files.length > 1 ? [{ id: 'versions', label: 'Versions' }] : []),
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	function setWatched(v: boolean) {
		menuOpen = false;
		void act(
			() =>
				api.updateEpisodeWatchState(e.id, {
					watched: v,
					watched_at: v ? new Date().toISOString() : null,
					position_seconds: v ? null : 0
				}),
			v ? 'Marked as watched' : 'Marked as unwatched',
			'Could not update watched state'
		);
	}

	async function rate(stars: number | null) {
		try {
			await api.updateEpisodeWatchState(e.id, { rating: stars });
			await invalidateAll();
		} catch (err) {
			toasts.error('Could not save your rating', err);
		}
	}
</script>

<svelte:head><title>{code} · {name} · {show.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title={show.title}
		backdrop={e.still_url ?? show.backdrop_url}
		poster={show.poster_url}
		logo={show.logo_url}
		back={{ label: show.title, href: route('/tv/[id]', { id: show.id }, { season: season.id }) }}
		facts={joinMeta(`${code} · ${name}`, airLabel(e), formatRuntime(e.runtime))}
		overview={e.description}
		{progress}
		bind:tint
	>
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
			{:else if auth.canManage && !wanted}
				<button class="btn btn-primary big" onclick={wantIt}>Want this episode</button>
			{/if}
			<button class="btn btn-ghost big" aria-pressed={watched} onclick={() => setWatched(!watched)}>
				<Check size={18} />
				{watched ? 'Watched' : 'Mark watched'}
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
					{#if watchable && resumeLeft}<a role="menuitem" href={watchHref(0)}>
							Play from the beginning
						</a>{/if}
					{#if data.next}<a
							role="menuitem"
							href={route('/tv/episodes/[id]', { id: data.next.episode_id })}
						>
							Next: S{data.next.season_identifier} E{data.next.episode_identifier}{data.next.title
								? ` · ${data.next.title}`
								: ''}
						</a>{/if}
					<a role="menuitem" href={route('/tv/seasons/[id]', { id: season.id })}>
						All of {season.is_special ? 'Specials' : `Season ${season.season_identifier}`}
					</a>
					<a role="menuitem" href={route('/tv/[id]', { id: show.id })}>{show.title}</a>
					{#if auth.canManage}
						<hr />
						{#if streamable && !wanted}<button
								role="menuitem"
								onclick={() => {
									menuOpen = false;
									void wantIt();
								}}
							>
								Want this episode
							</button>{/if}
						<button
							role="menuitem"
							onclick={() => {
								menuOpen = false;
								tab = 'manage';
							}}
						>
							Manage files and subtitles
						</button>
					{/if}
				</Menu>
			</div>
		{/snippet}
	</DetailHero>

	<Tabs {tabs} bind:value={tab} label="Episode sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'overview'}
			<div class="pad overview">
				<Stars scale={5} mine={data.watch?.rating} onrate={rate} />
				<dl>
					<dt>Show</dt>
					<dd><a href={route('/tv/[id]', { id: show.id })}>{show.title}</a></dd>
					<dt>Season</dt>
					<dd>
						<a href={route('/tv/seasons/[id]', { id: season.id })}>
							{season.is_special ? 'Specials' : `Season ${season.season_identifier}`}
						</a>
					</dd>
					{#if directors.length}<dt>Directed by</dt>
						<dd>
							{#each directors as d, i (d.person_id)}{#if i},
								{/if}<a href={route('/people/[id]', { id: d.person_id })}>{d.name}</a>{/each}
						</dd>{/if}
					{#if writers.length}<dt>Written by</dt>
						<dd>
							{#each writers as d, i (d.person_id + d.job)}{#if i},
								{/if}<a href={route('/people/[id]', { id: d.person_id })}>{d.name}</a>{/each}
						</dd>{/if}
					{#if e.air_date}<dt>Aired</dt>
						<dd>{airLabel(e)}</dd>{/if}
					{#if e.runtime}<dt>Length</dt>
						<dd>{formatRuntime(e.runtime)}</dd>{/if}
				</dl>
			</div>
			{#if people.length}
				<PeopleRail
					title={data.cast?.guest_stars.length ? 'Cast and guests' : 'Cast'}
					people={people.map((p) => ({
						id: p.person_id,
						name: p.name,
						role: p.character,
						image: p.image_url
					}))}
				/>
			{/if}
		{:else if tab === 'versions'}
			<ul class="pad versions">
				{#each data.files as f, i (f.id)}
					<li>
						<div><strong>Version {i + 1}</strong><span class="muted">{fileSummary(f)}</span></div>
						{#if f.available}<a class="btn btn-quiet btn-sm" href={playHref + `?file=${f.id}`}>
								<Play size={16} /> Play this version
							</a>{/if}
					</li>
				{/each}
			</ul>
		{:else if tab === 'manage' && auth.canManage}
			<div class="pad">
				<EpisodeManage episode={e} {season} {show} files={data.files} tracks={data.tracks} />
			</div>
		{/if}
	</div>
</div>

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
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 24px;
		margin: 0;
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
	.versions {
		list-style: none;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-width: 760px;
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
