<script lang="ts">
	import { goto } from '$app/navigation';
	import { SectionCard } from '@koblibs/ui';
	import type { KindleAccount as Account } from '#lib/api/kindle.js';
	import type { DeviceBook } from '#lib/api/settings.js';
	import type { DeviceActivity as Activity, DeviceSummary, UserSummary } from '#lib/api/types.js';
	import { joinMeta } from '#lib/media/format.js';
	import DeviceActions from './DeviceActions.svelte';
	import DeviceActivity from './DeviceActivity.svelte';
	import DeviceBooks from './DeviceBooks.svelte';
	import DeviceDetails from './DeviceDetails.svelte';
	import KindleAccount from './KindleAccount.svelte';
	import { deviceTitle, deviceTypeLabel, ownerName } from './devices.js';

	/** One e-reader, in Settings and on its owner's profile. */
	let {
		device: d,
		users,
		activity,
		books,
		kindle,
		listHref
	}: {
		device: DeviceSummary;
		users?: UserSummary[];
		activity: Activity;
		books: DeviceBook[];
		kindle: Account | null;
		/** The list it is in, to return to once it is removed. */
		listHref: string;
	} = $props();
	const title = $derived(deviceTitle(d));
</script>

<svelte:head><title>{title} · Devices · kobbler</title></svelte:head>

<div class="detail">
	<header>
		<div class="head-text">
			<h1>{title}</h1>
			<p class="muted">
				{joinMeta(deviceTypeLabel(d.device_type), users && ownerName(d.user_id, users))}
			</p>
		</div>
		<div class="head-actions">
			<DeviceActions device={d} onRemoved={() => goto(listHref)} />
		</div>
	</header>
	<div class="sections">
		<DeviceDetails device={d} {users} {activity} />
		{#if d.device_type === 'kindle'}
			<SectionCard
				id="kindle"
				title="Kindle delivery"
				help="Books picked for this device are sent to the Kindles turned on here."
			>
				<KindleAccount deviceId={d.id} initial={kindle} />
			</SectionCard>
		{/if}
		<DeviceActivity type={d.device_type} {activity} />
		<DeviceBooks deviceId={d.id} type={d.device_type} {books} />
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
