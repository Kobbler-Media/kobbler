<script lang="ts">
	import { Modal, Switch, Confirm, toasts, errorText } from '@koblibs/ui';
	import {
		getSyncProviders,
		updateSyncProvider,
		type SyncProviderSettings
	} from '#lib/api/settings.js';
	import type { Settled } from '#lib/manage/settle.js';
	import { trackerInfo, trackerStatus } from './trackers.js';

	let { initial }: { initial: Settled<SyncProviderSettings[]> } = $props();

	let providers = $state<SyncProviderSettings[]>([]);
	let keyFor = $state<SyncProviderSettings | null>(null);
	let dropFor = $state<SyncProviderSettings | null>(null);
	let key = $state('');
	let busy = $state(false);
	let error = $state('');

	$effect(() => {
		if (initial.ok) providers = initial.value;
	});

	async function save(p: SyncProviderSettings, body: { enabled?: boolean; api_key?: string }) {
		await updateSyncProvider(p.provider_type, body);
		providers = await getSyncProviders();
	}

	async function toggle(p: SyncProviderSettings, on: boolean) {
		busy = true;
		try {
			await save(p, { enabled: on });
		} catch (e) {
			toasts.error(`Could not change ${trackerInfo(p.provider_type).name}`, e);
		} finally {
			busy = false;
		}
	}

	async function connect(e: Event) {
		e.preventDefault();
		if (!keyFor || !key.trim()) return;
		busy = true;
		error = '';
		try {
			await save(keyFor, { api_key: key.trim(), enabled: true });
			toasts.show(`${trackerInfo(keyFor.provider_type).name} connected`);
			keyFor = null;
		} catch (err) {
			error = errorText(err, 'That key did not work.');
		} finally {
			busy = false;
		}
	}

	async function disconnect(p: SyncProviderSettings) {
		await save(p, { api_key: '', enabled: false });
		dropFor = null;
		toasts.show(`${trackerInfo(p.provider_type).name} disconnected`);
	}

	function openKey(p: SyncProviderSettings) {
		key = '';
		error = '';
		keyFor = p;
	}
</script>

{#if !initial.ok}
	<p class="err">Couldn't load your reading trackers: {initial.error}</p>
{:else if providers.length === 0}
	<p class="hint">No reading trackers are available on this server.</p>
{:else}
	{#each providers as p (p.provider_type)}
		{const info = $derived(trackerInfo(p.provider_type))}
		<div class="row">
			<div>
				<strong>{info.name}</strong> <span class="hint">· {trackerStatus(p)}</span>
				<p class="hint">{info.what}</p>
			</div>
			<div class="ctl">
				{#if p.has_api_key}
					<Switch
						label="Send reading to {info.name}"
						checked={p.enabled}
						disabled={busy}
						onchange={(v) => toggle(p, v)}
					/>
					<button class="btn btn-quiet btn-sm" onclick={() => openKey(p)}>Change key</button>
					<button class="btn btn-quiet btn-sm danger" onclick={() => (dropFor = p)}>
						Disconnect
					</button>
				{:else}
					<button class="btn btn-quiet btn-sm" onclick={() => openKey(p)}>Connect</button>
				{/if}
			</div>
		</div>
	{/each}
{/if}

{#if keyFor}
	{const info = $derived(trackerInfo(keyFor.provider_type))}
	<Modal title="Connect {info.name}" onClose={() => (keyFor = null)} width="460px">
		<form id="tracker-key" onsubmit={connect}>
			<label class="field">
				<span>Your {info.name} API key</span>
				<input class="input" type="password" autocomplete="off" bind:value={key} />
			</label>
			{#if info.keyUrl}<p class="hint">
					Copy it from <a href={info.keyUrl} target="_blank" rel="noopener">
						your {info.name} account
					</a>.
				</p>{/if}
			{#if error}<p class="err" role="alert">{error}</p>{/if}
		</form>
		{#snippet footer()}
			<button class="btn btn-quiet" onclick={() => (keyFor = null)} disabled={busy}>Cancel</button>
			<button
				class="btn btn-primary"
				type="submit"
				form="tracker-key"
				disabled={busy || !key.trim()}
			>
				{busy ? 'Connecting…' : 'Connect'}
			</button>
		{/snippet}
	</Modal>
{/if}

{#if dropFor}
	{const p = $derived(dropFor)}
	<Confirm
		title="Disconnect {trackerInfo(p.provider_type).name}?"
		message="Your key is removed and nothing more is sent. What is already on {trackerInfo(
			p.provider_type
		).name} stays there."
		confirmLabel="Disconnect"
		onCancel={() => (dropFor = null)}
		onConfirm={() => disconnect(p)}
	/>
{/if}

<style>
	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		gap: 12px 24px;
		min-height: 56px;
		padding: 12px 0;
		border-bottom: 1px solid var(--line-soft);
	}
	.row > div:first-child {
		flex: 1 1 240px;
	}
	.ctl {
		display: flex;
		gap: 8px;
		align-items: center;
		flex-wrap: wrap;
	}
	.hint {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.hint a {
		color: var(--action);
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin-bottom: 8px;
	}
	.danger,
	.err {
		color: var(--err);
	}
	.err {
		font-size: var(--fs-sm);
	}
</style>
