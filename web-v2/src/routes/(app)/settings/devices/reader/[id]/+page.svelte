<script lang="ts">
	import { goto } from '$app/navigation';
	import { topicHref } from '#lib/settings/places.js';
	import { SectionCard } from '@koblibs/ui';
	import DeviceActions from '#lib/settings/devices/DeviceActions.svelte';
	import DeviceActivity from '#lib/settings/devices/DeviceActivity.svelte';
	import DeviceBooks from '#lib/settings/devices/DeviceBooks.svelte';
	import DeviceDetails from '#lib/settings/devices/DeviceDetails.svelte';
	import KindleAccount from '#lib/settings/devices/KindleAccount.svelte';
	import { deviceTitle, deviceTypeLabel, ownerName } from '#lib/settings/devices/devices.js';
	import { joinMeta } from '#lib/media/format.js';

	let { data } = $props();
	const d = $derived(data.device);
	const title = $derived(deviceTitle(d));
</script>

<svelte:head><title>{title} · Devices · kobbler</title></svelte:head>

<div class="detail">
	<header>
		<div class="head-text">
			<h1>{title}</h1>
			<p class="muted">
				{joinMeta(deviceTypeLabel(d.device_type), ownerName(d.user_id, data.users))}
			</p>
		</div>
		<div class="head-actions">
			<DeviceActions device={d} onRemoved={() => goto(topicHref('devices', 'devices'))} />
		</div>
	</header>
	<div class="sections">
		<DeviceDetails device={d} users={data.users} activity={data.activity} />
		{#if d.device_type === 'kindle'}
			<SectionCard
				id="kindle"
				title="Kindle delivery"
				help="Books picked for this device are sent to the Kindles turned on here."
			>
				<KindleAccount deviceId={d.id} initial={data.kindle} />
			</SectionCard>
		{/if}
		<DeviceActivity type={d.device_type} activity={data.activity} />
		<DeviceBooks deviceId={d.id} type={d.device_type} books={data.books} />
	</div>
</div>

<style>
	.detail {
		min-width: 0;
		max-width: 1080px;
	}
	header {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
		margin-bottom: 20px;
	}
	.head-text {
		min-width: 0;
	}
	h1 {
		font-size: var(--fs-2xl);
		overflow-wrap: anywhere;
	}
	.head-actions {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.sections {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
