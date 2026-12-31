<script lang="ts">
	import type { TitleExtras } from '#lib/api/discover.js';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import Rail from '#lib/ui/Rail.svelte';
	import { extraRails } from './titleExtras.js';

	let { extras }: { extras: TitleExtras | null } = $props();
</script>

{#each extraRails(extras) as r (r.title)}
	<Rail title={r.title}>
		{#each r.tiles as tile (tile.key)}
			<div class="card"><PosterCard {tile} badge="discover" /></div>
		{/each}
	</Rail>
{/each}

<style>
	.card {
		flex: none;
		scroll-snap-align: start;
	}
</style>
