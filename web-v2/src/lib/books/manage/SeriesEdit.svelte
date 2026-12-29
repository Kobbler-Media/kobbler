<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import X from '@lucide/svelte/icons/x';
	import type { Book } from '#lib/api/types.js';
	import { EditorSheet, toasts } from '@koblibs/ui';
	import {
		addRow,
		membershipsOf,
		removeRow,
		rowsOf,
		saveMemberships,
		setPrimary
	} from '../memberships.js';
	import SeriesPicker from './SeriesPicker.svelte';

	let { book, onClose }: { book: Book; onClose: () => void } = $props();

	const uid = $props.id();
	const before = untrack(() => membershipsOf(book));
	let rows = $state(rowsOf(before));

	async function save() {
		await saveMemberships(book.id, before, rows);
		toasts.show('Series saved');
		onClose();
		await invalidateAll();
	}
</script>

<EditorSheet
	title="Series of {book.title}"
	hint={rows.length > 1
		? 'The main series is the one shown under the title and used to group books.'
		: undefined}
	onSubmit={save}
	{onClose}
>
	<div class="wide list">
		{#each rows as r, i (r.id ?? r.name)}
			<div class="row">
				<span class="name">
					{r.name}{#if !r.id}<span class="muted new">New</span>{/if}
				</span>
				<input
					class="input num"
					inputmode="decimal"
					placeholder="No."
					aria-label="Number in {r.name}"
					bind:value={r.index}
				/>
				<button
					type="button"
					class="icon-btn"
					aria-label="Remove from {r.name}"
					onclick={() => (rows = removeRow(rows, i))}
				>
					<X size={18} />
				</button>
				{#if rows.length > 1}
					<label class="check main">
						<input
							type="radio"
							name="{uid}-main"
							checked={r.primary}
							onchange={() => (rows = setPrimary(rows, i))}
						/>
						Main series
					</label>
				{/if}
			</div>
		{:else}
			<p class="muted">Not part of a series.</p>
		{/each}
	</div>
	<div class="wide">
		<SeriesPicker listed={rows.map((r) => r.id)} onpick={(s) => (rows = addRow(rows, s))} />
	</div>
</EditorSheet>

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 84px auto;
		gap: 0 10px;
		align-items: center;
		padding: 10px 8px 10px 14px;
		border-radius: var(--r2);
		background: var(--elev2);
	}
	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.new {
		margin-left: 8px;
		font-weight: 500;
		font-size: var(--fs-sm);
	}
	.main {
		grid-column: 1 / -1;
		justify-self: start;
	}
	.main input {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
</style>
