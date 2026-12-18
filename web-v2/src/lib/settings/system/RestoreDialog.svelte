<script lang="ts">
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import { restoreBackup, type RestoreResult } from '#lib/api/ops.js';
	import { formatBytes } from '#lib/media/format.js';
	import DialogForm from '#lib/settings/notifications/DialogForm.svelte';
	import { RESTORE_WORD } from './backup.js';

	let {
		file,
		onClose,
		onDone
	}: { file: File; onClose: () => void; onDone: (r: RestoreResult) => void } = $props();

	let typed = $state('');
	let error = $state('');
	let busy = $state(false);
	const ready = $derived(typed.trim().toLowerCase() === RESTORE_WORD);

	async function run() {
		if (!ready) return;
		busy = true;
		error = '';
		try {
			onDone(await restoreBackup(file));
		} catch (e) {
			error = errorText(e, 'The restore failed.');
			toasts.error('Restore failed', e);
		} finally {
			busy = false;
		}
	}
</script>

<Modal
	title="Replace everything with this backup?"
	onClose={() => !busy && onClose()}
	width="480px"
>
	<DialogForm id="restore-form" onsubmit={() => void run()}>
		<p>
			Every book, film, show, person, setting and watch history on this server is replaced by what
			is in
			<strong>{file.name}</strong> ({formatBytes(file.size)}). Anything added since that backup is
			lost. This cannot be undone.
		</p>
		<label class="field">
			<span class="label">Type “{RESTORE_WORD}” to confirm</span>
			<input
				class="input"
				bind:value={typed}
				autocomplete="off"
				spellcheck="false"
				disabled={busy}
			/>
		</label>
		{#if busy}<p class="muted small" role="status">
				Restoring. This can take several minutes for a large library; keep this page open.
			</p>{/if}
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</DialogForm>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose} disabled={busy}>Cancel</button>
		<button class="btn btn-danger" type="submit" form="restore-form" disabled={!ready || busy}>
			{busy ? 'Restoring…' : 'Restore'}
		</button>
	{/snippet}
</Modal>
