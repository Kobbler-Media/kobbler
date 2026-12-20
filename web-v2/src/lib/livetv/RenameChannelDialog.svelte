<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { GuideChannel } from './guide.js';

	let {
		channel,
		onClose,
		onsaved
	}: { channel: GuideChannel; onClose: () => void; onsaved: () => void } = $props();

	// svelte-ignore state_referenced_locally
	let name = $state(channel.name);
	let busy = $state(false);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		const next = name.trim();
		if (!next) return;
		busy = true;
		try {
			if (channel.source === 'tuner')
				await api.updateLivetvChannel(channel.id, { display_name: next });
			else await api.updateIptvChannel(channel.id, { name: next });
			onClose();
			onsaved();
		} catch (err) {
			toasts.error(`Could not rename ${channel.name}`, err);
		} finally {
			busy = false;
		}
	}
</script>

<Modal title="Rename channel" {onClose} width="420px">
	<form onsubmit={save}>
		<input class="input" aria-label="Channel name" maxlength="120" bind:value={name} />
		<div class="acts">
			<button type="button" class="btn btn-quiet" onclick={onClose}>Cancel</button>
			<button class="btn btn-primary" disabled={busy || !name.trim()}>Save</button>
		</div>
	</form>
</Modal>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.input {
		width: 100%;
	}
	.acts {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
</style>
