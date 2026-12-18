<script lang="ts">
	import { onMount } from 'svelte';
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { DeviceRef } from '#lib/api/kobo.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import KindleCard from './manage/KindleCard.svelte';

	let { bookIds, onClose }: { bookIds: string[]; onClose: () => void } = $props();

	let devices = $state<DeviceRef[] | null>(null);
	let loadError = $state('');
	let chosen = $state<string[]>([]);
	let busy = $state(false);

	onMount(async () => {
		try {
			devices = await api.getDevices();
		} catch (e) {
			loadError = errorText(e, 'Could not load devices.');
		}
	});

	async function send() {
		busy = true;
		const failed: string[] = [];
		for (const id of chosen) {
			try {
				await api.addDeviceBooks(id, bookIds);
			} catch (e) {
				failed.push(devices?.find((d) => d.id === id)?.name ?? 'a device');
				toasts.error(`Could not send to ${failed.at(-1)}`, e);
			}
		}
		busy = false;
		if (failed.length === 0) {
			toasts.show(
				`Sent ${bookIds.length === 1 ? 'the book' : `${bookIds.length} books`} to ${chosen.length === 1 ? 'the device' : `${chosen.length} devices`}. They arrive on the next sync.`
			);
			onClose();
		}
	}
</script>

<Modal title="Send to devices" {onClose} width="460px">
	{#if loadError}
		<p class="err" role="alert">{loadError}</p>
	{:else if devices === null}
		<p class="muted">Loading devices…</p>
	{:else if devices.length === 0}
		<p class="muted">
			{auth.isAdmin
				? 'No reading devices are set up. Add one in Settings, Devices.'
				: 'You have no reading devices yet. An admin can add your Kobo or e-reader.'}
		</p>
	{:else}
		<fieldset>
			<legend class="sr-only">Devices</legend>
			{#each devices as d (d.id)}
				<label>
					<input type="checkbox" value={d.id} bind:group={chosen} />
					<span>{d.name || 'Unnamed device'}</span>
				</label>
			{/each}
		</fieldset>
	{/if}
	{#if bookIds.length === 1}<KindleCard bookId={bookIds[0]} />{/if}
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose}>Cancel</button>
		<button class="btn btn-primary" disabled={busy || chosen.length === 0} onclick={send}>
			{busy ? 'Sending…' : 'Send'}
		</button>
	{/snippet}
</Modal>

<style>
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	label {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: var(--hit);
		padding: 0 12px;
		border-radius: var(--r2);
		background: var(--elev2);
		cursor: pointer;
	}
	input {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.err {
		color: var(--err);
	}
</style>
