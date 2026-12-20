<script lang="ts">
	import Art from './Art.svelte';
	import type { Tile } from '#lib/media/tile.js';

	let {
		tile,
		eager = false,
		onfocusitem
	}: { tile: Tile; eager?: boolean; onfocusitem?: (t: Tile) => void } = $props();
	let logoFailed = $state(false);
</script>

<a
	class="wide"
	href={tile.href}
	onpointerenter={() => onfocusitem?.(tile)}
	onfocus={() => onfocusitem?.(tile)}
	aria-label={[tile.title, tile.meta, tile.tag].filter(Boolean).join(', ')}
>
	<Art
		src={tile.backdrop ?? tile.poster}
		alt=""
		ratio="16 / 9"
		seed={tile.title}
		{eager}
		position="50% 25%"
	/>
	{#if tile.tag}<span class="tag">{tile.tag}</span>{/if}
	<span class="scrim">
		{#if tile.logo && !logoFailed}
			<img
				class="logo"
				src={tile.logo}
				alt={tile.title}
				loading={eager ? 'eager' : 'lazy'}
				onerror={() => (logoFailed = true)}
			/>
		{:else}
			<span class="t">{tile.title}</span>
		{/if}
		{#if tile.meta}<span class="m">{tile.meta}</span>{/if}
	</span>
	{#if tile.progress != null}<span class="bar">
			<span style:width="{Math.max(2, tile.progress)}%"></span>
		</span>{/if}
</a>

<style>
	.wide {
		position: relative;
		display: block;
		width: var(--wide-w, clamp(260px, 19vw, 440px));
		flex: none;
		border-radius: 12px;
		overflow: hidden;
		scroll-snap-align: start;
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s;
	}
	.wide:hover,
	.wide:focus-visible {
		transform: translateY(-3px);
		box-shadow: var(--shadow-lift);
	}
	.tag {
		position: absolute;
		top: 8px;
		right: 8px;
		z-index: 1;
		padding: 2px 10px;
		border-radius: var(--pill);
		background: rgba(12, 10, 8, 0.72);
		color: var(--cover-text);
		font-size: var(--fs-xs);
		font-weight: 650;
	}
	.scrim {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		gap: 4px;
		padding: 14px 14px 16px;
		background: linear-gradient(
			to top,
			rgba(10, 8, 6, 0.88),
			rgba(10, 8, 6, 0.25) 55%,
			transparent 75%
		);
		color: var(--cover-text);
	}
	.logo {
		max-width: 60%;
		max-height: 44px;
		object-fit: contain;
		object-position: left bottom;
	}
	.t {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: var(--fs-lg);
		line-height: 1.15;
	}
	.m {
		font-size: var(--fs-xs);
		opacity: 0.9;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.bar {
		position: absolute;
		inset: auto 0 0 0;
		height: 4px;
		background: var(--progress-track);
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
	}
</style>
