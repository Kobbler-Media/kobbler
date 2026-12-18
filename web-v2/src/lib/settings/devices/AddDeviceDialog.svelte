<script lang="ts">
	import { Modal, errorText } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { createDevice } from '#lib/api/kobo.js';
	import type { DeviceType, UserSummary } from '#lib/api/types.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { DEVICE_TYPES, personName } from './devices.js';
	import KindleAccount from './KindleAccount.svelte';
	import SyncLink from './SyncLink.svelte';

	let { users, onClose }: { users: UserSummary[]; onClose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	let owner = $state(users.find((u) => u.id === auth.me?.user_id)?.id ?? users[0]?.id ?? '');
	let type = $state<DeviceType>('kobo');
	let name = $state('');
	let busy = $state(false);
	let error = $state('');
	let created = $state<{ id: string; url: string; type: DeviceType } | null>(null);

	async function create(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		try {
			const r = await createDevice(owner, name.trim() || undefined, type);
			created = { id: r.device_id, url: r.sync_url, type };
			await invalidateAll();
		} catch (err) {
			error = errorText(err, 'Could not add the device.');
		} finally {
			busy = false;
		}
	}
</script>

<Modal title={created ? 'Set up the device' : 'Add a device'} {onClose} width="520px">
	{#if !created}
		<form id="add-device" class="form" onsubmit={create}>
			<fieldset>
				<legend>Kind of device</legend>
				{#each DEVICE_TYPES as t (t.value)}
					<label class="choice">
						<input type="radio" name="device-type" value={t.value} bind:group={type} />
						<span><strong>{t.label}</strong><span class="muted">{t.help}</span></span>
					</label>
				{/each}
			</fieldset>
			{#if users.length > 1}
				<label class="field">
					<span>Belongs to</span>
					<select class="select" bind:value={owner} required>
						{#each users as u (u.id)}<option value={u.id}>{personName(u)}</option>{/each}
					</select>
				</label>
			{/if}
			<label class="field">
				<span>Name</span>
				<input class="input" bind:value={name} placeholder="Kobo Libra 2" maxlength="80" />
			</label>
			{#if error}<p class="err" role="alert">{error}</p>{/if}
		</form>
	{:else if created.type === 'kindle'}
		<p class="muted lead">
			Device added. Connect the Amazon account the Kindle is registered to, then turn on the Kindles
			that should get books.
		</p>
		<KindleAccount deviceId={created.id} />
	{:else}
		<p class="muted lead">Device added. Point it at this link to start syncing.</p>
		<SyncLink url={created.url} type={created.type} />
	{/if}
	{#snippet footer()}
		{#if !created}
			<button class="btn btn-quiet" type="button" onclick={onClose} disabled={busy}>Cancel</button>
			<button class="btn btn-primary" type="submit" form="add-device" disabled={busy || !owner}>
				{busy ? 'Adding…' : 'Add device'}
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
	fieldset {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	legend,
	.field > span {
		font-weight: 600;
		font-size: var(--fs-sm);
		margin-bottom: 6px;
	}
	.field {
		display: flex;
		flex-direction: column;
	}
	.choice {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: var(--hit);
		padding: 8px 12px;
		border-radius: var(--r2);
		border: 1px solid var(--line-soft);
		cursor: pointer;
	}
	.choice:has(input:checked) {
		border-color: var(--action);
		background: var(--elev2);
	}
	.choice > span {
		display: flex;
		flex-direction: column;
		font-size: var(--fs-sm);
	}
	.choice input {
		accent-color: var(--action);
		width: 18px;
		height: 18px;
		flex: none;
	}
	.lead {
		margin-bottom: 16px;
	}
	.err {
		color: var(--err);
	}
</style>
