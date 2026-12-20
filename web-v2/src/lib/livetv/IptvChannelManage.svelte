<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import { route } from '#lib/shell/link.js';
	import { toasts, Confirm, ManageCard } from '@koblibs/ui';
	import IptvChannelPicker from './IptvChannelPicker.svelte';

	let { channel }: { channel: { id: string; name: string; enabled: boolean } } = $props();

	let busy = $state(false);
	let targetId = $state('');
	let targetName = $state('');
	let merging = $state(false);
	const sameChannel = $derived(targetId === channel.id);

	async function toggle() {
		busy = true;
		try {
			await api.updateIptvChannel(channel.id, { enabled: !channel.enabled });
			toasts.show(
				channel.enabled
					? `${channel.name} is hidden`
					: `${channel.name} is back in the channel list`
			);
			await invalidateAll();
		} catch (e) {
			toasts.error(`Could not change ${channel.name}`, e);
		} finally {
			busy = false;
		}
	}

	async function merge() {
		await api.mergeIptvChannels(channel.id, targetId);
		merging = false;
		toasts.show(`Merged ${channel.name} into ${targetName}`);
		await goto(route('/livetv/iptv/[id]', { id: targetId }), { replaceState: true });
	}
</script>

<div class="cards">
	<ManageCard title={channel.enabled ? 'Shown in the channel list' : 'Hidden'}>
		<p class="muted">
			{channel.enabled
				? 'Hide a channel nobody watches to keep it out of the channel list and the guide.'
				: 'This channel is out of the channel list and the guide. Recordings and favourites keep working.'}
		</p>
		<div>
			<button class="btn btn-ghost btn-sm" disabled={busy} onclick={toggle}>
				{channel.enabled ? 'Hide channel' : 'Show channel'}
			</button>
		</div>
	</ManageCard>
	<ManageCard title="Merge with another channel">
		<p class="muted">
			For a duplicate of a channel you already have. Its sources move to the channel you pick, and
			this one goes away.
		</p>
		<IptvChannelPicker bind:id={targetId} bind:name={targetName} label="Merge into" />
		{#if sameChannel}<p class="err" role="alert">Pick a different channel.</p>{/if}
		<div>
			<button
				class="btn btn-danger btn-sm"
				disabled={!targetId || sameChannel}
				onclick={() => (merging = true)}
			>
				Merge…
			</button>
		</div>
	</ManageCard>
</div>

{#if merging}
	<Confirm
		title="Merge {channel.name} into {targetName}?"
		message="Its sources move to {targetName} and {channel.name} is removed. This cannot be undone."
		confirmLabel="Merge"
		onCancel={() => (merging = false)}
		onConfirm={merge}
	/>
{/if}

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr));
		gap: 16px;
		max-width: 860px;
	}
	.muted {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
