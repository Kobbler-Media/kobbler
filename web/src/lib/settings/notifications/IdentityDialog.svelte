<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { createChatIdentity, updateChatIdentity } from '#lib/api/chat.js';
	import type { ChatIdentity, ChatTransportInfo, UserSummary } from '#lib/api/types.js';
	import CeilingSelect from './CeilingSelect.svelte';
	import DialogForm from '#lib/ui/DialogForm.svelte';
	import { addressHint, identityErrors, userOptions, type IdentityDraft } from './identities.js';

	let {
		transports,
		users,
		identity,
		onClose
	}: {
		transports: ChatTransportInfo[];
		users: UserSummary[];
		identity?: ChatIdentity;
		onClose: () => void;
	} = $props();

	// svelte-ignore state_referenced_locally
	let draft = $state<IdentityDraft>(
		identity
			? {
					transport: identity.transport,
					userId: identity.user_id,
					address: identity.address ?? '',
					maxRole: identity.max_role,
					enabled: identity.enabled
				}
			: {
					transport: transports[0]?.id ?? '',
					userId: '',
					address: '',
					maxRole: 'contributor',
					enabled: true
				}
	);
	let errors = $state<Record<string, string>>({});
	let saving = $state(false);
	const hint = $derived(addressHint(draft.transport));

	async function save() {
		errors = identityErrors(draft, !!identity);
		if (Object.keys(errors).length) return;
		saving = true;
		const address = draft.address.trim();
		try {
			if (identity) {
				await updateChatIdentity(identity.id, {
					address: address || null,
					user_id: draft.userId,
					max_role: draft.maxRole,
					enabled: draft.enabled
				});
			} else {
				await createChatIdentity({
					transport: draft.transport,
					user_id: draft.userId,
					address,
					max_role: draft.maxRole
				});
			}
			await invalidateAll();
			toasts.show(identity ? 'Chat account saved' : 'Chat account added');
			onClose();
		} catch (e) {
			if (e instanceof ApiError && [400, 409, 422].includes(e.status))
				errors = { form: sentence(e.message) };
			else
				toasts.error(
					identity ? 'Could not save the chat account' : 'Could not add the chat account',
					e
				);
		} finally {
			saving = false;
		}
	}

	const sentence = (s: string) =>
		s.charAt(0).toUpperCase() + s.slice(1) + (/[.!?]$/.test(s) ? '' : '.');
</script>

<Modal title={identity ? 'Edit chat account' : 'Add a chat account'} {onClose} width="520px">
	<DialogForm id="identity-form" onsubmit={() => void save()}>
		{#if !identity && transports.length > 1}
			<label class="field">
				<span class="label">Chat service</span>
				<select class="select" bind:value={draft.transport}>
					{#each transports as t (t.id)}<option value={t.id}>{t.display_name}</option>{/each}
				</select>
			</label>
		{/if}
		<label class="field">
			<span class="label">Person</span>
			<select class="select" bind:value={draft.userId}>
				<option value="" disabled>Pick someone</option>
				{#each userOptions(users) as u (u.value)}<option value={u.value}>{u.label}</option>{/each}
			</select>
			{#if errors.userId}<span class="err">{errors.userId}</span>{/if}
		</label>
		<label class="field">
			<span class="label">{hint.label}</span>
			<input
				class="input"
				bind:value={draft.address}
				placeholder={hint.placeholder}
				autocomplete="off"
				spellcheck="false"
			/>
			<span class="muted small">
				{identity ? 'Leave blank to match on the account the service already reported.' : hint.help}
			</span>
			{#if errors.address}<span class="err">{errors.address}</span>{/if}
		</label>
		<CeilingSelect bind:value={draft.maxRole} />
		{#if identity}
			<label class="check">
				<input type="checkbox" bind:checked={draft.enabled} />
				Allowed to talk to the assistant
			</label>
		{/if}
		{#if errors.form}<p class="err" role="alert">{errors.form}</p>{/if}
	</DialogForm>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose} disabled={saving}>Cancel</button>
		<button class="btn btn-primary" type="submit" form="identity-form" disabled={saving}>
			{saving ? 'Saving…' : identity ? 'Save' : 'Add'}
		</button>
	{/snippet}
</Modal>
