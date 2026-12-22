<script lang="ts" generics="T extends { id: string }">
	import { flushSync, onMount, untrack, type Snippet } from 'svelte';
	import type { EndlessList } from './endless.svelte.js';
	import {
		itemsInRows,
		lead,
		placeAt,
		rowCount,
		topFor,
		visibleRows,
		type Grid,
		type Place
	} from './window.js';

	/** A poster grid over an EndlessList: draws only the rows near the screen, asks for more at
	 *  either end, and keeps what's on screen still while rows arrive above it. */
	let {
		list,
		label,
		cell,
		settled = () => true,
		onview
	}: {
		list: EndlessList<T>;
		label: string;
		cell: Snippet<[T]>;
		/** False until the page has gone back to where it was; nothing more loads before then. */
		settled?: () => boolean;
		/** The title at the top of the view changed. */
		onview?: (item: T | null) => void;
	} = $props();

	const OVERSCAN = 3;
	const GHOST_ROWS = 2;
	/** How many screens of titles to keep ready past each edge. */
	const AHEAD = 3;

	let ul = $state<HTMLUListElement>();
	let grid = $state.raw<Grid>({ cols: 1, rowH: 0 });
	let gap = $state(0);
	let rows = $state.raw<[number, number]>([0, 0]);

	const items = $derived(list.slice.items);
	const base = $derived(list.slice.base);
	const skip = $derived(lead(base, grid.cols));
	const ghosts = $derived.by(() => {
		if (!list.slice.next || list.failed === 'after') return 0;
		const over = (items.length + skip) % grid.cols;
		return (over ? grid.cols - over : 0) + GHOST_ROWS * grid.cols;
	});
	const count = $derived(items.length + ghosts);
	const total = $derived(rowCount(count, base, grid.cols));
	const drawn = $derived(itemsInRows(rows[0], rows[1], count, base, grid.cols));
	const height = $derived(total ? total * grid.rowH - gap : 0);

	/** How far the view has gone past the top of the grid. */
	const above = () => -(ul?.getBoundingClientRect().top ?? 0);
	const ids = () => list.slice.items.map((x) => x.id);

	/** The rows are here but the view isn't there yet, so where it stands means nothing. */
	let moving = false;
	let seen: T | null | undefined;
	function look() {
		if (!ul || !grid.rowH) return;
		const top = above();
		const next = visibleRows(top, innerHeight, total, grid.rowH, OVERSCAN);
		if (next[0] !== rows[0] || next[1] !== rows[1]) rows = next;

		const row = Math.max(0, Math.floor((top + grid.rowH / 2) / grid.rowH));
		const [at] = itemsInRows(row, row + 1, items.length, base, grid.cols);
		const item = items[at] ?? null;
		if (item !== seen) onview?.((seen = item));

		if (moving || !settled()) return;
		const margin = AHEAD * innerHeight;
		const loaded = rowCount(items.length, base, grid.cols) * grid.rowH;
		if (list.failed) return;
		if (list.slice.prev && scrollY < 4) void list.home();
		else if (list.slice.prev && top < margin) void list.before();
		if (list.slice.next && top + innerHeight + margin > loaded) void list.after();
	}

	function hold(place: Place | null) {
		const to = place && topFor(place, ids(), base, grid);
		flushSync(look);
		if (to !== null && Math.abs(to - above()) > 0.5) {
			scrollBy({ top: to - above(), behavior: 'instant' });
			flushSync(look);
		}
	}

	function commit(apply: () => void) {
		const top = above();
		const keep = top > 0 || list.slice.prev ? placeAt(top, ids(), base, grid) : null;
		flushSync(apply);
		hold(keep);
	}

	function measure() {
		if (!ul) return;
		const css = getComputedStyle(ul);
		const tracks = css.gridTemplateColumns.split(' ');
		const g = parseFloat(css.rowGap) || 0;
		const rowH = parseFloat(tracks[0]) * 1.5 + g;
		if (!(rowH > 0) || (tracks.length === grid.cols && rowH === grid.rowH)) return;
		const keep = grid.rowH && above() > 0 ? placeAt(above(), ids(), base, grid) : null;
		flushSync(() => {
			gap = g;
			grid = { cols: tracks.length, rowH };
		});
		hold(keep);
	}

	/** The title at the top of the view; null while the view is above the grid. */
	export function place(): Place | null {
		return above() > 0 && grid.rowH ? placeAt(above(), ids(), base, grid) : null;
	}

	/** Scrolls so the title's row is `y` pixels below the top of the view. */
	export function reveal(id: string, y: number): boolean {
		const to = topFor({ id, y }, ids(), base, grid);
		if (to === null) return false;
		flushSync();
		scrollBy({ top: to - above(), behavior: 'instant' });
		flushSync(look);
		return true;
	}

	/** Loads the titles around one that isn't here yet and scrolls to it. */
	export async function bring(id: string, y: number) {
		moving = true;
		try {
			await list.around(id, grid.cols * 6);
			reveal(id, y);
		} finally {
			moving = false;
			look();
		}
	}

	onMount(() => {
		list.commit = commit;
		measure();
		const ro = new ResizeObserver(measure);
		ro.observe(ul!);
		return () => {
			ro.disconnect();
			list.commit = (apply) => apply();
		};
	});

	$effect(() => {
		void list.slice;
		void list.failed;
		untrack(look);
	});
</script>

<svelte:window onscroll={look} onresize={look} />

<ul
	bind:this={ul}
	class="poster-grid"
	aria-label={label}
	aria-busy={ghosts > 0 && items.length === 0}
	style:height="{height}px"
	style:padding-top="{rows[0] * grid.rowH}px"
	style:grid-auto-rows="{Math.max(0, grid.rowH - gap)}px"
>
	{#each { length: drawn[1] - drawn[0] } as _, n (items[drawn[0] + n]?.id ?? `ghost${n}`)}
		{const i = $derived(drawn[0] + n)}
		<li style:grid-column-start={i === 0 && skip ? skip + 1 : undefined}>
			{#if items[i]}{@render cell(items[i])}{:else}<span class="ghost"></span>{/if}
		</li>
	{/each}
</ul>

{#if list.failed}
	<div class="failed" role="alert">
		<p class="muted">Could not load more.</p>
		<button
			class="btn btn-quiet btn-sm"
			onclick={() => void (list.failed === 'before' ? list.before() : list.after())}
		>
			Try again
		</button>
	</div>
{/if}

<style>
	ul {
		box-sizing: border-box;
		align-content: start;
		/* The grid keeps its own place; the browser's anchoring would move it twice. */
		overflow-anchor: none;
	}
	li {
		min-width: 0;
	}
	.ghost {
		display: block;
		aspect-ratio: 2 / 3;
		border-radius: var(--r2);
		background: var(--elev1);
	}
	.failed {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 24px 0;
	}
</style>
