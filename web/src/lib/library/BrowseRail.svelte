<script lang="ts">
	import { SvelteSet } from 'svelte/reactivity';
	import type { BrowseTile } from '#lib/media/browse.js';
	import Rail from '#lib/ui/Rail.svelte';

	const failed = new SvelteSet<string>();
	let { title, tiles }: { title: string; tiles: BrowseTile[] } = $props();
</script>

{#if tiles.length}
	<Rail {title}>
		{#each tiles as t (t.href)}
			<a class={['tile', { art: t.kind === 'Genre' }]} href={t.href}>
				{#if t.image}<img
						src={t.image}
						alt=""
						loading="lazy"
						onerror={() => failed.add(t.name)}
						hidden={failed.has(t.name)}
					/>{/if}
				<span>{t.name}</span>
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
	.art {
		position: relative;
		place-items: end start;
		width: clamp(164px, 14vw, 224px);
		height: auto;
		aspect-ratio: 16 / 9;
		padding: 10px 12px;
		overflow: hidden;
		text-align: left;
	}
	.art img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.art:has(img:not([hidden]))::after {
		content: '';
		position: absolute;
		inset: 0;
		background: linear-gradient(to top, rgb(0 0 0 / 0.82), rgb(0 0 0 / 0.2) 70%);
	}
	.art:has(img:not([hidden])) {
		color: #fff;
	}
	.art span {
		position: relative;
		z-index: 1;
	}
</style>
