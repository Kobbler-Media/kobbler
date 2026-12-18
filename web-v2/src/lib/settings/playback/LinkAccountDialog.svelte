<script lang="ts">
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { linkStremioAccount } from '#lib/api/discover.js';

	let { onClose }: { onClose: () => void } = $props();

	let email = $state('');
	let password = $state('');
	let busy = $state(false);
	let error = $state('');

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			await linkStremioAccount(email.trim(), password);
			await invalidateAll();
			toasts.show('Stremio account linked. Syncing Continue Watching.');
			onClose();
		} catch (err) {
			error = errorText(err, 'Could not link the account.');
		} finally {
			busy = false;
		}
	}
</script>

<Modal title="Link a Stremio account" {onClose} width="440px">
	<form id="stremio-link" class="form" onsubmit={submit}>
		<label>
			Stremio email<input
				class="input"
				type="email"
				autocomplete="off"
				required
				bind:value={email}
			/>
		</label>
		<label>
			Password<input
				class="input"
				type="password"
				autocomplete="off"
				required
				bind:value={password}
			/>
		</label>
		<p class="muted small">Used once to sign in. Only Stremio's session key is kept.</p>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</form>
	{#snippet footer()}
		<button type="button" class="btn btn-quiet" onclick={onClose} disabled={busy}>Cancel</button>
		<button
			type="submit"
			form="stremio-link"
			class="btn btn-primary"
			disabled={busy || !email.trim() || !password}
		>
			{busy ? 'Linking…' : 'Link account'}
		</button>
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
</style>
