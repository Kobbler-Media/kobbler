<script lang="ts">
	import { onDestroy } from 'svelte';
	import CreditFilter from '#lib/library/CreditFilter.svelte';
	import PersonHero from '#lib/library/PersonHero.svelte';
	import {
		creditTile,
		groupCredits,
		splitCredits,
		type FilmFilter
	} from '#lib/library/filmography.js';
	import { link } from '#lib/shell/link.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import Rail from '#lib/ui/Rail.svelte';

	/** Someone nobody in the library has worked with yet. */
	let { data } = $props();

	const back = { label: 'Home', href: link('/') };
	onDestroy(shell.runArtUnderBar());
	onDestroy(shell.showBack(back));

	const p = $derived(data.person);
	let filter = $state<FilmFilter>({ type: 'all', media: 'all' });
	const grouped = $derived(groupCredits(p.credits));
	const split = $derived(splitCredits(grouped, filter));
	const rails = $derived(
		[
			{ title: 'In your library', items: split.inLibrary },
			{ title: 'Not in your library', items: split.missing }
		].filter((r) => r.items.length)
	);
</script>

<svelte:head><title>{p.name} · kobbler</title></svelte:head>

<div class="person" style:--gutter="clamp(16px, 3vw, 48px)">
	<PersonHero
		person={p}
		image={p.image_url}
		owned={split.inLibrary.length}
		credits={grouped.length}
		{back}
	/>
	{#if grouped.length}<CreditFilter bind:filter />{/if}
	{#each rails as r (r.title)}
		<Rail title={r.title}>
			{#each r.items as c (c.key)}
				<div class="card">
					<PosterCard tile={creditTile(c)} badge={c.in_library ? 'none' : 'discover'} />
				</div>
			{/each}
		</Rail>
	{:else}
		<p class="empty">
			{grouped.length ? 'No credits match these filters.' : 'No credits are known for them.'}
		</p>
	{/each}
</div>

<style>
	.person {
		padding-bottom: 64px;
	}
	.card {
		flex: none;
		scroll-snap-align: start;
	}
</style>
