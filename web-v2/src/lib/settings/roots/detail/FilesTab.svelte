<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Confirm, Menu, errorText, toasts } from '@koblibs/ui';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { reinterpretMediaRootFiles } from '#lib/api/media-roots.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { loadAllFiles } from '../sort/allFiles.js';
	import FileBrowser from '../sort/FileBrowser.svelte';
	import type { SortFilter, SortRow } from '../sort/inbox.js';
	import { plural } from './labels.js';

	let {
		root,
		filter,
		version
	}: {
		root: MediaRoot;
		filter?: SortFilter;
		/** Bumped by the page after a job changed files. */
		version: number;
	} = $props();

	let rows = $state.raw<SortRow[] | null>(null);
	let more = $state(true);
	let loadError = $state('');
	let toolsOpen = $state(false);
	let asking = $state(false);

	let gen = 0;
	async function load() {
		const mine = ++gen;
		try {
			await loadAllFiles(root, (next, done) => {
				// On a reload the old list stays until everything is here, so nothing jumps.
				if (mine !== gen || (rows && !more && !done)) return;
				rows = next;
				more = !done;
			});
			if (mine === gen) loadError = '';
		} catch (e) {
			if (mine === gen) loadError = errorText(e, 'Could not load the files.');
		}
	}

	const rootId = $derived(root.id);
	$effect(() => {
		void [rootId, version];
		void load();
	});

	const changed = async () => void (await Promise.all([load(), invalidateAll()]));
	const unread = $derived(
		(rows ?? []).filter((r) => ['none', 'check', 'ready'].includes(r.kind)).length
	);
</script>

{#if loadError}
	<p class="err" role="alert">
		Could not load the files: {loadError}
		<button type="button" class="btn btn-quiet btn-sm" onclick={load}>Try again</button>
	</p>
{:else if !rows || (more && !rows.length)}
	<p class="muted">Loading…</p>
{:else if !rows.length}
	<p class="muted">No files here yet. They show up after a scan.</p>
{:else}
	<FileBrowser {root} {rows} startFilter={filter} onchanged={changed}>
		{#snippet tools()}
			<div class="more">
				<button
					type="button"
					class="icon-btn"
					aria-label="More file actions"
					aria-haspopup="menu"
					aria-expanded={toolsOpen}
					onclick={() => (toolsOpen = !toolsOpen)}
				>
					<Ellipsis size={20} />
				</button>
				<Menu open={toolsOpen} onClose={() => (toolsOpen = false)} label="File list actions">
					<button role="menuitem" type="button" disabled={!unread} onclick={() => (asking = true)}>
						Read all names again<span class="hint">{unread.toLocaleString()}</span>
					</button>
				</Menu>
			</div>
		{/snippet}
	</FileBrowser>
	{#if more}<p class="muted">Loading the files already in the library…</p>{/if}
{/if}

{#if asking}
	<Confirm
		title="Read file names again?"
		message="What was read from the names of {plural(
			unread,
			'file'
		)} not yet in the library is cleared, match suggestions included. Then they are read and matched again."
		confirmLabel="Read again"
		danger={false}
		onCancel={() => (asking = false)}
		onConfirm={async () => {
			try {
				const r = await reinterpretMediaRootFiles(root.id);
				toasts.show(`Reading ${plural(r.count, 'file name')} again`);
				asking = false;
				await changed();
			} catch (e) {
				toasts.error('Could not read the names again', e);
				throw e;
			}
		}}
	/>
{/if}

<style>
	.more {
		position: relative;
	}
	.err {
		color: var(--err);
	}
</style>
