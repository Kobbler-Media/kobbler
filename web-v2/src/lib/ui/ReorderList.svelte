<script lang="ts" generics="T extends { id: string }">
	import { tick, type Snippet } from 'svelte';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import GripVertical from '@lucide/svelte/icons/grip-vertical';

	let {
		items,
		name,
		onmove,
		editing = true,
		row,
		after
	}: {
		items: readonly T[];
		/** What a row is called when it moves. */
		name: (item: T) => string;
		onmove: (from: number, to: number) => void;
		/** Off shows the same rows without a way to move them. */
		editing?: boolean;
		row: Snippet<[T]>;
		after?: Snippet<[T]>;
	} = $props();

	let dragging = $state<number | null>(null);
	let over = $state<number | null>(null);
	let said = $state('');
	let list = $state<HTMLUListElement>();

	async function move(from: number, to: number, focus?: 'up' | 'down') {
		if (to < 0 || to >= items.length || from === to) return;
		const item = items[from];
		said = `${name(item)}, ${to + 1} of ${items.length}`;
		onmove(from, to);
		if (!focus) return;
		await tick();
		const el = list?.querySelector<HTMLElement>(`[data-id="${CSS.escape(item.id)}"]`);
		const btn =
			el?.querySelector<HTMLButtonElement>(`[data-move="${focus}"]:not(:disabled)`) ??
			el?.querySelector<HTMLButtonElement>('[data-move]:not(:disabled)');
		btn?.focus();
	}

	function drop(to: number) {
		if (dragging !== null) void move(dragging, to);
		dragging = over = null;
	}
</script>

<ul class={{ editing }} bind:this={list}>
	{#each items as item, i (item.id)}
		<li
			data-id={item.id}
			class={{ dragging: dragging === i, over: over === i && dragging !== i }}
			draggable={editing ? 'true' : undefined}
			ondragstart={(e) => {
				dragging = i;
				e.dataTransfer?.setData('text/plain', item.id);
			}}
			ondragover={(e) => {
				if (dragging === null) return;
				e.preventDefault();
				over = i;
			}}
			ondrop={(e) => {
				e.preventDefault();
				drop(i);
			}}
			ondragend={() => (dragging = over = null)}
		>
			{#if editing}<span class="grip" aria-hidden="true"><GripVertical size={18} /></span>{/if}
			{@render row(item)}
			{#if editing}
				<button
					class="icon-btn"
					data-move="up"
					aria-label="Move {name(item)} up"
					disabled={i === 0}
					onclick={() => move(i, i - 1, 'up')}
				>
					<ArrowUp size={18} />
				</button>
				<button
					class="icon-btn"
					data-move="down"
					aria-label="Move {name(item)} down"
					disabled={i === items.length - 1}
					onclick={() => move(i, i + 1, 'down')}
				>
					<ArrowDown size={18} />
				</button>
			{/if}
			{@render after?.(item)}
		</li>
	{/each}
</ul>
<p class="sr-only" aria-live="polite">{said}</p>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	ul.editing {
		gap: 2px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		border-radius: var(--r2);
	}
	.editing li {
		padding-left: 4px;
		background: var(--elev2);
	}
	li.dragging {
		opacity: 0.5;
	}
	li.over {
		box-shadow: inset 0 2px 0 var(--action);
	}
	.grip {
		display: inline-grid;
		color: var(--text-lo);
		cursor: grab;
	}
</style>
