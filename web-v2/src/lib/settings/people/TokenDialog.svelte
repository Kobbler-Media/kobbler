<script lang="ts">
	import { Modal, errorText } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { createIngestToken } from '#lib/api/ops.js';
	import CopyField from '#lib/settings/devices/CopyField.svelte';
	import { uploadAddress } from './people.js';

	let { onClose }: { onClose: () => void } = $props();

	let name = $state('');
	let busy = $state(false);
	let error = $state('');
	let token = $state('');

	async function create(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			token = (await createIngestToken(name.trim() || undefined)).token;
			await invalidateAll();
		} catch (err) {
			error = errorText(err, 'Could not make the token.');
		} finally {
			busy = false;
		}
	}
</script>

<Modal title={token ? 'Token ready' : 'New upload token'} {onClose} width="520px">
	{#if !token}
		<form id="token-form" class="form" onsubmit={create}>
			<p class="muted">
				Kobload, Calibre and scripts use a token to send finished downloads to kobbler.
			</p>
			<label class="field">
				<span>Name</span>
				<!-- svelte-ignore a11y_autofocus -->
				<input
					class="input"
					bind:value={name}
					placeholder="Kobload, Calibre, backup script"
					maxlength="80"
					autofocus
				/>
			</label>
			{#if error}<p class="err" role="alert">{error}</p>{/if}
		</form>
	{:else}
		<div class="form">
			<p class="muted">
				Copy these into the app that uploads. You can copy them again later from the token's menu.
			</p>
			<CopyField label="Token" value={token} id="new-token" />
			<CopyField
				label="Kobload upload address"
				value={uploadAddress(location.origin, token)}
				id="new-token-url"
			/>
		</div>
	{/if}
	{#snippet footer()}
		{#if !token}
			<button class="btn btn-quiet" type="button" onclick={onClose} disabled={busy}>Cancel</button>
			<button class="btn btn-primary" type="submit" form="token-form" disabled={busy}>
				{busy ? 'Making…' : 'Make token'}
			</button>
		{:else}
			<button class="btn btn-primary" type="button" onclick={onClose}>Done</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.field > span {
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
