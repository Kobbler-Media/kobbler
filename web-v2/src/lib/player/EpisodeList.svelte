<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import type { TvEpisode, TvSeason } from '#lib/api/types.js';
	import {
		episodeCode,
		episodeName,
		episodeNote,
		inOrder,
		seasonName,
		unavailable
	} from './episodes.js';
	import { useLayout } from './ui/layout.svelte.js';
	import ListRow from './ui/ListRow.svelte';
	import SidePanel from './ui/SidePanel.svelte';

	let {
		show,
		seasons: loading,
		currentId,
		streams,
		onpick,
		onclose
	}: {
		show: string;
		seasons: Promise<TvSeason[]>;
		currentId: string;
		/** Episodes without a file can be streamed. */
		streams: boolean;
		onpick: (e: TvEpisode) => void;
		onclose: () => void;
	} = $props();

	const layout = useLayout();
	let seasons = $state.raw<TvSeason[] | null>(null);
	let failed = $state<string | null>(null);
	let picked = $state<string | null>(null);
	let focused = $state<string | null>(null);

	$effect(() => {
		loading
			.then((s) => (seasons = inOrder(s).filter((x) => x.episodes.length > 0)))
			.catch((e: unknown) => (failed = errorText(e, 'Could not load the episodes.')));
	});
	const season = $derived(
		seasons?.find((s) => s.id === picked) ??
			seasons?.find((s) => s.episodes.some((e) => e.id === currentId)) ??
			seasons?.[0]
	);
	const looked = $derived(
		season?.episodes.find((e) => e.id === focused) ??
			season?.episodes.find((e) => e.id === currentId)
	);

	function pick(e: TvEpisode) {
		if (e.id === currentId) return onclose();
		if (unavailable(e, streams) === null) onpick(e);
	}
	const refocus = (el: HTMLElement) => {
		const row =
			el.querySelector<HTMLElement>('[data-now]') ?? el.querySelector<HTMLElement>('[data-row]');
		row?.focus({ preventScroll: true });
		row?.scrollIntoView({ block: 'center' });
	};
</script>

{#snippet head()}
	<div class="seasons">
		{#each seasons ?? [] as s (s.id)}
			<button
				data-tab
				aria-pressed={s.id === season?.id}
				onclick={() => {
					picked = s.id;
					focused = null;
				}}
			>
				{seasonName(s, layout.phone)}
			</button>
		{:else}
			<b>Episodes</b>
		{/each}
	</div>
{/snippet}
{#snippet beside()}
	{#if looked && season}
		<section aria-label="Selected episode">
			{#if looked.still_url}<img src={looked.still_url} alt="" />{/if}
			<p>{show}</p>
			<h2>{episodeName(looked)}</h2>
			<p>
				{looked.id === currentId
					? `${episodeCode(season, looked)}, watching now`
					: episodeNote(season, looked, streams)}
			</p>
			{#if looked.description}<p class="about">{looked.description}</p>{/if}
		</section>
	{/if}
{/snippet}

<SidePanel label="Episodes" {head} {beside} {onclose}>
	{#if season}
		{#key season.id}
			<div {@attach refocus}>
				{#each season.episodes as e (e.id)}
					<ListRow
						art={e.still_url}
						tint={null}
						now={e.id === currentId}
						picked={e.id === looked?.id}
						dim={unavailable(e, streams) !== null}
						onclick={() => pick(e)}
						onfocus={() => (focused = e.id)}
					>
						{#snippet title()}{episodeName(e)}{/snippet}
						{#snippet sub()}
							{#if e.id === currentId}<em>Watching</em>,{/if}
							{episodeNote(season, e, streams)}
						{/snippet}
					</ListRow>
				{/each}
			</div>
		{/key}
	{:else}
		<p role={failed ? 'alert' : 'status'}>
			{failed ?? (seasons ? 'There are no episodes to show.' : 'Loading the episodes')}
		</p>
	{/if}
</SidePanel>

<style>
	.seasons {
		display: flex;
		flex: 1;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}
	em {
		color: var(--acc-live);
		font-style: normal;
		font-weight: 600;
	}
	p {
		color: var(--text-md);
		font-weight: 500;
	}
	img {
		display: block;
		width: 232px;
		aspect-ratio: 16 / 9;
		margin-bottom: 12px;
		border-radius: 10px;
		object-fit: cover;
	}
	h2 {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		padding-bottom: 2px;
		font: 700 clamp(24px, 2.6vw, 36px) / 1.1 var(--font-display);
		text-wrap: balance;
	}
	.about {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
		margin-top: 6px;
		font-weight: 400;
	}
	:global(.phone) section img,
	:global(.phone) .about {
		display: none;
	}
	:global(.phone) h2 {
		-webkit-line-clamp: 1;
		line-clamp: 1;
		font-size: 19px;
	}
	:global(.phone) section p {
		font-size: 13px;
	}
</style>
