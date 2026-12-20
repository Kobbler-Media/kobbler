<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { approveChatPairing } from '#lib/api/chat.js';
	import type { ChatPendingPairing, UserSummary } from '#lib/api/types.js';
	import CeilingSelect from './CeilingSelect.svelte';
	import DialogForm from '#lib/ui/DialogForm.svelte';
	import { userOptions } from './identities.js';

	let {
		pairing,
		users,
		service,
		onClose
	}: { pairing: ChatPendingPairing; users: UserSummary[]; service: string; onClose: () => void } =
		$props();

	let userId = $state('');
	let maxRole = $state('contributor');
	let error = $state('');
	let saving = $state(false);
	const who = $derived(pairing.display_name || pairing.external_id);

	async function approve() {
		if (!userId) {
			error = 'Pick the person this belongs to.';
			return;
		}
		error = '';
		saving = true;
		try {
			await approveChatPairing(pairing.id, { user_id: userId, max_role: maxRole });
			await invalidateAll();
			toasts.show(`${who} can now talk to the assistant`);
			onClose();
		} catch (e) {
			// 409 already approved or bound, 410 expired, 400 bad pick: all things to fix here.
			if (e instanceof ApiError && [400, 409, 410, 422].includes(e.status))
				error = e.message.charAt(0).toUpperCase() + e.message.slice(1) + '.';
			else toasts.error('Could not approve the request', e);
		} finally {
			saving = false;
		}
	}
</script>

<Modal title="Approve {who}" {onClose} width="480px">
	<DialogForm id="approve-form" onsubmit={() => void approve()}>
		<p class="muted">
			Only approve if they were shown the code <strong class="code">{pairing.code}</strong> on {service}.
			It links their {service} account to the person you pick.
		</p>
		<label class="field">
			<span class="label">Person</span>
			<select class="select" bind:value={userId}>
				<option value="" disabled>Pick someone</option>
				{#each userOptions(users) as u (u.value)}<option value={u.value}>{u.label}</option>{/each}
			</select>
		</label>
		<CeilingSelect bind:value={maxRole} />
		{#if error}<p class="err" role="alert">{error}</p>{/if}
	</DialogForm>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose} disabled={saving}>Cancel</button>
		<button class="btn btn-primary" type="submit" form="approve-form" disabled={saving}>
			{saving ? 'Approving…' : 'Approve'}
		</button>
	{/snippet}
</Modal>

<style>
	.code {
		font-family: ui-monospace, monospace;
		color: var(--text-hi);
		letter-spacing: 0.08em;
	}
</style>
