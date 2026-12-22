<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import { list } from '#lib/media/fields.js';

	let {
		id,
		value,
		array = false,
		noun,
		placeholder = 'Type to add',
		suggest,
		onchange
	}: {
		id: string;
		/** Comma separated, or an array when entries may hold commas. */
		value: string | string[];
		array?: boolean;
		/** "genre", "title", "author": used in "Add … as a new genre". */
		noun: string;
		placeholder?: string;
		suggest?: () => Promise<{ name: string; sub: string }[]>;
		onchange: (v: string | string[]) => void;
	} = $props();

	const items = $derived(Array.isArray(value) ? value : list(value));
	let typed = $state('');
	let focused = $state(false);
	let pool = $state<{ name: string; sub: string }[] | null>(null);
	let active = $state(0);

	const q = $derived(typed.trim().toLowerCase());
	const have = $derived(new Set(items.map((i) => i.toLowerCase())));
	const matches = $derived(
		q && pool
			? pool
					.filter((g) => g.name.toLowerCase().includes(q) && !have.has(g.name.toLowerCase()))
					.slice(0, 6)
			: []
	);
	const offerNew = $derived(
		!!q && !have.has(q) && !matches.some((m) => m.name.toLowerCase() === q)
	);
	const open = $derived(focused && (matches.length > 0 || offerNew));

	function emit(next: string[]) {
		onchange(array ? next : next.join(', '));
	}
	function add(name: string) {
		const n = name.trim();
		if (n && !have.has(n.toLowerCase())) emit([...items, n]);
		typed = '';
		active = 0;
	}
	function remove(i: number) {
		emit(items.filter((_, j) => j !== i));
	}
	async function load() {
		focused = true;
		if (pool || !suggest) return;
		pool = [];
		pool = await suggest().catch(() => []);
	}
	function onKeydown(e: KeyboardEvent) {
		const n = matches.length + (offerNew ? 1 : 0);
		if (e.key === 'Enter' || (e.key === ',' && !array)) {
			if (!q) return;
			e.preventDefault();
			add(active < matches.length ? matches[active].name : typed);
		} else if (e.key === 'Backspace' && !typed && items.length) {
			remove(items.length - 1);
		} else if (e.key === 'ArrowDown' && n) {
			e.preventDefault();
			active = (active + 1) % n;
		} else if (e.key === 'ArrowUp' && n) {
			e.preventDefault();
			active = (active - 1 + n) % n;
		} else if (e.key === 'Escape' && open) {
			e.stopPropagation();
			typed = '';
		}
	}
</script>

<div class="wrap">
	<div class={['box', { focused }]}>
		{#each items as item, i (item + i)}
			<span class="chip">
				{item}<button type="button" aria-label="Remove {item}" onclick={() => remove(i)}>
					<X size={14} strokeWidth={2.4} />
				</button>
			</span>
		{/each}
		<input
			{id}
			bind:value={typed}
			{placeholder}
			role="combobox"
			aria-expanded={open}
			aria-controls="{id}-list"
			aria-autocomplete="list"
			autocomplete="off"
			onfocus={load}
			onblur={() => {
				focused = false;
				if (q && array) add(typed);
			}}
			onkeydown={onKeydown}
			oninput={() => (active = 0)}
		/>
	</div>
	{#if open}
		<div class="list" id="{id}-list" role="listbox">
			{#each matches as m, i (m.name)}
				<button
					type="button"
					role="option"
					aria-selected={i === active}
					class={{ on: i === active }}
					onmousedown={(e) => e.preventDefault()}
					onclick={() => add(m.name)}
				>
					<span class="name">{m.name}</span><span class="sub">{m.sub}</span>
				</button>
			{/each}
			{#if offerNew}
				<button
					type="button"
					role="option"
					aria-selected={active === matches.length}
					class={['new', { on: active === matches.length }]}
					onmousedown={(e) => e.preventDefault()}
					onclick={() => add(typed)}
				>
					Add "{typed.trim()}" as a new {noun}
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.wrap {
		position: relative;
	}
	.box {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
		min-height: var(--hit);
		padding: 5px 8px;
		border-radius: var(--r2);
		border: 1px solid var(--line);
		background: var(--elev1);
	}
	.box.focused {
		border-color: var(--action);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		height: 32px;
		padding: 0 2px 0 12px;
		border-radius: var(--pill);
		background: var(--elev3);
		color: var(--text-hi);
		font-size: var(--fs-sm);
		font-weight: 500;
	}
	.chip button {
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: 50%;
		color: var(--text-md);
	}
	.chip button:hover {
		background: var(--elev2);
		color: var(--text-hi);
	}
	input {
		flex: 1 1 120px;
		min-width: 120px;
		height: 32px;
		border: 0;
		background: transparent;
		color: var(--text-hi);
		font: inherit;
		font-size: var(--fs-md);
		padding: 0 6px;
		outline: none;
	}
	.list {
		position: absolute;
		z-index: var(--z-menu);
		top: calc(100% + 6px);
		left: 0;
		width: min(360px, 100%);
		padding: 6px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line);
		box-shadow: var(--shadow-lift);
		display: flex;
		flex-direction: column;
	}
	.list button {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 10px;
		min-height: 44px;
		padding: 0 10px;
		border-radius: var(--r2);
		text-align: left;
		color: var(--text-hi);
	}
	.list button.on,
	.list button:hover {
		background: var(--elev2);
	}
	.name {
		font-weight: 600;
	}
	.sub {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.list button.new {
		color: var(--action);
		font-weight: 600;
	}
</style>
