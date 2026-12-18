<script lang="ts">
	import { Modal, errorText } from '@koblibs/ui';

	let {
		title,
		label,
		initial,
		placeholder = '',
		onSave,
		onClose
	}: {
		title: string;
		label: string;
		initial: string;
		placeholder?: string;
		onSave: (name: string) => Promise<void>;
		onClose: () => void;
	} = $props();

	// svelte-ignore state_referenced_locally
	let value = $state(initial);
	let busy = $state(false);
	let error = $state('');

	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			await onSave(value.trim());
		} catch (err) {
			error = errorText(err, 'Could not save the name.');
		} finally {
			busy = false;
		}
	}
</script>

<Modal {title} {onClose} width="440px">
	<form id="name-form" onsubmit={save}>
		<label class="field">
			<span>{label}</span>
			<!-- svelte-ignore a11y_autofocus -->
			<input class="input" bind:value {placeholder} maxlength="80" autofocus />
		</label>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</form>
	{#snippet footer()}
		<button class="btn btn-quiet" type="button" onclick={onClose} disabled={busy}>Cancel</button>
		<button class="btn btn-primary" type="submit" form="name-form" disabled={busy}>
			{busy ? 'Saving…' : 'Save'}
		</button>
	{/snippet}
</Modal>

<style>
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
		margin-top: 8px;
	}
</style>
