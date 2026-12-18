<script lang="ts">
	import { untrack } from 'svelte';
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import IptvChannelPicker from './IptvChannelPicker.svelte';
	import { slotProblem, toLocalInput } from './schedule.js';

	let {
		channel = null,
		onClose,
		onsaved
	}: {
		channel?: { id: string; name: string } | null;
		onClose: () => void;
		onsaved: () => void;
	} = $props();

	const start = Math.ceil(Date.now() / 300_000) * 300_000;
	const fixed = untrack(() => channel);
	let channelId = $state(fixed?.id ?? '');
	let channelName = $state(fixed?.name ?? '');
	let title = $state('');
	let from = $state(toLocalInput(start));
	let to = $state(toLocalInput(start + 3_600_000));
	let busy = $state(false);
	let tried = $state(false);

	const problem = $derived(slotProblem({ channelId, title, start: from, end: to }));

	async function save(e: SubmitEvent) {
		e.preventDefault();
		tried = true;
		if (problem) return;
		busy = true;
		try {
			await api.createIptvRecording({
				channel_id: channelId,
				title: title.trim(),
				start_time: new Date(from).toISOString(),
				end_time: new Date(to).toISOString()
			});
			toasts.show(`Recording ${title.trim()} on ${channelName}`);
			onsaved();
			onClose();
		} catch (err) {
			toasts.error('Could not schedule that recording', err);
		} finally {
			busy = false;
		}
	}
</script>

<Modal title="Record a time slot" {onClose} width="520px">
	<form id="slot-form" class="form" onsubmit={save}>
		{#if channel}
			<p><span class="muted">Channel</span> {channel.name}</p>
		{:else}
			<IptvChannelPicker bind:id={channelId} bind:name={channelName} />
		{/if}
		<label>
			<span>Title</span><input
				class="input"
				bind:value={title}
				placeholder="What you're recording"
			/>
		</label>
		<div class="two">
			<label>
				<span>Starts</span><input class="input" type="datetime-local" bind:value={from} />
			</label>
			<label><span>Ends</span><input class="input" type="datetime-local" bind:value={to} /></label>
		</div>
		{#if tried && problem}<p class="err" role="alert">{problem}</p>{/if}
	</form>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose}>Cancel</button>
		<button class="btn btn-primary" form="slot-form" disabled={busy}>Schedule</button>
	{/snippet}
</Modal>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		flex: 1;
	}
	label > span {
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.two {
		display: flex;
		gap: 12px;
		flex-wrap: wrap;
	}
	.err {
		color: var(--err);
	}
</style>
