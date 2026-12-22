<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Modal, Confirm, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { LivetvDiscoveredTuner, LivetvTuner } from '#lib/api/types.js';
	import { dayLabel, clock } from './guide.js';

	let {
		tuners,
		inUse,
		bare = false
	}: {
		tuners: LivetvTuner[];
		inUse: number | null;
		/** Inside a dialog that already has the title and the frame. */
		bare?: boolean;
	} = $props();

	let adding = $state(false);
	let url = $state('');
	let found = $state<LivetvDiscoveredTuner[] | null>(null);
	let busy = $state('');
	let removing = $state<LivetvTuner | null>(null);

	const when = (t: string | null) => (t ? `${dayLabel(t)} ${clock(t)}` : 'never');

	async function act(key: string, fn: () => Promise<unknown>, done: string) {
		busy = key;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = '';
		}
	}

	async function discover() {
		busy = 'discover';
		try {
			found = (await api.discoverLivetvTuners()).candidates ?? [];
		} catch (e) {
			toasts.error('Could not search the network for tuners', e);
		} finally {
			busy = '';
		}
	}

	async function add(base: string) {
		await act('add', () => api.addLivetvTuner(base), 'Tuner added, scanning channels');
		adding = false;
		url = '';
		found = null;
	}
</script>

<section class={['card', { bare }]}>
	<div class="head">
		{#if !bare}<h2>Tuners</h2>{/if}
		<button class="btn btn-quiet btn-sm" onclick={() => (adding = true)}>Add a tuner</button>
	</div>
	{#if tuners.length === 0}
		<p class="muted">
			No tuner yet. Add an HDHomeRun on your network to watch and record antenna TV.
		</p>
	{/if}
	{#each tuners as t (t.id)}
		<div class="tuner">
			<div class="info">
				<strong>{t.friendly_name || t.model_number || t.device_id}</strong>
				<span class="muted">
					{t.tuner_count} tuners · {t.enabled_channel_count} of {t.channel_count} channels on{inUse !=
					null
						? ` · ${inUse} in use`
						: ''}
				</span>
				<span class="muted">
					Scanned {when(t.last_scan_at)} · guide {when(t.last_guide_sync_at)}
				</span>
			</div>
			<div class="acts">
				<button
					class="btn btn-quiet btn-sm"
					disabled={!!busy}
					onclick={() =>
						act(`scan-${t.id}`, () => api.scanLivetvTuner(t.id), 'Channel scan started')}
				>
					Rescan channels
				</button>
				<button
					class="btn btn-quiet btn-sm"
					disabled={!!busy}
					onclick={() =>
						act(`guide-${t.id}`, () => api.syncLivetvGuide(t.id), 'Guide refresh started')}
				>
					Refresh guide
				</button>
				<button
					class="btn btn-quiet btn-sm danger"
					disabled={!!busy}
					onclick={() => (removing = t)}
				>
					Remove
				</button>
			</div>
		</div>
	{/each}
</section>

{#if adding}
	<Modal title="Add a tuner" onClose={() => (adding = false)} width="520px">
		<div class="add">
			<button class="btn btn-quiet" disabled={busy === 'discover'} onclick={discover}>
				{busy === 'discover' ? 'Searching' : 'Find tuners on the network'}
			</button>
			{#if found}
				{#if found.length === 0}<p class="muted">
						No tuners answered. Enter its address instead.
					</p>{/if}
				<ul>
					{#each found as f (f.device_id)}
						<li>
							<span>
								<strong>{f.device_id}</strong> <span class="muted">{f.local_ip ?? f.base_url}</span>
							</span>
							{#if f.already_added}<span class="muted">Added</span>{:else}<button
									class="btn btn-primary btn-sm"
									disabled={busy === 'add'}
									onclick={() => add(f.base_url)}
								>
									Add
								</button>{/if}
						</li>
					{/each}
				</ul>
			{/if}
			<form
				onsubmit={(e) => {
					e.preventDefault();
					if (url.trim()) void add(url.trim());
				}}
			>
				<label>
					<span>Or its address</span><input
						class="input"
						placeholder="http://192.168.1.50"
						bind:value={url}
					/>
				</label>
				<button class="btn btn-primary btn-sm" disabled={!url.trim() || busy === 'add'}>Add</button>
			</form>
		</div>
	</Modal>
{/if}

{#if removing}
	{const t = $derived(removing)}
	<Confirm
		title="Remove {t.friendly_name || t.device_id}?"
		message="Its channels, guide and scheduled recordings go with it. Finished recordings stay. If it is busy right now it is removed anyway."
		confirmLabel="Remove tuner"
		onCancel={() => (removing = null)}
		onConfirm={async () => {
			await api.deleteLivetvTuner(t.id, true);
			removing = null;
			toasts.show('Tuner removed');
			await invalidateAll();
		}}
	/>
{/if}

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 18px 20px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		margin-bottom: 24px;
	}
	.bare {
		padding: 0;
		border: 0;
		background: none;
		margin: 0;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	h2 {
		font-size: var(--fs-lg);
	}
	.tuner {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
		justify-content: space-between;
		padding-top: 12px;
		border-top: 1px solid var(--line-soft);
	}
	.info {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.info .muted {
		font-size: var(--fs-sm);
	}
	.acts {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.danger {
		color: var(--err);
	}
	.add {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.add ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.add li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 48px;
		border-bottom: 1px solid var(--line-soft);
	}
	form {
		display: flex;
		gap: 8px;
		align-items: flex-end;
	}
	label {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	label span {
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
</style>
