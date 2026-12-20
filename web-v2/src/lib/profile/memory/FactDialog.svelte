<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { createChatFact, updateChatFact } from '#lib/api/chat.js';
	import type { ChatFactKind, ChatProfileFact } from '#lib/api/types.js';
	import DialogForm from '#lib/ui/DialogForm.svelte';
	import { KINDS } from './memory.js';

	let { fact, onClose }: { fact?: ChatProfileFact; onClose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	let kind = $state<ChatFactKind>(fact?.kind ?? 'likes');
	// svelte-ignore state_referenced_locally
	let value = $state(fact?.value ?? '');
	let error = $state('');
	let saving = $state(false);
	const kindHelp = $derived(KINDS.find((k) => k.value === kind)?.help ?? '');

	async function save() {
		const v = value.trim();
		if (!v) {
			error = 'Type what it should remember.';
			return;
		}
		error = '';
		saving = true;
		try {
			if (fact) await updateChatFact(fact.id, { kind, value: v });
			else await createChatFact({ kind, value: v });
			await invalidateAll();
			toasts.show(fact ? 'Corrected' : 'Added to memory');
			onClose();
		} catch (e) {
			if (e instanceof ApiError && [400, 409, 422].includes(e.status))
				error =
					e.message.charAt(0).toUpperCase() + e.message.slice(1).replace(/\s+—\s+/g, ', ') + '.';
			else toasts.error(fact ? 'Could not save that' : 'Could not add that', e);
		} finally {
			saving = false;
		}
	}
</script>

<Modal title={fact ? 'Correct what it remembers' : 'Add to memory'} {onClose} width="480px">
	<DialogForm id="fact-form" onsubmit={() => void save()}>
		<label class="field">
			<span class="label">Kind</span>
			<select class="select" bind:value={kind}>
				{#each KINDS as k (k.value)}<option value={k.value}>{k.label}</option>{/each}
			</select>
			<span class="muted small">{kindHelp}</span>
		</label>
		<label class="field">
			<span class="label">What it should remember</span>
			<input
				class="input"
				bind:value
				maxlength="200"
				placeholder="70s horror, slow burns"
				autocomplete="off"
			/>
		</label>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</DialogForm>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose} disabled={saving}>Cancel</button>
		<button class="btn btn-primary" type="submit" form="fact-form" disabled={saving}>
			{saving ? 'Saving…' : fact ? 'Save' : 'Add'}
		</button>
	{/snippet}
</Modal>
