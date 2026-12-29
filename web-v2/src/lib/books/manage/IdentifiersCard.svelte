<script lang="ts">
	import type { Book } from '#lib/api/types.js';
	import { ManageCard } from '@koblibs/ui';
	import { identifierLabel } from '../identifiers.js';
	import IdentifiersEdit from './IdentifiersEdit.svelte';

	let { book }: { book: Book } = $props();

	let editing = $state(false);
	const ids = $derived(Object.entries(book.identifiers ?? {}));
</script>

<ManageCard title="Identifiers">
	{#if ids.length}
		<dl>
			{#each ids as [k, v] (k)}
				<dt>{identifierLabel(k)}</dt>
				<dd>{v}</dd>
			{/each}
		</dl>
	{:else}
		<p class="muted small">None yet. Fix match adds them, or type in an ISBN or a site's own id.</p>
	{/if}
	<div>
		<button class="btn btn-quiet btn-sm" onclick={() => (editing = true)}>
			{ids.length ? 'Edit identifiers…' : 'Add identifiers…'}
		</button>
	</div>
</ManageCard>

{#if editing}<IdentifiersEdit {book} onClose={() => (editing = false)} />{/if}

<style>
	dl {
		display: grid;
		grid-template-columns: max-content minmax(0, 1fr);
		gap: 4px 16px;
		margin: 0;
		font-size: var(--fs-sm);
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
	.small {
		font-size: var(--fs-sm);
	}
</style>
