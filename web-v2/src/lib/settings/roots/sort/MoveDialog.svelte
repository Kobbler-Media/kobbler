<script lang="ts">
	import { Modal, errorText } from '@koblibs/ui';
	import Folder from '@lucide/svelte/icons/folder';
	import { plural } from '../detail/labels.js';

	let {
		count,
		rootPath,
		folders,
		onclose,
		onmove
	}: {
		count: number;
		rootPath: string;
		/** Folders already in use, to pick from. */
		folders: string[];
		onclose: () => void;
		onmove: (directory: string) => Promise<void>;
	} = $props();

	let to = $state('');
	let busy = $state(false);
	let error = $state('');

	const clean = $derived(to.trim().replace(/^\/+|\/+$/g, ''));
	const shown = $derived(
		folders.filter((f) => f.toLowerCase().includes(clean.toLowerCase()) && f !== clean).slice(0, 60)
	);

	async function move(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			await onmove(clean);
		} catch (err) {
			error = errorText(err, 'Could not move the files.');
			busy = false;
		}
	}
</script>

<Modal title="Move {plural(count, 'file')}" onClose={() => !busy && onclose()} width="560px" sheet>
	<form id="move-files" onsubmit={move}>
		<label>
			<span>Folder in {rootPath}</span>
			<input
				class="input"
				bind:value={to}
				placeholder="New or existing folder"
				autocomplete="off"
			/>
		</label>
		<p class="muted small">
			Files go to <code>{rootPath.replace(/\/$/, '')}/{clean}</code>. A folder that does not exist
			is made. Nothing is overwritten.
		</p>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</form>
	<ul>
		{#each shown as f (f)}
			<li>
				<button type="button" onclick={() => (to = f)}>
					<Folder size={18} aria-hidden="true" />{f}
				</button>
			</li>
		{/each}
	</ul>
	{#snippet footer()}
		<button type="button" class="btn btn-quiet" disabled={busy} onclick={onclose}>Cancel</button>
		<button class="btn btn-primary" form="move-files" disabled={busy}>
			{busy ? 'Moving…' : clean ? 'Move' : 'Move to the top'}
		</button>
	{/snippet}
</Modal>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding-top: 4px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-weight: 600;
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	.small {
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
	.err {
		color: var(--err);
	}
	ul {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
	}
	li button {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: var(--hit);
		padding: 4px 8px;
		border-radius: var(--r2);
		text-align: left;
		overflow-wrap: anywhere;
		color: var(--text-md);
	}
	li button:hover {
		background: var(--elev2);
	}
	li button :global(svg) {
		flex: none;
		color: var(--text-lo);
	}
</style>
