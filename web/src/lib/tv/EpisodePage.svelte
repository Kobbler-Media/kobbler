<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import Play from '@lucide/svelte/icons/play';
	import Check from '@lucide/svelte/icons/check';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Eye from '@lucide/svelte/icons/eye';
	import FolderCog from '@lucide/svelte/icons/folder-cog';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import Pencil from '@lucide/svelte/icons/pencil';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import * as api from '#lib/api/index.js';
	import { StatusPill, toasts } from '@koblibs/ui';
	import FactGrid from '#lib/ui/FactGrid.svelte';
	import { facts } from '#lib/ui/facts.js';
	import MoreMenu from '#lib/ui/MoreMenu.svelte';
	import PeopleRail from '#lib/ui/PeopleRail.svelte';
	import Scores from '#lib/ui/Scores.svelte';
	import Stars from '#lib/ui/Stars.svelte';
	import TitlePage from '#lib/ui/TitlePage.svelte';
	import EpisodeManage from './EpisodeManage.svelte';
	import EpisodeNeighbours from './EpisodeNeighbours.svelte';
	import { episodePlayHref, isStreamable } from './episodes.js';
	import { fileSummary } from './files.js';
	import { act } from './act.js';
	import type { ShowKind } from './kind.js';
	import type { EpisodeData } from './load.js';
	import { canStream, streamingKnown } from '#lib/library/streaming.js';
	import { StreamOutlook } from '#lib/player/stream/outlook.svelte.js';
	import ChooseStream from '#lib/player/stream/ChooseStream.svelte';
	import StreamsButton from '#lib/player/stream/StreamsButton.svelte';
	import WatchButton from '#lib/player/stream/WatchButton.svelte';
	import TitleEditor from '#lib/library/editor/TitleEditor.svelte';
	import { episodeAdapter } from '#lib/library/editor/episodeAdapter.js';
	import { eventAdapter } from '#lib/library/editor/leagueAdapter.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { formatLeft, formatRuntime } from '#lib/media/format.js';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';

	let { data, kind }: { data: EpisodeData; kind: ShowKind } = $props();
	const e = $derived(data.episode);
	const season = $derived(data.season);
	const show = $derived(data.show);

	let tab = $state('overview');
	let editing = $state(false);
	let choosing = $state(false);
	const episodeId = $derived(data.episode.id);
	$effect.pre(() => {
		void episodeId;
		untrack(() => {
			tab = page.url.searchParams.get('tab') ?? 'overview';
			editing = choosing = false;
		});
	});

	const heading = $derived(kind.heading(season, e));
	const seasonHref = $derived(kind.showHref(show.id, { season: season.season_identifier }));
	const adapter = $derived(kind.id === 'tv' ? episodeAdapter : eventAdapter);
	const onDisk = $derived(data.files.some((f) => f.available));
	const watchable = $derived(onDisk || isStreamable(e, canStream()));
	const playHref = (from?: number, file = onDisk) =>
		episodePlayHref({ id: e.id, is_in_library: file }, from, kind.episode);
	const canChoose = $derived(onDisk && canStream());
	const watched = $derived(data.watch?.watched ?? false);
	const position = $derived(data.watch?.position_seconds ?? 0);
	const runtimeS = $derived((e.runtime ?? 0) * 60);
	const resumeLeft = $derived(
		!watched && position > 60 && runtimeS > position ? formatLeft(runtimeS - position) : null
	);
	const watchFrom = $derived(playHref(resumeLeft ? undefined : 0));
	const outlook = new StreamOutlook(() => (watchable && !onDisk ? { href: watchFrom } : null));
	const nothingToWatch = $derived(
		streamingKnown() && (!watchable || (!onDisk && outlook.state === 'none'))
	);
	const wanted = $derived(isActivelyWanted(e.want_status));
	const pill = $derived(e.is_in_library ? null : statusPill(false, e.want_status));
	const canWant = $derived(auth.canManage && !e.is_in_library && e.want_status !== 'ingesting');
	const around = $derived(kind.neighbours(show, e.id));

	const tabs = $derived([
		{ id: 'overview', label: 'Overview' },
		...(data.files.length > 1 ? [{ id: 'versions', label: 'Versions' }] : []),
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	const toggleWant = () =>
		act(
			() => (wanted ? api.unwantEpisode(e.id) : api.wantEpisode(e.id)),
			wanted ? 'Removed from Wanted' : 'Added to Wanted',
			'Could not update Wanted'
		);

	const setWatched = (v: boolean) =>
		act(
			() =>
				api.updateEpisodeWatchState(e.id, {
					watched: v,
					watched_at: v ? new Date().toISOString() : null,
					position_seconds: v ? null : 0
				}),
			v ? 'Marked as watched' : 'Marked as unwatched',
			'Could not update watched state'
		);

	async function rate(stars: number | null) {
		try {
			await api.updateEpisodeWatchState(e.id, { rating: stars });
			await invalidateAll();
		} catch (err) {
			toasts.error('Could not save your rating', err);
		}
	}

	const people = (xs: { person_id: string; name: string }[]) =>
		xs.map((p) => ({ text: p.name, href: route('/people/[id]', { id: p.person_id }) }));
</script>

<svelte:head><title>{heading} · {show.title} · kobbler</title></svelte:head>

<TitlePage
	hero={{
		title: show.title,
		backdrop: e.still_url ?? show.backdrop_url,
		poster: show.poster_url,
		logo: show.logo_url,
		back: {
			label: show.title,
			href: seasonHref
		},
		heading,
		facts: [kind.airs(e), { clock: formatRuntime(e.runtime) }],
		overview: e.description,
		progress: resumeLeft ? (position / runtimeS) * 100 : null
	}}
	{tabs}
	bind:tab
	label="{kind.id === 'tv' ? 'Episode' : 'Event'} sections"
>
	{#snippet scores()}
		{#if kind.id === 'tv'}<Scores tmdb={e.rating} votes={e.rating_count} />{/if}
	{/snippet}
	{#snippet rating()}
		<Stars
			inline
			community={kind.id === 'tv' ? null : e.rating}
			scale={10}
			count={e.rating_count}
			mine={data.watch?.rating}
			onrate={rate}
		/>
	{/snippet}
	{#snippet pills()}
		{#if pill}<StatusPill {...pill} />{/if}
		{#if watched}<span class="pill"><Check size={13} /> Watched</span>{/if}
	{/snippet}
	{#snippet actions()}
		{#if watchable}
			<WatchButton
				href={watchFrom}
				label={resumeLeft ? `Resume · ${resumeLeft}` : onDisk ? 'Play' : 'Stream'}
				file={onDisk}
				{outlook}
			/>
			{#if !onDisk && outlook.listed}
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
		<button class="btn btn-ghost" aria-pressed={watched} onclick={() => setWatched(!watched)}>
			<Eye size={18} />
			{watched ? 'Watched' : 'Mark watched'}
		</button>
		{#if auth.canManage || canChoose || (watchable && resumeLeft)}
			<MoreMenu>
				{#if watchable && resumeLeft}
					<a role="menuitem" href={playHref(0)}><RotateCcw size={18} /> Play from the beginning</a>
				{/if}
				{#if canChoose}
					<button role="menuitem" onclick={() => (choosing = true)}>
						<ListVideo size={18} /> Choose a stream
					</button>
				{/if}
				{#if auth.canManage}
					<button role="menuitem" onclick={() => (editing = true)}>
						<Pencil size={18} /> Edit {kind.episode}…
					</button>
					<button role="menuitem" onclick={() => (tab = 'manage')}>
						<FolderCog size={18} /> Manage files and subtitles
					</button>
				{/if}
			</MoreMenu>
		{/if}
	{/snippet}

	{#if tab === 'overview'}
		{#snippet about(cast: Awaited<typeof data.cast>)}
			{const crew = $derived(cast?.crew ?? [])}
			<FactGrid
				text={e.description}
				facts={facts(
					[
						'Season',
						[
							{
								text: kind.seasonLabel(season),
								href: seasonHref
							}
						]
					],
					['Directed by', people(crew.filter((c) => c.job === 'Director'))],
					['Written by', people(crew.filter((c) => c.department === 'Writing').slice(0, 3))],
					['In your library', data.files.map((f) => fileSummary(f)).join(', ')]
				)}
			/>
		{/snippet}
		<div class="pad">
			{#await data.cast}{@render about(null)}{:then cast}{@render about(cast)}{/await}
		</div>
		<div class="pad">
			<EpisodeNeighbours {kind} {...around} fallbackArt={show.backdrop_url} />
		</div>
		{#await data.cast then cast}
			<PeopleRail
				title={cast?.guest_stars.length ? 'Cast and guests' : 'Cast'}
				people={[...(cast?.series_regulars ?? []), ...(cast?.guest_stars ?? [])].map((p) => ({
					href: p.person_id ? route('/people/[id]', { id: p.person_id }) : undefined,
					name: p.name,
					role: p.character,
					image: p.image_url
				}))}
			/>
		{/await}
	{:else if tab === 'versions'}
		<ul class="pad versions">
			{#each data.files as f, i (f.id)}
				<li>
					<div><strong>Version {i + 1}</strong><span class="muted">{fileSummary(f)}</span></div>
					{#if f.available}<a
							class="btn btn-quiet btn-sm"
							href={route('/play/[kind]/[id]', { kind: kind.episode, id: e.id }, { file: f.id })}
						>
							<Play size={16} /> Play this version
						</a>{/if}
				</li>
			{/each}
		</ul>
	{:else if tab === 'manage' && auth.canManage}
		<div class="pad">
			<EpisodeManage
				{kind}
				episode={e}
				{season}
				{show}
				files={data.files}
				tracks={data.tracks}
				onedit={() => (editing = true)}
			/>
		</div>
	{/if}
</TitlePage>

{#if choosing}
	<ChooseStream
		href={playHref(resumeLeft ? undefined : 0, false)}
		onclose={() => (choosing = false)}
	/>
{/if}

{#if editing}
	<TitleEditor adapter={adapter(e, season, show)} onClose={() => (editing = false)} />
{/if}

<style>
	.versions {
		list-style: none;
		margin: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 420px), 1fr));
		gap: 8px;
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
