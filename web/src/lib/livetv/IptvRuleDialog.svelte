<script lang="ts">
	import { untrack } from 'svelte';
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { IptvSeriesRuleInfo } from '#lib/api/iptv.js';
	import IptvChannelPicker from './IptvChannelPicker.svelte';

	let {
		rule = null,
		channelName = '',
		onClose,
		onsaved
	}: {
		rule?: IptvSeriesRuleInfo | null;
		channelName?: string;
		onClose: () => void;
		onsaved: () => void;
	} = $props();

	const r0 = untrack(() => rule);
	let pattern = $state(r0?.title_pattern ?? '');
	let channelId = $state(r0?.channel_id ?? '');
	let chName = $state(untrack(() => channelName));
	let newOnly = $state(r0?.record_new_only ?? true);
	let keep = $state<number | null>(r0?.keep_count ?? null);
	let before = $state(Math.round((r0?.pre_padding_secs ?? 120) / 60));
	let after = $state(Math.round((r0?.post_padding_secs ?? 300) / 60));
	let busy = $state(false);
	let tried = $state(false);

	async function save(e: SubmitEvent) {
		e.preventDefault();
		tried = true;
		if (!pattern.trim()) return;
		busy = true;
		const body = {
			title_pattern: pattern.trim(),
			channel_id: channelId || undefined,
			record_new_only: newOnly,
			keep_count: keep ?? undefined,
			pre_padding_secs: before * 60,
			post_padding_secs: after * 60
		};
		try {
			if (r0) await api.updateIptvSeriesRule(r0.id, body);
			else await api.createIptvSeriesRule(body);
			toasts.show(r0 ? 'Series rule saved' : `Recording ${body.title_pattern} from now on`);
			onsaved();
			onClose();
		} catch (err) {
			toasts.error('Could not save the series rule', err);
		} finally {
			busy = false;
		}
	}
</script>

<Modal title={r0 ? 'Edit IPTV series rule' : 'New IPTV series rule'} {onClose} width="520px">
	<form id="iptv-rule" class="form" onsubmit={save}>
		<label><span>Programme title contains</span><input class="input" bind:value={pattern} /></label>
		<IptvChannelPicker bind:id={channelId} bind:name={chName} optional />
		<label class="check"><input type="checkbox" bind:checked={newOnly} /> New episodes only</label>
		<div class="row">
			<label>
				<span>Keep the latest</span><input
					class="input"
					type="number"
					min="1"
					placeholder="All"
					bind:value={keep}
				/>
			</label>
			<label>
				<span>Minutes before</span><input class="input" type="number" min="0" bind:value={before} />
			</label>
			<label>
				<span>Minutes after</span><input class="input" type="number" min="0" bind:value={after} />
			</label>
		</div>
		{#if tried && !pattern.trim()}<p class="err" role="alert">
				Enter the programme title to match.
			</p>{/if}
	</form>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onClose}>Cancel</button>
		<button class="btn btn-primary" form="iptv-rule" disabled={busy}>
			{r0 ? 'Save rule' : 'Create rule'}
		</button>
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
		flex: 1 1 120px;
	}
	label > span {
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.check {
		flex-direction: row;
		align-items: center;
		gap: 10px;
		min-height: 44px;
	}
	.check input {
		width: 20px;
		height: 20px;
	}
	.row {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
	}
	.err {
		color: var(--err);
	}
</style>
