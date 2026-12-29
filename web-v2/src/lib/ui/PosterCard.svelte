<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import BookmarkIcon from '@lucide/svelte/icons/bookmark';
	import Star from '@lucide/svelte/icons/star';
	import { ratingTone } from '#lib/media/rating.js';
	import Art from './Art.svelte';
	import CoverArt from './CoverArt.svelte';
	import type { Tile } from '#lib/media/tile.js';

	let {
		tile,
		badge = 'library',
		titles = 'always',
		ratio = '2 / 3',
		eager = false,
		covers = false,
		onfocusitem
	}: {
		tile: Tile;
		/** A library page marks only what is missing; Discover marks what you have or want. */
		badge?: 'library' | 'discover' | 'none';
		/** `hover` keeps the art clean until pointed at; touch screens always show the title. */
		titles?: 'always' | 'hover';
		ratio?: '2 / 3' | '1 / 1';
		/** On screen at first paint, so it loads ahead of the lazy ones. */
		eager?: boolean;
		/** Covers may be square (audiobooks): show those whole instead of cropping them. */
		covers?: boolean;
		onfocusitem?: (t: Tile) => void;
	} = $props();

	const marked = $derived(
		badge === 'discover'
			? tile.status
			: tile.status === 'wanted' && badge === 'library'
				? 'wanted'
				: undefined
	);
	const rated = $derived(tile.score && `rated ${tile.score.toFixed(1)} out of 10`);
</script>

<a
	class={['poster', { quiet: titles === 'hover' && !!tile.poster }]}
	href={tile.href}
	onpointerenter={() => onfocusitem?.(tile)}
	onfocus={() => onfocusitem?.(tile)}
	aria-label={[tile.title, tile.meta, tile.tag, rated].filter(Boolean).join(', ')}
>
	{#if covers}
		<CoverArt src={tile.poster} seed={tile.title} {eager} />
	{:else}
		<Art src={tile.poster} alt="" {ratio} seed={tile.title} {eager} />
	{/if}
	{#if tile.tag}<span class="tag">{tile.tag}</span>{:else if tile.score}<span class="tag score">
			<Star size={12} class={ratingTone(tile.score, 10) ?? ''} />{tile.score.toFixed(1)}
		</span>{/if}
	{#if marked}
		<span class="status" title={marked === 'library' ? 'In your library' : 'Wanted'}>
			{#if marked === 'library'}<Check size={14} strokeWidth={2.6} />{:else}<BookmarkIcon
					size={13}
					strokeWidth={2.4}
				/>{/if}
		</span>
	{/if}
	<span class="scrim">
		<span class="t">{tile.title}</span>
		{#if tile.meta}<span class="m">{tile.meta}</span>{/if}
	</span>
	{#if tile.progress}<span class="bar"><span style:width="{tile.progress}%"></span></span>{/if}
</a>

<style>
	.poster {
		position: relative;
		display: block;
		width: var(--card-w, var(--poster-min));
		flex: none;
		border-radius: var(--r2);
		overflow: hidden;
		scroll-snap-align: start;
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s;
	}
	.poster:hover,
	.poster:focus-visible {
		transform: translateY(-3px);
		box-shadow: var(--shadow-lift);
	}
	.poster:focus-visible {
		outline-offset: 3px;
	}
	.tag {
		position: absolute;
		top: 8px;
		left: 8px;
		padding: 2px 8px;
		border-radius: var(--pill);
		background: rgba(12, 10, 8, 0.72);
		color: var(--cover-text);
		font-size: var(--fs-xs);
		font-weight: 650;
	}
	.score {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.score :global(.high) {
		color: var(--ok);
	}
	.score :global(.mid) {
		color: var(--warn);
	}
	.score :global(.low) {
		color: var(--danger);
	}
	.status {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 24px;
		height: 24px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: rgba(12, 10, 8, 0.72);
		color: var(--cover-text);
	}
	.scrim {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-direction: column;
		padding: 28px 10px 10px;
		background: linear-gradient(to top, rgba(10, 8, 6, 0.9), rgba(10, 8, 6, 0.55) 60%, transparent);
		color: var(--cover-text);
		pointer-events: none;
	}
	@media (hover: hover) {
		.quiet .scrim {
			opacity: 0;
			transition: opacity 0.18s;
		}
		.quiet:hover .scrim,
		.quiet:focus-visible .scrim {
			opacity: 1;
		}
	}
	.t {
		font-weight: 650;
		font-size: var(--fs-sm);
		line-height: 1.2;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.m {
		font-size: var(--fs-xs);
		opacity: 0.85;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	@media (max-width: 699px) {
		.scrim {
			padding: 24px 8px 8px;
		}
		.t {
			font-size: 12px;
		}
		.m {
			font-size: 11px;
		}
		.tag {
			top: 6px;
			left: 6px;
			padding: 1px 7px;
			font-size: 11px;
		}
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
