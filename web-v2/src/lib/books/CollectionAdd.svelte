<script lang="ts">
	import { goto } from '$app/navigation';
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import { route } from '#lib/shell/link.js';
	import CollectionSearch from './CollectionSearch.svelte';
	import CollectionEdit from './CollectionEdit.svelte';
	import { OPS, type Kind } from './collection.js';
	import { createFromHit, type Hit } from './collectionEdit.js';

	let { kind, onClose }: { kind: Kind; onClose: () => void } = $props();

	const ops = $derived(OPS[kind]);
	let mode = $state<string>();
	let manual = $state(false);
	let busy = $state('');

	async function add(h: Hit) {
		busy = h.key;
		try {
			const body = createFromHit(h, mode ?? ops.defaultMode);
			const { id } =
				kind === 'author' ? await api.createAuthor(body) : await api.createSeries(body);
			toasts.show(`Added ${h.name}`);
			onClose();
			await goto(
				kind === 'author' ? route('/authors/[id]', { id }) : route('/series/[id]', { id })
			);
		} catch (e) {
			toasts.error(`Could not add ${h.name}`, e);
		} finally {
			busy = '';
		}
	}
</script>

{#if manual}
	<CollectionEdit {kind} {onClose} />
{:else}
	<Modal title={kind === 'author' ? 'Add an author' : 'Add a series'} {onClose} width="640px" sheet>
		<CollectionSearch {kind}>
			{#snippet action(h)}
				<button class="btn btn-quiet btn-sm" disabled={!!busy} onclick={() => add(h)}>
					{busy === h.key ? 'Adding…' : 'Add'}
				</button>
			{/snippet}
		</CollectionSearch>
		<label class="want">
			<span>{ops.wantTitle}</span>
			<select
				class="select"
				value={mode ?? ops.defaultMode}
				onchange={(e) => (mode = e.currentTarget.value)}
			>
				{#each ops.modes as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
			</select>
		</label>
		<p class="muted alt">
			Not listed? <button class="link" onclick={() => (manual = true)}>Add it by hand</button>
		</p>
	</Modal>
{/if}

<style>
	.want {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: var(--hit);
		margin-top: 12px;
	}
	.want .select {
		width: auto;
	}
	.alt {
		font-size: var(--fs-sm);
	}
	.link {
		color: var(--action);
		font-weight: 600;
		text-decoration: underline;
		min-height: var(--hit);
	}
</style>
