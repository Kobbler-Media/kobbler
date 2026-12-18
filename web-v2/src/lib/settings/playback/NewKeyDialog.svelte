<script lang="ts">
	import { Modal, copyText, errorText } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { createStremioKey } from '#lib/api/discover.js';
	import { addonUrl } from './stremio.js';

	let { onClose }: { onClose: () => void } = $props();

	let name = $state('Stremio');
	let busy = $state(false);
	let error = $state('');
	let url = $state('');

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const key = await createStremioKey(name.trim());
			url = addonUrl(location.origin, key.api_key);
			await invalidateAll();
		} catch (err) {
			error = errorText(err, 'Could not create the key.');
		} finally {
			busy = false;
		}
	}
</script>

<Modal title={url ? 'Your addon address' : 'New addon key'} {onClose} width="480px">
	{#if url}
		<div class="form">
			<p>
				Add this address in Stremio under Settings, Addons. Anyone with it can stream from this
				server, so keep it private.
			</p>
			<input
				class="input"
				readonly
				value={url}
				aria-label="Addon address"
				onfocus={(e) => e.currentTarget.select()}
			/>
		</div>
	{:else}
		<form id="stremio-key" class="form" onsubmit={submit}>
			<label>Name<input class="input" required maxlength="80" bind:value={name} /></label>
			<p class="muted small">So you can tell keys apart, for example the device that uses it.</p>
			{#if error}<p class="err" role="alert">{error}</p>{/if}
		</form>
	{/if}
	{#snippet footer()}
		{#if url}
			<button
				type="button"
				class="btn btn-quiet"
				onclick={() => copyText(url, 'Addon address copied')}
			>
				Copy
			</button>
			<button type="button" class="btn btn-primary" onclick={onClose}>Done</button>
		{:else}
			<button type="button" class="btn btn-quiet" onclick={onClose} disabled={busy}>Cancel</button>
			<button
				type="submit"
				form="stremio-key"
				class="btn btn-primary"
				disabled={busy || !name.trim()}
			>
				{busy ? 'Creating…' : 'Create key'}
			</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.form {
		display: grid;
		gap: 14px;
	}
	label {
		display: grid;
		gap: 6px;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.small {
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
	}
	.input {
		width: 100%;
		min-width: 0;
	}
</style>
