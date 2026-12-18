<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import BookmarkIcon from '@lucide/svelte/icons/bookmark';
	import Art from './Art.svelte';
	import type { Tile } from '#lib/media/tile.js';

	let {
		tile,
		showStatus = true,
		onfocusitem
	}: { tile: Tile; showStatus?: boolean; onfocusitem?: (t: Tile) => void } = $props();
</script>

<a
	class="poster"
	href={tile.href}
	onpointerenter={() => onfocusitem?.(tile)}
	onfocus={() => onfocusitem?.(tile)}
	aria-label={[tile.title, tile.meta, tile.tag].filter(Boolean).join(', ')}
>
	<Art src={tile.poster} alt="" ratio="2 / 3" seed={tile.title} />
	{#if tile.tag}<span class="tag">{tile.tag}</span>{/if}
	{#if showStatus && tile.status}
		<span class="status" title={tile.status === 'library' ? 'In your library' : 'Wanted'}>
			{#if tile.status === 'library'}<Check size={14} strokeWidth={2.6} />{:else}<BookmarkIcon
					size={13}
					strokeWidth={2.4}
				/>{/if}
		</span>
	{/if}
	<span class="scrim">
		{#if !tile.poster || tile.meta}<span class="t">{tile.title}</span>{/if}
		{#if tile.meta}<span class="m">{tile.meta}</span>{/if}
	</span>
	{#if tile.progress}<span class="bar"><span style:width="{tile.progress}%"></span></span>{/if}
</a>

<style>
	.poster {
		position: relative;
		display: block;
		width: var(--card-w, clamp(128px, 8.5vw + 40px, 230px));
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
	.scrim:empty {
		display: none;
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
