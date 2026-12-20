<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import EndTile from '#lib/ui/EndTile.svelte';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import Rail from '#lib/ui/Rail.svelte';
	import WideCard from '#lib/ui/WideCard.svelte';
	import { loadRails, noteRows, rowsToExpect, type RailKind, type RailRow } from './rails.js';

	/** Up next and Recently added for one section. Their space is held while they load, so the grid
	 *  below doesn't move when they arrive. */
	let {
		kind,
		covers = false,
		beside = false,
		children
	}: {
		kind: RailKind;
		covers?: boolean;
		/** Letters run down the right edge, so the rows stop short of them. */
		beside?: boolean;
		/** The heading for the list below, which needs one only under these rows. */
		children: Snippet;
	} = $props();

	// svelte-ignore state_referenced_locally
	const expected = rowsToExpect(kind);
	let rows = $state.raw<RailRow[] | null>(null);

	export async function refresh() {
		try {
			const r = await loadRails(kind);
			noteRows(kind, r);
			rows = r;
		} catch {
			rows ??= [];
		}
	}

	onMount(() => void refresh());
</script>

{#if rows ? rows.length : expected.length}
	<div class="rails" class:beside>
		{#if rows}
			{#each rows as row (row.key)}
				<Rail title={row.title}>
					{#each row.tiles as tile (tile.key)}
						{#if row.shape === 'wide'}<WideCard {tile} />{:else}<PosterCard
								{tile}
								{covers}
								badge="none"
							/>{/if}
					{/each}
					{#if row.seeAll}<EndTile href={row.seeAll} shape={row.shape} />{/if}
				</Rail>
			{/each}
		{:else}
			{#each expected as row (row.key)}
				<Rail title={row.title}>
					{#each { length: 12 } as _, i (i)}<span class="ghost {row.shape}"></span>{/each}
				</Rail>
			{/each}
		{/if}
	</div>
	{@render children()}
{/if}

<style>
	.rails {
		--gutter: clamp(16px, 3vw, 40px);
		--card-w: var(--poster-min);
		margin: -8px calc(-1 * var(--gutter)) 24px;
	}
	.beside {
		margin-right: calc(36px - var(--gutter));
	}
	.beside :global(.rail > header) {
		padding-right: 4px;
	}
	.ghost {
		flex: none;
		background: var(--elev1);
	}
	.ghost.poster {
		width: var(--card-w);
		aspect-ratio: 2 / 3;
		border-radius: var(--r2);
	}
	.ghost.wide {
		width: var(--wide-w, clamp(260px, 19vw, 440px));
		aspect-ratio: 16 / 9;
		border-radius: 12px;
	}
	@media (max-width: 699px) {
		.rails {
			margin-bottom: 16px;
		}
		.beside {
			margin-right: 8px;
		}
	}
</style>
