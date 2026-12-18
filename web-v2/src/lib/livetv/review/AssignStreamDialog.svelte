<script lang="ts">
	import { Modal } from '@koblibs/ui';
	import IptvChannelPicker from '#lib/livetv/IptvChannelPicker.svelte';

	let {
		stream,
		onClose,
		onAssign
	}: {
		stream: string;
		onClose: () => void;
		onAssign: (channel: { id: string; name: string }) => Promise<void>;
	} = $props();

	let id = $state('');
	let name = $state('');
	let busy = $state(false);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!id) return;
		busy = true;
		try {
			await onAssign({ id, name });
			onClose();
		} finally {
			busy = false;
		}
	}
</script>

<Modal title="Add to a channel" {onClose} width="480px">
	<form id="assign-form" class="form" onsubmit={save}>
		<p class="muted">{stream} becomes another source for the channel you pick.</p>
		<IptvChannelPicker bind:id bind:name />
	</form>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose}>Cancel</button>
		<button class="btn btn-primary" form="assign-form" disabled={!id || busy}>
			Add to channel
		</button>
	{/snippet}
</Modal>

<style>
	.form {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-height: 220px;
	}
</style>
