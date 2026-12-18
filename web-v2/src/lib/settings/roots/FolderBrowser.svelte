<script lang="ts">
	import { Modal, errorText } from '@koblibs/ui';
	import Folder from '@lucide/svelte/icons/folder';
	import CornerLeftUp from '@lucide/svelte/icons/corner-left-up';
	import { browseDirectories, type DirectoryEntry } from '#lib/api/media-roots.js';
	import { crumbs } from './crumbs.js';

	let {
		path,
		onpick,
		oncancel
	}: { path?: string; onpick: (path: string) => void; oncancel: () => void } = $props();

	let current = $state('/');
	let parent = $state<string | null>(null);
	let dirs = $state<DirectoryEntry[]>([]);
	let loading = $state(true);
	let error = $state('');
	const trail = $derived(crumbs(current));

	async function open(p: string) {
		loading = true;
		error = '';
		try {
			const r = await browseDirectories(p);
			current = r.current_path;
			parent = r.parent_path;
			dirs = r.directories;
		} catch (e) {
			error = errorText(e, 'Could not open that folder.');
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void open(path || '/');
	});
</script>

<Modal title="Choose a folder" onClose={oncancel} width="560px" sheet>
	<nav class="trail" aria-label="Folder path">
		{#each trail as c, i (c.path)}
			{#if i > 1}<span class="sep" aria-hidden="true">/</span>{/if}
			<button
				type="button"
				class="crumb"
				disabled={loading}
				aria-current={c.path === current ? 'location' : undefined}
				onclick={() => open(c.path)}
			>
				{c.name}
			</button>
		{/each}
	</nav>
	{#if error}<p class="err" role="alert">{error}</p>{/if}
	<ul class="list" aria-busy={loading}>
		{#if parent}
			<li>
				<button type="button" class="dir" disabled={loading} onclick={() => parent && open(parent)}>
					<CornerLeftUp size={18} /><span>Up one level</span>
				</button>
			</li>
		{/if}
		{#if loading}
			<li class="note">Loading…</li>
		{:else if !dirs.length && !error}
			<li class="note">No folders inside this one.</li>
		{:else}
			{#each dirs as d (d.path)}
				<li>
					<button type="button" class="dir" onclick={() => open(d.path)}>
						<Folder size={18} /><span>{d.name}</span>
					</button>
				</li>
			{/each}
		{/if}
	</ul>
	{#snippet footer()}
		<code class="picked" title={current}>{current}</code>
		<button type="button" class="btn btn-quiet" onclick={oncancel}>Cancel</button>
		<button
			type="button"
			class="btn btn-primary"
			disabled={loading || !!error}
			onclick={() => onpick(current)}
		>
			Use this folder
		</button>
	{/snippet}
</Modal>

<style>
	.trail {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px;
		margin-bottom: 12px;
	}
	.crumb {
		min-height: var(--hit);
		padding: 0 8px;
		border-radius: var(--r2);
		color: var(--action);
		font-weight: 600;
	}
	.crumb[aria-current] {
		color: var(--text-hi);
	}
	.crumb:hover:not(:disabled) {
		background: var(--elev2);
	}
	.sep {
		color: var(--text-xlo);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
		overflow: hidden;
	}
	.list li + li {
		border-top: 1px solid var(--line-soft);
	}
	.dir {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 48px;
		padding: 0 16px;
		text-align: left;
		color: var(--text-hi);
	}
	.dir :global(svg) {
		flex: none;
		color: var(--text-lo);
	}
	.dir span {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.dir:hover:not(:disabled) {
		background: var(--elev2);
	}
	.note {
		padding: 16px;
		color: var(--text-lo);
		text-align: center;
	}
	.err {
		color: var(--err);
		margin-bottom: 12px;
	}
	.picked {
		margin-right: auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		align-self: center;
	}
	@media (max-width: 640px) {
		.picked {
			display: none;
		}
	}
</style>
