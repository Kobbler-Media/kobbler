<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import Plus from '@lucide/svelte/icons/plus';
	import type { DeviceSummary, UserSummary } from '#lib/api/types.js';
	import { route } from '#lib/shell/link.js';
	import { SectionCard } from '@koblibs/ui';
	import AddDeviceDialog from './AddDeviceDialog.svelte';
	import DeviceActions from './DeviceActions.svelte';
	import { deviceMeta, deviceTitle } from './devices.js';

	let {
		devices,
		users,
		counts
	}: { devices: DeviceSummary[]; users: UserSummary[]; counts: Record<string, number | null> } =
		$props();
	let adding = $state(false);
</script>

<SectionCard {...section('devices')}>
	{#snippet actions()}
		<button class="btn btn-primary btn-sm" onclick={() => (adding = true)}>
			<Plus size={16} /> Add device
		</button>
	{/snippet}
	{#if devices.length === 0}
		<p class="empty-row">
			No devices yet. Add a Kobo, a Kindle or another e-reader to send it books.
		</p>
	{/if}
	{#each devices as d (d.id)}
		<div class="row">
			<a class="text" href={route('/settings/devices/[id]', { id: d.id })}>
				<span class="label">{deviceTitle(d)}</span>
				<span class="help">{deviceMeta(d, users, counts[d.id])}</span>
			</a>
			<DeviceActions device={d} showOpen />
		</div>
	{/each}
</SectionCard>

{#if adding}
	<AddDeviceDialog {users} onClose={() => (adding = false)} />
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		border-top: 1px solid var(--line-soft);
	}
	.row:first-child {
		border-top: 0;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		padding: 12px 0;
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
		margin-top: 2px;
	}
	.empty-row {
		color: var(--text-lo);
		padding: 12px 0;
	}
</style>
