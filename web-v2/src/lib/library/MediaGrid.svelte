<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import Art from '#lib/ui/Art.svelte';
	import type { Tile } from '#lib/media/tile.js';

	let {
		tiles,
		showStatus = true,
		selecting = false,
		selected = new Set<string>(),
		ontoggle
	}: {
		tiles: Tile[];
		showStatus?: boolean;
		selecting?: boolean;
		selected?: ReadonlySet<string>;
		ontoggle?: (key: string, shift: boolean) => void;
	} = $props();
</script>

<ul class="grid">
	{#each tiles as tile (tile.key)}
		<li data-key={tile.key}>
			{#if selecting}
				<button
					class="pick"
					class:on={selected.has(tile.key)}
					aria-pressed={selected.has(tile.key)}
					aria-label={tile.title}
					onclick={(e) => ontoggle?.(tile.key, e.shiftKey)}
				>
					<Art src={tile.poster} alt="" ratio="2 / 3" seed={tile.title} />
					<span class="box">
						{#if selected.has(tile.key)}<Check size={16} strokeWidth={3} />{/if}
					</span>
					<span class="scrim">
						<span class="t">{tile.title}</span>
						{#if tile.meta}<span class="m">{tile.meta}</span>{/if}
					</span>
				</button>
			{:else}
				<PosterCard {tile} {showStatus} />
			{/if}
		</li>
	{/each}
</ul>

<style>
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(108px, 10vw, 200px), 1fr));
		gap: clamp(12px, 1.4vw, 20px);
		--card-w: 100%;
	}
	.pick {
		position: relative;
		display: block;
		width: 100%;
		border-radius: var(--r2);
		overflow: hidden;
		outline: 3px solid transparent;
		outline-offset: -3px;
	}
	.pick.on {
		outline-color: var(--action);
	}
	.pick:not(.on) :global(.art) {
		opacity: 0.7;
	}
	.box {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		border: 2px solid var(--cover-text);
		background: rgba(12, 10, 8, 0.6);
		color: var(--on-action);
	}
	.on .box {
		background: var(--action);
		border-color: var(--action);
	}
	.scrim {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-direction: column;
		padding: 28px 10px 10px;
		text-align: left;
		background: linear-gradient(to top, rgba(10, 8, 6, 0.9), transparent);
		color: var(--cover-text);
	}
	.t {
		font-weight: 650;
		font-size: var(--fs-sm);
	}
	.m {
		font-size: var(--fs-xs);
		opacity: 0.85;
	}
</style>
