<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { DeviceType } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { Confirm, toasts, SectionCard } from '@koblibs/ui';
	import { bookCoverUrl, removeDeviceBook, type DeviceBook } from '#lib/api/settings.js';

	let { deviceId, type, books }: { deviceId: string; type: DeviceType; books: DeviceBook[] } =
		$props();
	let removing = $state<DeviceBook | null>(null);

	async function remove(b: DeviceBook) {
		await removeDeviceBook(deviceId, b.id);
		removing = null;
		await invalidateAll();
		toasts.show(`${b.title} taken off this device`);
	}
</script>

<SectionCard
	id="device-books"
	title="Books picked for this device"
	help="Books chosen for this device on its own. Books shared with every device are not listed here."
>
	{#if books.length === 0}
		<p class="empty-row">No books picked for this device on its own.</p>
	{/if}
	{#each books as b (b.id)}
		<div class="row">
			<span class="cover">
				<Art src={bookCoverUrl(b.id)} alt="" ratio="2 / 3" seed={b.title} />
			</span>
			<span class="title">{b.title}</span>
			<button class="btn btn-quiet btn-sm" onclick={() => (removing = b)}>Remove</button>
		</div>
	{/each}
</SectionCard>

{#if removing}
	{const b = $derived(removing)}
	<Confirm
		title="Take {b.title} off this device?"
		message={type === 'kindle'
			? 'It will not be sent to this Kindle again. Copies already on the Kindle stay there.'
			: 'The device removes it on its next sync. The book stays in your library.'}
		confirmLabel="Remove"
		onCancel={() => (removing = null)}
		onConfirm={() => remove(b)}
	/>
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		padding: 8px 0;
		border-top: 1px solid var(--line-soft);
	}
	.row:first-child {
		border-top: 0;
	}
	.cover {
		width: 32px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.title {
		flex: 1;
		min-width: 0;
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.empty-row {
		color: var(--text-lo);
		padding: 12px 0;
	}
</style>
