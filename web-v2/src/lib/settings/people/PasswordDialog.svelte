<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { ApiError } from '#lib/api/client.js';
	import type { UserSummary } from '#lib/api/types.js';
	import { updateUser } from '#lib/api/users.js';
	import { passwordError, userName } from './people.js';

	let { user, onClose }: { user: UserSummary; onClose: () => void } = $props();

	let pw = $state('');
	let again = $state('');
	let error = $state('');
	let busy = $state(false);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		error = passwordError(pw) || (pw !== again ? 'The two passwords do not match.' : '');
		if (error) return;
		busy = true;
		try {
			await updateUser(user.id, { password: pw });
			toasts.show(`Password changed for ${userName(user)}`);
			onClose();
		} catch (err) {
			if (err instanceof ApiError && err.status === 400) error = err.message;
			else toasts.error('Could not change the password', err);
		} finally {
			busy = false;
		}
	}
</script>

<Modal title="Reset password for {userName(user)}" {onClose} width="440px">
	<form id="pw-form" class="form" onsubmit={save} novalidate>
		<p class="muted">
			Apps and browsers they are already signed in on stay signed in. Sign those out under Signed-in
			sessions if you need to.
		</p>
		<label class="field">
			<span>New password</span>
			<input class="input" type="password" autocomplete="new-password" bind:value={pw} />
		</label>
		<label class="field">
			<span>Type it again</span>
			<input class="input" type="password" autocomplete="new-password" bind:value={again} />
		</label>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</form>
	{#snippet footer()}
		<button class="btn btn-quiet" type="button" onclick={onClose} disabled={busy}>Cancel</button>
		<button class="btn btn-primary" type="submit" form="pw-form" disabled={busy}>
			{busy ? 'Saving…' : 'Change password'}
		</button>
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
