<script lang="ts">
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import Trash from '@lucide/svelte/icons/trash-2';
	import * as api from '#lib/api/index.js';
	import type { IptvProgrammeWatch } from '#lib/api/types.js';

	let { onClose, onchanged }: { onClose: () => void; onchanged: () => void } = $props();

	let watches = $state<IptvProgrammeWatch[] | null>(null);
	let loadError = $state('');
	let pattern = $state('');
	let mode = $state('contains');
	let busy = $state(false);

	async function load() {
		try {
			watches = await api.getIptvWatches();
			loadError = '';
		} catch (e) {
			loadError = errorText(e, 'Could not load your alerts.');
		}
	}
	void load();

	async function add(e: SubmitEvent) {
		e.preventDefault();
		if (!pattern.trim()) return;
		busy = true;
		try {
			await api.createIptvWatch({ title_pattern: pattern.trim(), match_mode: mode });
			pattern = '';
			await load();
			onchanged();
		} catch (err) {
			toasts.error('Could not add that alert', err);
		} finally {
			busy = false;
		}
	}

	async function remove(w: IptvProgrammeWatch) {
		try {
			await api.deleteIptvWatch(w.id);
			await load();
			onchanged();
		} catch (err) {
			toasts.error('Could not remove that alert', err);
		}
	}

	const modeLabel: Record<string, string> = {
		contains: 'Title contains',
		exact: 'Exact title',
		regex: 'Pattern'
	};
</script>

<Modal title="Programme alerts" {onClose} width="520px">
	<p class="muted intro">
		When a programme matching an alert is on or coming up, it shows at the top of IPTV channels.
	</p>
	<form class="add" onsubmit={add}>
		<input
			class="input"
			placeholder="Programme title"
			aria-label="Programme title"
			bind:value={pattern}
		/>
		<select class="select" aria-label="Match" bind:value={mode}>
			<option value="contains">Contains</option>
			<option value="exact">Exact</option>
			<option value="regex">Pattern</option>
		</select>
		<button class="btn btn-primary btn-sm" disabled={busy || !pattern.trim()}>Add</button>
	</form>
	{#if loadError}
		<p class="err" role="alert">{loadError}</p>
	{:else if watches && watches.length === 0}
		<p class="muted">No alerts yet.</p>
	{:else if watches}
		<ul>
			{#each watches as w (w.id)}
				<li>
					<span>
						<strong>{w.title_pattern}</strong>
						<span class="muted">{modeLabel[w.match_mode] ?? w.match_mode}</span>
					</span>
					<button
						class="icon-btn"
						aria-label="Remove alert for {w.title_pattern}"
						onclick={() => remove(w)}
					>
						<Trash size={18} />
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</Modal>

<style>
	.intro {
		margin-bottom: 14px;
	}
	.add {
		display: flex;
		gap: 8px;
		margin-bottom: 14px;
	}
	.add .select {
		width: auto;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: 48px;
		border-bottom: 1px solid var(--line-soft);
	}
	.err {
		color: var(--err);
	}
</style>
