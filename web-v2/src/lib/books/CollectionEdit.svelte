<script lang="ts">
	import { untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import { route } from '#lib/shell/link.js';
	import Art from '#lib/ui/Art.svelte';
	import type { Kind } from './collection.js';
	import { collectionForm, collectionPatch, type CollectionEntity } from './collectionEdit.js';

	/** No entity: create a new one by hand. */
	let { kind, entity, onClose }: { kind: Kind; entity?: CollectionEntity; onClose: () => void } =
		$props();

	const blank: CollectionEntity = { id: '', name: '' };
	const f = $state(untrack(() => collectionForm(kind, entity ?? blank)));
	const noun = $derived(kind === 'author' ? 'author' : 'series');

	async function save() {
		if (!f.name.trim()) throw new Error(`The ${noun} needs a name.`);
		const patch = collectionPatch(kind, f, entity ?? blank);
		if (entity) {
			if (patch) {
				if (kind === 'author') await api.updateAuthor(entity.id, patch);
				else await api.updateSeries(entity.id, patch);
				toasts.show('Details saved');
			}
			onClose();
			await invalidateAll();
			return;
		}
		if (!patch) throw new Error(`Check the number of books.`);
		const body = { ...patch, name: f.name.trim() };
		const { id } = kind === 'author' ? await api.createAuthor(body) : await api.createSeries(body);
		toasts.show(`Added ${body.name}`);
		onClose();
		await goto(kind === 'author' ? route('/authors/[id]', { id }) : route('/series/[id]', { id }));
	}
</script>

<EditorSheet
	title={entity ? `Edit ${entity.name}` : kind === 'author' ? 'New author' : 'New series'}
	submitLabel={entity ? 'Save' : `Add ${noun}`}
	busyLabel={entity ? 'Saving…' : 'Adding…'}
	hint={entity ? 'A field left empty keeps its current value.' : undefined}
	onSubmit={save}
	{onClose}
>
	{#snippet art()}
		<div class={['pic', { round: kind === 'author' }]}>
			<Art
				src={f.image.trim() || null}
				ratio={kind === 'author' ? '1 / 1' : '2 / 3'}
				seed={f.name || noun}
			/>
		</div>
	{/snippet}
	<label class="wide">Name<input class="input" bind:value={f.name} required /></label>
	<label class="wide">
		Picture address<input class="input" type="url" bind:value={f.image} placeholder="https://…" />
	</label>
	{#if kind === 'series'}
		<label>
			Books in the series<input class="input" bind:value={f.total} inputmode="numeric" />
		</label>
	{/if}
	<label class="wide">
		{kind === 'author' ? 'Biography' : 'Description'}<textarea
			class="input"
			rows="6"
			bind:value={f.about}></textarea>
	</label>
</EditorSheet>

<style>
	.pic {
		border-radius: var(--r2);
		overflow: hidden;
		background: var(--elev2);
	}
	.pic.round {
		border-radius: 50%;
	}
</style>
