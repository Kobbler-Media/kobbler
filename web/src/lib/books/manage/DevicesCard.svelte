<script lang="ts">
	import { onMount } from 'svelte';
	import * as api from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import { ManageCard, toasts, errorText } from '@koblibs/ui';

	let { book }: { book: Book } = $props();

	let status = $state<api.BookDevicesResponse | null>(null);
	let loadError = $state('');
	let busy = $state('');

	async function load() {
		try {
			status = await api.getBookDevices(book.id);
		} catch (e) {
			loadError = errorText(e, 'Could not load devices.');
		}
	}
	onMount(load);

	const on = (d: api.BookDeviceStatus) => d.entitled && !d.is_removed;
	const synced = $derived(book.synced && !book.pending_sync);

	async function act(key: string, fn: () => Promise<unknown>, done: string) {
		busy = key;
		try {
			await fn();
			toasts.show(done);
			await load();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = '';
		}
	}

	function toggle(d: api.BookDeviceStatus) {
		const name = d.device_name || 'the device';
		if (on(d))
			void act(
				d.device_id,
				() => api.removeBookDevice(book.id, d.device_id),
				`Removed from ${name}`
			);
		else
			void act(d.device_id, () => api.addBookDevice(book.id, d.device_id), `Will sync to ${name}`);
	}
</script>

<ManageCard title="Reading devices">
	{#if loadError}
		<p class="err" role="alert">{loadError}</p>
	{:else if status === null}
		<p class="muted">Loading devices…</p>
	{:else if status.devices.length === 0}
		<p class="muted">No reading devices are set up.</p>
	{:else}
		{#if status.all_users_entitled}
			<p class="muted small">Every reader in the household gets this book.</p>
		{/if}
		<ul>
			{#each status.devices as d (d.device_id)}
				<li>
					<label>
						<input type="checkbox" checked={on(d)} disabled={!!busy} onchange={() => toggle(d)} />
						<span>{d.device_name || 'Unnamed device'}</span>
						<span class="muted small">
							{d.device_type === 'kobo' ? 'Kobo' : d.device_type === 'kindle' ? 'Kindle' : 'Reader'}
						</span>
					</label>
					{#if on(d)}<span class={['state', { ok: synced }]}>
							{synced ? 'Synced' : 'Waiting to sync'}
						</span>{/if}
				</li>
			{/each}
		</ul>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() =>
					act('all', () => api.addBookAllDevices(book.id), 'Will sync to every device')}
			>
				Send to every device
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() => act('resync', () => api.touchBooks([book.id]), 'The book will sync again')}
			>
				Sync again
			</button>
		</div>
	{/if}
</ManageCard>

<style>
	ul {
		list-style: none;
		margin: 0 0 12px;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	label {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--hit);
		cursor: pointer;
	}
	input {
		width: 20px;
		height: 20px;
		accent-color: var(--action);
	}
	.state {
		font-size: var(--fs-sm);
		color: var(--warn);
	}
	.state.ok {
		color: var(--ok);
	}
	.small {
		font-size: var(--fs-sm);
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.err {
		color: var(--err);
	}
</style>
