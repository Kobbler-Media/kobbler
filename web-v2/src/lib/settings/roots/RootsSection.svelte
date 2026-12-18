<script lang="ts">
	import { section } from '#lib/settings/fields.js';
	import { onDestroy, onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Plus from '@lucide/svelte/icons/plus';
	import { ApiError } from '#lib/api/client.js';
	import {
		deleteMediaRoot,
		setDefaultMediaRoot,
		triggerMediaRootScan,
		triggerWriteImages,
		triggerWriteSidecars,
		updateMediaRoot
	} from '#lib/api/media-roots.js';
	import type { JobEvent, MediaRoot } from '#lib/api/types.js';
	import { route } from '#lib/shell/link.js';
	import { off, onDebounced } from '#lib/state/events.svelte.js';
	import { toasts, Confirm, Menu, StatusPill, SectionCard, advanced } from '@koblibs/ui';
	import AddRootDialog from './AddRootDialog.svelte';
	import { fileCounts, lastScanLabel, rootJobSettled, rootStatus, typeLabel } from './roots.js';

	let { roots }: { roots: MediaRoot[] } = $props();

	let adding = $state(false);
	let menuFor = $state<string | null>(null);
	let deleting = $state<MediaRoot | null>(null);
	let busy = $state<string | null>(null);

	let handler: ReturnType<typeof onDebounced> | undefined;
	onMount(() => {
		handler = onDebounced('job', (ev: JobEvent) => {
			if (rootJobSettled(ev)) void invalidateAll();
		});
	});
	onDestroy(() => handler && off('job', handler));

	async function act(r: MediaRoot, run: () => Promise<unknown>, done: string, fail: string) {
		busy = r.id;
		try {
			await run();
			await invalidateAll();
			toasts.show(done);
		} catch (e) {
			if (e instanceof ApiError && e.status === 409)
				toasts.show(`${r.name}: ${e.message || 'already queued'}`);
			else toasts.error(fail, e);
		} finally {
			busy = null;
		}
	}

	const scan = (r: MediaRoot) =>
		act(r, () => triggerMediaRootScan(r.id), `Scanning ${r.name}`, `Could not scan ${r.name}`);
	const sidecars = (r: MediaRoot) =>
		act(
			r,
			() => triggerWriteSidecars(r.id),
			`Writing sidecar files for ${r.name}`,
			`Could not write sidecar files for ${r.name}`
		);
	const images = (r: MediaRoot) =>
		act(
			r,
			() => triggerWriteImages(r.id),
			`Saving artwork into ${r.name}`,
			`Could not save artwork for ${r.name}`
		);
	const setDefault = (r: MediaRoot) =>
		act(
			r,
			() => setDefaultMediaRoot(r.id),
			`${r.name} is now the default for ${typeLabel(r.media_type).toLowerCase()}`,
			`Could not make ${r.name} the default`
		);
	const setEnabled = (r: MediaRoot, on: boolean) =>
		act(
			r,
			() => updateMediaRoot(r.id, { enabled: on }),
			`${r.name} turned ${on ? 'on' : 'off'}`,
			`Could not turn ${r.name} ${on ? 'on' : 'off'}`
		);

	async function remove(r: MediaRoot) {
		await deleteMediaRoot(r.id);
		deleting = null;
		await invalidateAll();
		toasts.show(`Removing ${r.name} from the library`);
	}
</script>

<SectionCard {...section('roots')}>
	{#snippet actions()}
		<button class="btn btn-quiet btn-sm" onclick={() => (adding = true)}>
			<Plus size={18} /> Add folder
		</button>
	{/snippet}
	{#if !roots.length}
		<p class="muted none">
			No media folders yet. Add the folders that hold your library and Kobbler will scan them.
		</p>
	{/if}
	<ul class="list">
		{#each roots as r (r.id)}
			{@const st = rootStatus(r)}
			<li class="root" class:off={!r.enabled}>
				<a class="main" href={route('/settings/library/roots/[id]', { id: r.id })}>
					<span class="name">
						{r.name}
						{#if r.is_default}<span class="tag">Default</span>{/if}
					</span>
					<span class="path" title={r.path}>{r.path}</span>
					<span class="meta">
						{[typeLabel(r.media_type), fileCounts(r), lastScanLabel(r.last_scan_at)]
							.filter(Boolean)
							.join(' · ')}
					</span>
					{#if advanced.on}<code class="id">{r.id}</code>{/if}
				</a>
				<span class="side">
					<StatusPill label={st.label} tone={st.tone} />
					<span class="more">
						<button
							class="icon-btn"
							aria-label="More for {r.name}"
							aria-haspopup="menu"
							aria-expanded={menuFor === r.id}
							disabled={busy === r.id}
							onclick={() => (menuFor = menuFor === r.id ? null : r.id)}
						>
							<Ellipsis size={20} />
						</button>
						<Menu
							open={menuFor === r.id}
							onClose={() => (menuFor = null)}
							label="{r.name} actions"
							width="250px"
						>
							<a role="menuitem" href={route('/settings/library/roots/[id]', { id: r.id })}>Open</a>
							<button
								role="menuitem"
								disabled={!r.enabled || r.scan_status === 'scanning'}
								onclick={() => scan(r)}
							>
								Scan now
							</button>
							<button role="menuitem" onclick={() => sidecars(r)}>Write sidecar files</button>
							<button role="menuitem" onclick={() => images(r)}>Save artwork in the folder</button>
							{#if !r.is_default}<button role="menuitem" onclick={() => setDefault(r)}>
									Make default for {typeLabel(r.media_type).toLowerCase()}
								</button>{/if}
							<button role="menuitem" onclick={() => setEnabled(r, !r.enabled)}>
								{r.enabled ? 'Turn off' : 'Turn on'}
							</button>
							<hr />
							<button role="menuitem" class="danger" onclick={() => (deleting = r)}>Remove…</button>
						</Menu>
					</span>
				</span>
			</li>
		{/each}
	</ul>
</SectionCard>

{#if adding}<AddRootDialog onclose={() => (adding = false)} />{/if}

{#if deleting}
	{@const r = deleting}
	<Confirm
		title="Remove {r.name}?"
		message="All {r.media_type === 'tv'
			? 'TV shows'
			: typeLabel(
					r.media_type
				).toLowerCase()} from this folder are removed from the library. Files on disk are not touched."
		confirmLabel="Remove"
		onCancel={() => (deleting = null)}
		onConfirm={() => remove(r)}
	/>
{/if}

<style>
	.none {
		padding: 12px 0;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.root {
		display: flex;
		align-items: center;
		gap: 12px 16px;
		min-height: 48px;
		padding: 12px 0;
		border-top: 1px solid var(--line-soft);
	}
	.root:first-child {
		border-top: 0;
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
		color: inherit;
		border-radius: var(--r1);
	}
	.main:hover .name {
		color: var(--action);
	}
	.name {
		display: flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
	}
	.tag {
		padding: 1px 8px;
		border-radius: var(--pill);
		background: var(--elev3);
		color: var(--text-md);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	.path {
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-family: ui-monospace, monospace;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.meta {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.id {
		font-size: var(--fs-xs);
		color: var(--text-xlo);
	}
	.off .main {
		opacity: 0.6;
	}
	.side {
		flex: none;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.more {
		position: relative;
	}
	.more :global([role='menuitem']:disabled) {
		opacity: 0.45;
	}
	@media (max-width: 600px) {
		.root {
			align-items: flex-start;
		}
		.side {
			flex-direction: column-reverse;
			align-items: flex-end;
		}
	}
</style>
