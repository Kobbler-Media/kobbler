<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import TitlePage from '#lib/ui/TitlePage.svelte';
	import EpisodeList from './EpisodeList.svelte';
	import SeasonManage from './SeasonManage.svelte';
	import type { ShowKind } from './kind.js';
	import type { SeasonData } from './load.js';
	import { StreamOutlook } from '#lib/player/stream/outlook.svelte.js';
	import StreamsButton from '#lib/player/stream/StreamsButton.svelte';
	import WatchButton from '#lib/player/stream/WatchButton.svelte';
	import { canStream } from '#lib/library/streaming.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { onDebounced, off } from '#lib/state/events.svelte.js';
	import { joinMeta } from '#lib/media/format.js';

	let { data, kind }: { data: SeasonData; kind: ShowKind } = $props();
	const season = $derived(data.season);
	const show = $derived(data.show);

	let tab = $state('episodes');
	const seasonId = $derived(data.season.id);
	$effect.pre(() => {
		void seasonId;
		untrack(() => (tab = page.url.searchParams.get('tab') ?? 'episodes'));
	});

	const showId = $derived(show.id);
	$effect(() => {
		const id = showId;
		const cb = onDebounced('tv_show_updated', (d: { show_id?: string }) => {
			if (!d?.show_id || d.show_id === id) void invalidateAll();
		});
		return () => off('tv_show_updated', cb);
	});

	const label = $derived(kind.seasonLabel(season));
	const showHref = $derived(kind.showHref(show.id, { season: season.season_identifier }));
	const next = $derived(
		kind.nextUp({ seasons: [season], continue_episode: show.continue_episode }, canStream())
	);
	const streams = $derived(!!next && !next.episode.is_in_library);
	const outlook = new StreamOutlook(() => (next && streams ? { href: next.href } : null));
	const tabs = $derived([
		{ id: 'episodes', label: kind.id === 'tv' ? 'Episodes' : 'Events' },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);
</script>

<svelte:head><title>{label} · {show.title} · kobbler</title></svelte:head>

<TitlePage
	hero={{
		title: show.title,
		backdrop: show.backdrop_url,
		poster: show.poster_url,
		logo: show.logo_url,
		back: { label: show.title, href: showHref },
		facts: joinMeta(
			label,
			kind.seasonSubtitle(season),
			kind.id === 'tv' ? season.air_date?.slice(0, 4) : null
		),
		overview: season.description,
		progress: next?.progress
	}}
	{tabs}
	bind:tab
	label="Season sections"
>
	{#snippet actions()}
		{#if next}
			<WatchButton href={next.href} label={next.label} file={!streams} {outlook} />
			{#if streams && outlook.state !== 'none'}
				<StreamsButton href={next.href} source={outlook.source} />
			{/if}
		{/if}
		<a class="btn btn-ghost" href={showHref}><ListVideo size={18} /> All seasons</a>
	{/snippet}

	<div class="pad">
		{#if tab === 'manage' && auth.canManage}
			<SeasonManage {season} {show} {kind} />
		{:else}
			<EpisodeList
				{kind}
				seasons={[season]}
				showTitle={show.title}
				fallbackArt={show.backdrop_url}
			/>
		{/if}
	</div>
</TitlePage>
