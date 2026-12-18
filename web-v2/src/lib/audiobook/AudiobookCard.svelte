<script lang="ts">
	import Art from '#lib/ui/Art.svelte';
	import type { AudiobookTile } from './tiles.js';

	let { tile, fill = false }: { tile: AudiobookTile; fill?: boolean } = $props();
</script>

<a
	class="card"
	class:fill
	href={tile.href}
	aria-label={[tile.title, tile.meta, tile.progress ? `${Math.round(tile.progress)}% listened` : '']
		.filter(Boolean)
		.join(', ')}
>
	<Art src={tile.cover} alt="" ratio="1 / 1" seed={tile.title} />
	<span class="scrim">
		<span class="t">{tile.title}</span>
		{#if tile.meta}<span class="m">{tile.meta}</span>{/if}
	</span>
	{#if tile.progress}<span class="bar"><span style:width="{tile.progress}%"></span></span>{/if}
</a>

<style>
	.card {
		position: relative;
		display: block;
		width: var(--card-w, clamp(150px, 11vw + 40px, 240px));
		flex: none;
		border-radius: var(--r2);
		overflow: hidden;
		scroll-snap-align: start;
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s;
	}
	.card.fill {
		width: 100%;
	}
	.card:hover,
	.card:focus-visible {
		transform: translateY(-3px);
		box-shadow: var(--shadow-lift);
	}
	.card:focus-visible {
		outline-offset: 3px;
	}
	.scrim {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: 36px 12px 12px;
		background: linear-gradient(to top, var(--scrim-b1), transparent);
	}
	.t {
		font-weight: 650;
		line-height: 1.25;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		color: var(--cover-text);
	}
	.m {
		font-size: var(--fs-xs);
		color: color-mix(in srgb, var(--cover-text) 75%, transparent);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.bar {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		height: 4px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
	}
</style>
