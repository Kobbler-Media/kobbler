<script lang="ts">
	import type { ShelfSummary } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { route } from '#lib/shell/link.js';
	import { plural } from './collection.js';

	let { shelf }: { shelf: ShelfSummary } = $props();
	const covers = $derived(shelf.cover_urls.slice(0, 3));
</script>

<a
	class="card"
	href={route('/shelves/[id]', { id: shelf.id })}
	aria-label="{shelf.name}, {plural(shelf.book_count, 'book')}"
>
	<span class="stack" data-n={covers.length}>
		{#each covers as c, i (c)}
			<span class="c" style:--i={i}>
				<Art src={c} alt="" ratio="2 / 3" seed={shelf.name + i} />
			</span>
		{:else}
			<span class="c" style:--i={0}><Art alt="" ratio="2 / 3" seed={shelf.name} /></span>
		{/each}
	</span>
	<span class="scrim">
		<span class="t">{shelf.name}</span>
		<span class="m">{plural(shelf.book_count, 'book')}</span>
	</span>
</a>

<style>
	.card {
		position: relative;
		display: block;
		aspect-ratio: 2 / 3;
		border-radius: var(--r2);
		overflow: hidden;
		background: var(--elev1);
		transition:
			transform 0.2s var(--ease),
			box-shadow 0.2s;
	}
	.card:hover,
	.card:focus-visible {
		transform: translateY(-3px);
		box-shadow: var(--shadow-lift);
	}
	.stack {
		position: absolute;
		inset: 14px 14px 64px;
		display: flex;
		justify-content: center;
		align-items: center;
	}
	.c {
		flex: none;
		width: 62%;
		border-radius: var(--r1);
		overflow: hidden;
		box-shadow: var(--shadow-lift);
		margin-left: calc(min(var(--i), 1) * -46%);
		transform: rotate(calc((var(--i) - 1) * 6deg));
	}
	.stack[data-n='0'] .c,
	.stack[data-n='1'] .c {
		transform: none;
	}
	.scrim {
		position: absolute;
		inset: auto 0 0 0;
		display: flex;
		flex-direction: column;
		padding: 28px 10px 10px;
		background: linear-gradient(to top, rgba(10, 8, 6, 0.92), rgba(10, 8, 6, 0.6) 60%, transparent);
		color: var(--cover-text);
	}
	.t {
		font-weight: 650;
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.m {
		font-size: var(--fs-xs);
		opacity: 0.85;
	}
</style>
