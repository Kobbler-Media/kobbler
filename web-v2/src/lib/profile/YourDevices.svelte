<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import type { DeviceSummary } from '#lib/api/types.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import AddDeviceDialog from '#lib/settings/devices/AddDeviceDialog.svelte';
	import DeviceActions from '#lib/settings/devices/DeviceActions.svelte';
	import KindleAccount from '#lib/settings/devices/KindleAccount.svelte';
	import {
		deviceTitle,
		deviceTypeLabel,
		lastSyncLabel,
		ownDevices
	} from '#lib/settings/devices/devices.js';
	import { route } from '#lib/shell/link.js';
	import { joinMeta } from '#lib/media/format.js';

	let { devices }: { devices: DeviceSummary[] } = $props();
	let adding = $state(false);

	const mine = $derived(ownDevices(devices, auth.me?.user_id));
	const kindle = $derived(mine.find((d) => d.device_type === 'kindle'));
	const me = $derived(
		auth.me
			? [
					{
						id: auth.me.user_id,
						email: auth.me.email,
						role: auth.me.role,
						display_name: auth.me.display_name,
						is_kids: auth.me.is_kids
					}
				]
			: []
	);
</script>

{#if mine.length === 0}
	<p class="muted">
		Add your Kobo, Kindle or another e-reader, then send it books from any book page.
	</p>
{:else}
	<ul>
		{#each mine as d (d.id)}
			{const href = $derived(route('/profile/readers/[id]', { id: d.id }))}
			<li>
				<a class="text" {href}>
					<span class="label">{deviceTitle(d)}</span>
					<span class="help">{joinMeta(deviceTypeLabel(d.device_type), lastSyncLabel(d))}</span>
				</a>
				<DeviceActions device={d} openHref={href} />
			</li>
		{/each}
	</ul>
{/if}
{#if kindle}<KindleAccount deviceId={kindle.id} />{/if}
<button class="btn btn-quiet btn-sm" disabled={!me.length} onclick={() => (adding = true)}>
	<Plus size={16} /> Add a device
</button>

{#if adding}<AddDeviceDialog users={me} onClose={() => (adding = false)} />{/if}

<style>
	ul {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		border-top: 1px solid var(--line-soft);
	}
	li:first-child {
		border-top: 0;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.text:hover .label {
		text-decoration: underline;
	}
	.label {
		font-weight: 600;
	}
	.help {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	p {
		margin-bottom: 12px;
	}
</style>
