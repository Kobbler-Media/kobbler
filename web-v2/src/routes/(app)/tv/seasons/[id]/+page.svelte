<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, untrack } from 'svelte';
	import Play from '@lucide/svelte/icons/play';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { Tabs } from '@koblibs/ui';
	import EpisodeList from '#lib/tv/EpisodeList.svelte';
	import SeasonManage from '#lib/tv/SeasonManage.svelte';
	import { nextUp, seasonLabel, seasonSubtitle, seasonSummary } from '#lib/tv/episodes.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { onDebounced, off } from '#lib/state/events.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { joinMeta } from '#lib/media/format.js';

	let { data } = $props();
	const season = $derived(data.season);
	const show = $derived(data.show);

	shell.overArt = true;
	shell.solidAfter = 120;
	onDestroy(() => shell.reset());

	let tab = $state('episodes');
	let tint = $state<string>();
	const seasonId = $derived(data.season.id);
	$effect(() => {
		void seasonId;
		untrack(() => {
			tab = page.url.searchParams.get('tab') ?? 'episodes';
			tint = undefined;
		});
	});

	$effect(() => {
		const id = show.id;
		const cb = onDebounced('tv_show_updated', (d: { show_id?: string }) => {
			if (!d?.show_id || d.show_id === id) void invalidateAll();
		});
		return () => off('tv_show_updated', cb);
	});

	const label = $derived(seasonLabel(season));
	const next = $derived(nextUp({ seasons: [season], continue_episode: show.continue_episode }));
	const tabs = $derived([
		{ id: 'episodes', label: 'Episodes' },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);
</script>

<svelte:head><title>{label} · {show.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title={show.title}
		backdrop={show.backdrop_url}
		poster={show.poster_url}
		logo={show.logo_url}
		back={{ label: show.title, href: route('/tv/[id]', { id: show.id }) }}
		facts={joinMeta(
			label,
			seasonSubtitle(season),
			season.air_date?.slice(0, 4),
			seasonSummary(season)
		)}
		overview={season.description}
		progress={next?.progress}
		bind:tint
	>
		{#snippet actions()}
			{#if next}
				<a
					class="btn btn-primary big"
					href={route('/play/[kind]/[id]', { kind: 'episode', id: next.episode.id }) +
						(next.position ? '' : '?from=0')}
				>
					<Play size={18} fill="currentColor" />
					{next.label}
				</a>
			{/if}
			<a class="btn btn-ghost big" href={route('/tv/[id]', { id: show.id }, { season: season.id })}>
				All seasons
			</a>
		{/snippet}
	</DetailHero>

	<Tabs {tabs} bind:value={tab} label="Season sections" />

	<div class="panel pad" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'manage' && auth.canManage}
			<SeasonManage {season} {show} />
		{:else}
			<EpisodeList
				seasons={[season]}
				showTitle={show.title}
				fallbackArt={show.backdrop_url}
				picker={false}
			/>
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
	.panel {
		padding-top: 24px;
	}
	.pad {
		padding-inline: var(--gutter);
	}
</style>
