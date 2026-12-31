<script lang="ts">
	import type { BrowseTile } from '#lib/media/browse.js';
	import Rail from '#lib/ui/Rail.svelte';

	let { title, tiles }: { title: string; tiles: BrowseTile[] } = $props();

	const COLOURS: Record<string, string> = {
		Action: '12 60% 36%',
		Animation: '172 45% 30%',
		Comedy: '38 65% 34%',
		Crime: '215 30% 30%',
		Documentary: '95 28% 28%',
		Drama: '345 40% 36%',
		Family: '205 50% 38%',
		Fantasy: '280 38% 38%',
		History: '28 38% 28%',
		Horror: '0 55% 22%',
		Music: '312 42% 36%',
		Mystery: '240 30% 32%',
		Reality: '188 45% 30%',
		Romance: '335 45% 42%',
		'Science Fiction': '198 55% 30%',
		Thriller: '260 30% 32%',
		War: '75 22% 25%',
		Western: '22 50% 32%'
	};
</script>

{#if tiles.length}
	<Rail {title}>
		{#each tiles as t (t.href)}
			{const colour = $derived(COLOURS[t.name])}
			<a
				class={['tile', { genre: !!colour }]}
				href={t.href}
				style:background={colour && `hsl(${colour})`}
			>
				{t.name}
			</a>
		{/each}
	</Rail>
{/if}

<style>
	.tile {
		flex: none;
		display: grid;
		place-items: center;
		width: 148px;
		height: 68px;
		padding: 0 12px;
		border-radius: var(--r2);
		background: var(--elev2);
		color: var(--text-hi);
		font-weight: 700;
		text-align: center;
		scroll-snap-align: start;
		transition: filter 0.15s;
	}
	.tile:hover {
		filter: brightness(1.18);
	}
	.genre {
		position: relative;
		place-items: start;
		width: 164px;
		height: 84px;
		padding: 12px 14px;
		overflow: hidden;
		color: #fff;
		text-align: left;
	}
	.genre::after {
		content: '';
		position: absolute;
		right: -8px;
		bottom: -24px;
		width: 52px;
		height: 78px;
		border-radius: 5px;
		background: rgb(255 255 255 / 0.15);
		transform: rotate(16deg);
	}
</style>
