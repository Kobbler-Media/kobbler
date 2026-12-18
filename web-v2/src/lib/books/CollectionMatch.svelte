<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import CollectionSearch from './CollectionSearch.svelte';
	import type { Kind } from './collection.js';
	import { matchFromHit, type CollectionEntity, type Hit } from './collectionEdit.js';

	let { kind, entity, onClose }: { kind: Kind; entity: CollectionEntity; onClose: () => void } =
		$props();
	let busy = $state('');

	async function pick(h: Hit) {
		busy = h.key;
		try {
			const body = matchFromHit(h);
			if (h.kind === 'author') await api.applyAuthorMetadata(entity.id, body);
			else await api.applySeriesMetadata(entity.id, body);
			toasts.show(`Linked to ${h.name}. Fetching its books.`);
			onClose();
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not link that entry', e);
		} finally {
			busy = '';
		}
	}
</script>

<Modal title="Fix match" {onClose} width="640px" sheet>
	<p class="muted lead">
		Pick the right {kind === 'author' ? 'author' : 'series'}. kobbler links it, fills in the picture
		and details it is missing, and looks up the books it doesn't have yet.
	</p>
	<CollectionSearch {kind} initial={entity.name}>
		{#snippet action(h)}
			<button class="btn btn-quiet btn-sm" disabled={!!busy} onclick={() => pick(h)}>
				{busy === h.key ? 'Linking…' : 'Use this'}
			</button>
		{/snippet}
	</CollectionSearch>
</Modal>

<style>
	.lead {
		margin-bottom: 12px;
		font-size: var(--fs-sm);
	}
</style>
