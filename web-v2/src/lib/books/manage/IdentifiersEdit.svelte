<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { updateBook } from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import X from '@lucide/svelte/icons/x';
	import { EditorSheet, toasts } from '@koblibs/ui';
	import {
		identifierLabel,
		identifierPatch,
		identifierRows,
		KNOWN_KEYS,
		type IdentifierRow
	} from '../identifiers.js';

	let { book, onClose }: { book: Book; onClose: () => void } = $props();

	const uid = $props.id();
	const blank = (): IdentifierRow => ({ key: '', value: '' });
	const rows = $state(
		untrack(() => {
			const saved = identifierRows(book.identifiers);
			return saved.length ? saved : [blank()];
		})
	);

	async function save() {
		const identifiers = identifierPatch(book.identifiers ?? {}, rows);
		if (Object.keys(identifiers).length) {
			await updateBook(book.id, { identifiers });
			toasts.show('Identifiers saved');
		}
		onClose();
		await invalidateAll();
	}
</script>

<EditorSheet
	title="Identifiers of {book.title}"
	hint="Used to look the book up on each site."
	onSubmit={save}
	{onClose}
>
	<ul class="wide">
		{#each rows as r, i (r)}
			<li>
				{#if r.saved}
					<label for="{uid}-{i}">{identifierLabel(r.key)}</label>
				{:else}
					<input
						class="input"
						list="{uid}-keys"
						placeholder="Which one, like goodreads"
						aria-label="Name of the new identifier"
						autocapitalize="off"
						bind:value={r.key}
					/>
				{/if}
				<input
					id="{uid}-{i}"
					class="input"
					placeholder={r.saved ? undefined : 'Its id or number'}
					aria-label={r.saved ? undefined : 'Value of the new identifier'}
					autocapitalize="off"
					spellcheck="false"
					bind:value={r.value}
				/>
				<button
					type="button"
					class="icon-btn"
					aria-label="Remove {r.key ? identifierLabel(r.key) : 'this row'}"
					title="Remove"
					onclick={() => rows.splice(i, 1)}
				>
					<X size={18} />
				</button>
			</li>
		{/each}
	</ul>
	<datalist id="{uid}-keys">
		{#each KNOWN_KEYS as k (k)}<option value={k}>{identifierLabel(k)}</option>{/each}
	</datalist>
	<div class="wide">
		<button type="button" class="btn btn-quiet btn-sm" onclick={() => rows.push(blank())}>
			Add another
		</button>
	</div>
</EditorSheet>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	li {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) auto;
		gap: 12px;
		align-items: center;
	}
</style>
