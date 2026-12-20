<script lang="ts" generics="T extends { id: string }">
	import { tick, type Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';

	let { items, line }: { items: T[]; line: Snippet<[T]> } = $props();

	const CHUNK = 30;
	const LINE_GUESS = 68;
	const MARGIN = '1000px 0px';

	const chunks = $derived(
		Array.from({ length: Math.ceil(items.length / CHUNK) }, (_, i) =>
			items.slice(i * CHUNK, (i + 1) * CHUNK)
		)
	);
	const near = new SvelteSet<number>([0, 1]);
	const heights = new Map<number, number>();

	function watch(node: HTMLElement, index: number) {
		const seen = new IntersectionObserver(
			([e]) => {
				if (e.isIntersecting) near.add(index);
				else if (near.has(index)) {
					heights.set(index, node.offsetHeight);
					near.delete(index);
				}
			},
			{ rootMargin: MARGIN }
		);
		seen.observe(node);
		return { destroy: () => seen.disconnect() };
	}

	export async function reveal(id: string) {
		const i = items.findIndex((x) => x.id === id);
		if (i < 0) return;
		near.add(Math.floor(i / CHUNK));
		await tick();
		document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
	}
</script>

{#each chunks as chunk, i (i)}
	<div
		role="presentation"
		use:watch={i}
		style:height={near.has(i) ? undefined : `${heights.get(i) ?? chunk.length * LINE_GUESS}px`}
	>
		{#if near.has(i)}
			{#each chunk as x (x.id)}{@render line(x)}{/each}
		{/if}
	</div>
{/each}
