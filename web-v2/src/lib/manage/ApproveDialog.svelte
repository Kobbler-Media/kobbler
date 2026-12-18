<script lang="ts">
	import { onMount } from 'svelte';
	import { Modal, errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { DeviceRef } from '#lib/api/kobo.js';
	import type { IngestScope } from '#lib/api/ops.js';

	let {
		title,
		onApprove,
		onClose
	}: {
		title: string;
		onApprove: (opts: { scope: IngestScope; deviceIds?: string[] }) => Promise<void>;
		onClose: () => void;
	} = $props();

	let scope = $state<IngestScope>('all_users');
	let devices = $state<DeviceRef[] | null>(null);
	let devicesError = $state('');
	let picked = $state<string[]>([]);
	let busy = $state(false);
	let error = $state('');

	onMount(async () => {
		try {
			devices = await api.getDevices();
		} catch (e) {
			devicesError = errorText(e, 'Could not load devices.');
		}
	});

	async function go() {
		busy = true;
		error = '';
		try {
			await onApprove(scope === 'device' ? { scope, deviceIds: picked } : { scope });
		} catch (e) {
			error = errorText(e, 'That did not work.');
		} finally {
			busy = false;
		}
	}
</script>

<Modal title="Add {title} to the library" {onClose} width="480px">
	<fieldset>
		<legend>Send it to</legend>
		<label>
			<input type="radio" bind:group={scope} value="all_users" /> Every reader's devices
		</label>
		<label><input type="radio" bind:group={scope} value="user" /> Only my devices</label>
		<label>
			<input type="radio" bind:group={scope} value="device" disabled={!devices?.length} /> Devices I pick
		</label>
	</fieldset>
	{#if scope === 'device' && devices}
		<div class="devices">
			{#each devices as d (d.id)}
				<label>
					<input type="checkbox" bind:group={picked} value={d.id} />
					{d.name || 'Unnamed device'}
				</label>
			{/each}
		</div>
	{/if}
	{#if devicesError}<p class="muted small">{devicesError}</p>{/if}
	{#if error}<p class="err" role="alert">{error}</p>{/if}
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose} disabled={busy}>Cancel</button>
		<button
			class="btn btn-primary"
			onclick={go}
			disabled={busy || (scope === 'device' && !picked.length)}
		>
			{busy ? 'Adding…' : 'Add to library'}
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
	legend {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		margin-bottom: 6px;
	}
	label {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--hit);
	}
	input {
		width: 18px;
		height: 18px;
		accent-color: var(--action);
	}
	.devices {
		margin: 8px 0 0 28px;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
		margin-top: 12px;
	}
</style>
