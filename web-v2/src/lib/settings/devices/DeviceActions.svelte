<script lang="ts">
	import { Modal, toasts, Confirm } from '@koblibs/ui';
	import { invalidateAll } from '$app/navigation';
	import { deleteDevice, resyncDevice, rotateDeviceToken, updateDevice } from '#lib/api/kobo.js';
	import type { DeviceSummary } from '#lib/api/types.js';
	import { route } from '#lib/shell/link.js';
	import { deviceTitle, usesSyncLink } from './devices.js';
	import NameDialog from './NameDialog.svelte';
	import RowMenu from '#lib/manage/MoreMenu.svelte';
	import SyncLink from './SyncLink.svelte';

	let {
		device,
		showOpen = false,
		onRemoved
	}: { device: DeviceSummary; showOpen?: boolean; onRemoved?: () => void } = $props();

	let renaming = $state(false);
	let asking = $state<'rotate' | 'remove' | null>(null);
	let newUrl = $state('');
	const title = $derived(deviceTitle(device));

	async function rename(name: string) {
		await updateDevice(device.id, { name });
		renaming = false;
		await invalidateAll();
		toasts.show('Device renamed');
	}

	async function resync() {
		try {
			await resyncDevice(device.id);
			toasts.show(`${title} will fetch everything again on its next sync`);
		} catch (e) {
			toasts.error('Could not start a full resync', e);
		}
	}

	async function rotate() {
		const r = await rotateDeviceToken(device.id);
		asking = null;
		newUrl = r.sync_url;
		await invalidateAll();
	}

	async function remove() {
		await deleteDevice(device.id);
		asking = null;
		toasts.show(`${title} removed`);
		if (onRemoved) onRemoved();
		else await invalidateAll();
	}
</script>

<RowMenu label="Actions for {title}">
	{#if showOpen}<a role="menuitem" href={route('/settings/devices/reader/[id]', { id: device.id })}>
			Details and books
		</a>{/if}
	<button role="menuitem" onclick={() => (renaming = true)}>Rename…</button>
	{#if usesSyncLink(device.device_type)}
		<button role="menuitem" onclick={resync}>Sync everything again</button>
		<button role="menuitem" onclick={() => (asking = 'rotate')}>New sync link…</button>
	{/if}
	<hr />
	<button role="menuitem" class="danger" onclick={() => (asking = 'remove')}>Remove device…</button>
</RowMenu>

{#if renaming}
	<NameDialog
		title="Rename device"
		label="Name"
		initial={device.name ?? ''}
		placeholder="Kobo Libra 2"
		onSave={rename}
		onClose={() => (renaming = false)}
	/>
{/if}

{#if asking === 'rotate'}
	<Confirm
		title="Make a new sync link?"
		message="{title} stops syncing until you give it the new link. Use this if the old link was shared by mistake."
		confirmLabel="Make new link"
		danger={false}
		onCancel={() => (asking = null)}
		onConfirm={rotate}
	/>
{:else if asking === 'remove'}
	<Confirm
		title="Remove {title}?"
		message="kobbler forgets this device, its reading positions and the books picked for it. The books stay in your library."
		confirmLabel="Remove"
		onCancel={() => (asking = null)}
		onConfirm={remove}
	/>
{/if}

{#if newUrl}
	<Modal title="New sync link" onClose={() => (newUrl = '')} width="520px">
		<p class="muted lead">The old link no longer works. Give {title} this one.</p>
		<SyncLink url={newUrl} type={device.device_type} />
		{#snippet footer()}
			<button class="btn btn-primary" onclick={() => (newUrl = '')}>Done</button>
		{/snippet}
	</Modal>
{/if}

<style>
	.lead {
		margin-bottom: 16px;
	}
</style>
