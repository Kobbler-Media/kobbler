<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { updateDevice } from '#lib/api/kobo.js';
	import type { DeviceActivity, DeviceSummary, UserSummary } from '#lib/api/types.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toasts, SectionCard, SettingRow, Switch, errorText } from '@koblibs/ui';
	import CopyField from './CopyField.svelte';
	import {
		deviceTypeLabel,
		lastDeliveryLabel,
		lastSyncLabel,
		ownerName,
		syncLinkProblem,
		usesSyncLink
	} from './devices.js';

	let {
		device,
		users,
		activity
	}: {
		device: DeviceSummary;
		/** Left out on a person's own page, where whose it is goes without saying. */
		users?: UserSummary[];
		activity: DeviceActivity;
	} = $props();

	let saving = $state(false);
	let storeUrl = $state<string | null>(null);
	let storeError = $state('');
	const storeDraft = $derived(storeUrl ?? device.kobo_api_url ?? '');
	const syncs = $derived(usesSyncLink(device.device_type));

	async function setAutoSync(v: boolean) {
		saving = true;
		try {
			await updateDevice(device.id, { auto_sync_new_books: v });
			await invalidateAll();
			toasts.show(
				v ? 'New books will go to this device' : 'New books will not go to this device on their own'
			);
		} catch (e) {
			toasts.error('Could not change automatic adding', e);
		} finally {
			saving = false;
		}
	}

	async function saveStoreUrl() {
		storeError = '';
		const url = storeDraft.trim();
		if (!/^https?:\/\/\S+$/i.test(url)) {
			storeError = 'Enter a full address starting with https://';
			return;
		}
		saving = true;
		try {
			await updateDevice(device.id, { kobo_api_url: url });
			await invalidateAll();
			storeUrl = null;
			toasts.show('Kobo store address saved');
		} catch (e) {
			storeError = errorText(e, 'Could not save the address.');
		} finally {
			saving = false;
		}
	}
</script>

<SectionCard id="device" title="This device">
	<SettingRow label="Kind" help={deviceTypeLabel(device.device_type)} />
	{#if users}<SettingRow label="Belongs to" help={ownerName(device.user_id, users)} />{/if}
	<SettingRow
		label={syncs ? 'Last sync' : 'Last sent'}
		help={syncs ? lastSyncLabel(device) : lastDeliveryLabel(activity)}
	/>
	<SettingRow
		label="Add new books automatically"
		help="Books added to the library later also go to this device."
		forId="auto-sync"
	>
		<Switch
			id="auto-sync"
			checked={device.auto_sync_new_books}
			disabled={saving}
			label="Add new books automatically"
			onchange={setAutoSync}
		/>
	</SettingRow>
	{#if syncs}
		<SettingRow
			label="Sync link"
			help={syncLinkProblem(device.sync_url, auth.isAdmin) ||
				'The address this device syncs with. Keep it private.'}
			stack
		>
			<div class="wide">
				<CopyField label="Sync link" value={device.sync_url} id="device-sync-link" hideLabel />
			</div>
		</SettingRow>
	{/if}
	{#if device.device_type === 'kobo'}
		<SettingRow
			label="Kobo store address"
			help="Store API this Kobo talks to for purchases. Overrides the server-wide one."
			error={storeError}
			forId="store-url"
		>
			<input
				id="store-url"
				class="input"
				value={storeDraft}
				placeholder="https://storeapi.kobo.com"
				disabled={saving}
				oninput={(e) => (storeUrl = e.currentTarget.value)}
			/>
			{#if storeUrl !== null && storeUrl !== (device.kobo_api_url ?? '')}
				<button class="btn btn-primary btn-sm" disabled={saving} onclick={saveStoreUrl}>
					Save
				</button>
			{/if}
		</SettingRow>
	{/if}
	<SettingRow label="Device id" help={device.id} />
</SectionCard>

<style>
	.wide {
		width: 100%;
	}
</style>
