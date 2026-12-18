<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { Modal, toasts } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { KobloadQualityProfile, TvShow } from '#lib/api/index.js';
	import { formatBytes } from '#lib/media/format.js';
	import { AUTO_WANT } from './episodes.js';
	import { deleteShows } from './bulkDelete.js';

	let {
		selected,
		onselectall,
		onclear,
		ondone
	}: {
		selected: TvShow[];
		onselectall: () => void;
		onclear: () => void;
		ondone: () => Promise<void> | void;
	} = $props();

	let profiles = $state<KobloadQualityProfile[]>([]);
	let busy = $state(false);
	let confirmDelete = $state(false);
	let withFiles = $state(false);
	let progress = $state(0);
	let failed = $state<{ title: string; reason: string }[]>([]);

	$effect(() => {
		api
			.getKobloadQualityProfiles()
			.then((p) => (profiles = p.filter((x) => x.media_kind === 'tv')))
			.catch(() => (profiles = []));
	});

	async function apply(updates: { auto_want_mode?: string; quality_profile_id?: string | null }) {
		busy = true;
		try {
			await api.bulkUpdateTvShows(
				selected.map((s) => s.id),
				updates
			);
			toasts.show(`Updated ${selected.length} show${selected.length === 1 ? '' : 's'}`);
			await ondone();
		} catch (e) {
			toasts.error('Could not update those shows', e);
		} finally {
			busy = false;
		}
	}

	async function remove() {
		busy = true;
		progress = 0;
		const ids = selected.map((s) => s.id);
		const r = await deleteShows(ids, withFiles, (n) => (progress = n));
		busy = false;
		const freed = r.bytesFreed ? `, freed ${formatBytes(r.bytesFreed)}` : '';
		const msg = `Deleted ${r.deleted} show${r.deleted === 1 ? '' : 's'}${freed}`;
		if (r.error) toasts.error(`${msg}, then stopped`, new Error(r.error));
		else toasts.show(msg);
		failed = r.failed;
		if (!failed.length) confirmDelete = false;
		await ondone();
	}
</script>

<div class="bulk" role="toolbar" aria-label="Selected shows">
	<span class="count">{selected.length} selected</span>
	<button class="btn btn-quiet btn-sm" onclick={onselectall}>Select all loaded</button>
	<select
		class="select"
		aria-label="Set auto-want"
		disabled={busy || !selected.length}
		value=""
		onchange={(e) => {
			const v = e.currentTarget.value;
			e.currentTarget.value = '';
			if (v) void apply({ auto_want_mode: v });
		}}
	>
		<option value="">Set auto-want…</option>
		{#each AUTO_WANT as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
	</select>
	{#if profiles.length}
		<select
			class="select"
			aria-label="Set quality profile"
			disabled={busy || !selected.length}
			value=""
			onchange={(e) => {
				const v = e.currentTarget.value;
				e.currentTarget.value = '';
				if (v) void apply({ quality_profile_id: v === 'default' ? null : v });
			}}
		>
			<option value="">Set quality profile…</option>
			<option value="default">Default</option>
			{#each profiles as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
		</select>
	{/if}
	{#if auth.isAdmin}<button
			class="btn btn-quiet btn-sm danger-text"
			disabled={busy || !selected.length}
			onclick={() => {
				failed = [];
				withFiles = false;
				confirmDelete = true;
			}}
		>
			Delete…
		</button>{/if}
	<button class="btn btn-ghost btn-sm" onclick={onclear}>Done</button>
</div>

{#if confirmDelete}
	<Modal
		title="Delete {selected.length} show{selected.length === 1 ? '' : 's'}?"
		onClose={() => !busy && (confirmDelete = false)}
		width="460px"
	>
		{#if failed.length}
			<p>These could not be deleted:</p>
			<ul class="failed">
				{#each failed as f (f.title)}<li>
						<strong>{f.title}</strong> <span class="muted">{f.reason}</span>
					</li>{/each}
			</ul>
		{:else}
			<p class="muted">
				They leave your library, with their seasons and episodes. Watch history is kept.
			</p>
			<label class="check">
				<input type="checkbox" bind:checked={withFiles} disabled={busy} /> Also delete their files from
				disk
			</label>
		{/if}
		{#snippet footer()}
			{#if failed.length}
				<button class="btn btn-primary" onclick={() => (confirmDelete = false)}>Close</button>
			{:else}
				<button class="btn btn-quiet" disabled={busy} onclick={() => (confirmDelete = false)}>
					Cancel
				</button>
				<button class="btn btn-danger" disabled={busy} onclick={remove}>
					{busy
						? `${progress} of ${selected.length}`
						: withFiles
							? 'Delete with files'
							: 'Remove from library'}
				</button>
			{/if}
		{/snippet}
	</Modal>
{/if}

<style>
	.bulk {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px;
		padding: 10px 12px;
		margin-bottom: 16px;
		border-radius: var(--r3);
		background: var(--elev2);
		position: sticky;
		top: calc(var(--topbar-h) + 8px);
		z-index: var(--z-content);
	}
	.bulk .select {
		width: auto;
		min-height: var(--hit);
	}
	.count {
		font-weight: 650;
		margin-right: 8px;
	}
	.danger-text {
		color: var(--err);
	}
	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--hit);
		margin-top: 12px;
	}
	.failed {
		margin: 8px 0 0;
		padding-left: 18px;
	}
</style>
