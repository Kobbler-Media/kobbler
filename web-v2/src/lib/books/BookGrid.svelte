<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import type { Book } from '#lib/api/types.js';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import Art from '#lib/ui/Art.svelte';
	import { bookTile } from './tiles.js';

	let {
		books,
		meta = 'author',
		showStatus = true,
		selecting = false,
		selected = new Set<string>(),
		onToggle
	}: {
		books: Book[];
		meta?: 'author' | 'series';
		showStatus?: boolean;
		selecting?: boolean;
		selected?: Set<string>;
		onToggle?: (id: string, e: MouseEvent) => void;
	} = $props();
</script>

<ul class="grid">
	{#each books as b (b.id)}
		{@const tile = bookTile(b, meta)}
		<li>
			{#if selecting}
				<button
					class="pick"
					aria-pressed={selected.has(b.id)}
					aria-label="Select {b.title}"
					onclick={(e) => onToggle?.(b.id, e)}
				>
					<Art src={tile.poster} alt="" ratio="2 / 3" seed={tile.title} />
					<span class="scrim">
						<span class="t">{tile.title}</span>{#if tile.meta}<span class="m">
								{tile.meta}
							</span>{/if}
					</span>
					<span class="box">
						{#if selected.has(b.id)}<Check size={16} strokeWidth={3} />{/if}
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
		grid-template-columns: repeat(auto-fill, minmax(clamp(128px, 8.5vw + 40px, 210px), 1fr));
		gap: clamp(12px, 1.4vw, 22px);
		--card-w: 100%;
	}
	@media (max-width: 500px) {
		.grid {
			grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
			gap: 10px;
		}
	}
	.pick {
		position: relative;
		display: block;
		width: 100%;
		border-radius: var(--r2);
		overflow: hidden;
		text-align: left;
		outline-offset: 3px;
	}
	.pick[aria-pressed='true'] {
		outline: 3px solid var(--action);
	}
	.pick[aria-pressed='true'] :global(.art) {
		opacity: 0.7;
	}
	.scrim {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-direction: column;
		padding: 28px 10px 10px;
		background: linear-gradient(to top, rgba(10, 8, 6, 0.9), rgba(10, 8, 6, 0.55) 60%, transparent);
		color: var(--cover-text);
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
	.box {
		position: absolute;
		top: 8px;
		right: 8px;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		border: 2px solid var(--cover-text);
		background: rgba(12, 10, 8, 0.55);
		color: var(--on-action);
	}
	.pick[aria-pressed='true'] .box {
		background: var(--action);
		border-color: var(--action);
	}
</style>
