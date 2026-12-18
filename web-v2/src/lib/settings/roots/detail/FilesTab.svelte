<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Folder from '@lucide/svelte/icons/folder';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import Search from '@lucide/svelte/icons/search';
	import {
		addMediaRootFileToLibrary,
		bulkIgnoreMediaRootFiles,
		bulkRematchMediaRootFiles,
		directoryAction,
		ignoreMediaRootFile,
		listMediaRootDirectories,
		listMediaRootFilesLite,
		reinterpretMediaRootFiles,
		rematchMediaRootFile,
		searchMediaRootFiles
	} from '#lib/api/media-roots.js';
	import type { DirectoryEntry, MediaRoot } from '#lib/api/types.js';
	import { toasts, Confirm, Menu, SectionCard, errorText } from '@koblibs/ui';
	import { crumbs } from '../crumbs.js';
	import FileItem from './FileItem.svelte';
	import {
		STATUS_FILTERS,
		needsMatch,
		plural,
		rowFromLite,
		rowFromSearch,
		statusLabel,
		type FileRow
	} from './labels.js';

	let {
		root,
		counts,
		status = $bindable(''),
		version,
		oninfo,
		onresolve,
		onreassign
	}: {
		root: MediaRoot;
		counts: Record<string, number>;
		status?: string;
		/** Bumped by the page after a dialog changed files. */
		version: number;
		oninfo: (id: string) => void;
		onresolve: (ids: string[], label: string) => void;
		onreassign: (ids: string[], label: string) => void;
	} = $props();

	const PAGE = 50;
	const SEARCH_PAGE = 100;

	let mode = $state<'list' | 'folders'>('list');
	let dir = $state('');
	let query = $state('');
	let activeQuery = $state('');
	let rows = $state<FileRow[]>([]);
	let dirs = $state<DirectoryEntry[]>([]);
	let total = $state(0);
	let more = $state(false);
	let loading = $state(true);
	let loadError = $state('');
	let selected = $state(new Set<string>());
	let busy = $state(false);
	let toolsOpen = $state(false);
	let dirMenu = $state('');
	let asking = $state<{
		title: string;
		message: string;
		label: string;
		run: () => Promise<void>;
	} | null>(null);

	const allCount = $derived(Object.values(counts).reduce((a, b) => a + b, 0));
	const shown = $derived(activeQuery && status ? rows.filter((r) => r.status === status) : rows);
	const trail = $derived(
		crumbs('/' + dir).map((c, i) => ({
			name: i === 0 ? 'All folders' : c.name,
			path: c.path.slice(1)
		}))
	);
	const allSelected = $derived(shown.length > 0 && shown.every((r) => selected.has(r.id)));

	let gen = 0;
	async function load(append = false) {
		const g = ++gen;
		loading = true;
		loadError = '';
		const offset = append ? rows.length : 0;
		try {
			if (activeQuery) {
				const hits = await searchMediaRootFiles(root.id, activeQuery, SEARCH_PAGE, offset);
				if (g !== gen) return;
				rows = append ? [...rows, ...hits.map(rowFromSearch)] : hits.map(rowFromSearch);
				dirs = [];
				more = hits.length === SEARCH_PAGE;
				total = rows.length;
			} else if (mode === 'folders') {
				const [d, f] = await Promise.all([
					append ? Promise.resolve(dirs) : listMediaRootDirectories(root.id, dir || undefined),
					listMediaRootFilesLite(root.id, {
						directory: dir,
						status: status || undefined,
						limit: PAGE,
						offset
					})
				]);
				if (g !== gen) return;
				dirs = [...d].sort((a, b) => a.name.localeCompare(b.name));
				const items = f.items.map(rowFromLite);
				rows = append ? [...rows, ...items] : items;
				more = f.items.length === PAGE;
				total = rows.length;
			} else {
				const f = await listMediaRootFilesLite(root.id, {
					status: status || undefined,
					limit: PAGE,
					offset
				});
				if (g !== gen) return;
				const items = f.items.map(rowFromLite);
				rows = append ? [...rows, ...items] : items;
				dirs = [];
				total = f.total_count;
				more = rows.length < f.total_count;
			}
			if (!append) selected = new Set();
		} catch (e) {
			if (g !== gen) return;
			loadError = errorText(e, 'Could not load the files.');
		} finally {
			if (g === gen) loading = false;
		}
	}

	$effect(() => {
		void [root.id, status, mode, dir, activeQuery, version];
		void load();
	});

	let timer: ReturnType<typeof setTimeout> | undefined;
	function onQuery(v: string) {
		query = v;
		clearTimeout(timer);
		timer = setTimeout(() => (activeQuery = v.trim()), 300);
	}

	function toggle(id: string, on: boolean) {
		const next = new Set(selected);
		if (on) next.add(id);
		else next.delete(id);
		selected = next;
	}

	async function act(fn: () => Promise<unknown>, done: string, failed: string) {
		busy = true;
		try {
			await fn();
			toasts.show(done);
			await Promise.all([invalidateAll(), load()]);
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = false;
		}
	}

	const label = (ids: string[]) =>
		ids.length === 1
			? (rows.find((r) => r.id === ids[0])?.name ?? '1 file')
			: plural(ids.length, 'file');

	function bulk(kind: 'ignore' | 'rematch') {
		const ids = [...selected];
		const n = plural(ids.length, 'file');
		if (kind === 'ignore')
			void act(() => bulkIgnoreMediaRootFiles(ids), `Ignored ${n}`, 'Could not ignore those files');
		else
			void act(
				() => bulkRematchMediaRootFiles(ids),
				`Matching ${n} again`,
				'Could not match those files again'
			);
	}

	// Without a filter the server skips added, ignored and waiting files.
	const rereadCount = $derived(
		status
			? (counts[status] ?? 0)
			: allCount - (counts.added ?? 0) - (counts.ignored ?? 0) - (counts.pending ?? 0)
	);

	function reinterpret() {
		const which = status
			? `${statusLabel(status).toLowerCase()} files`
			: 'files not yet in the library';
		asking = {
			title: 'Read file names again?',
			message: `What was read from the names of ${plural(rereadCount, 'file')} (${which}) and their match suggestions is cleared, then they are read and matched again.${status === 'added' ? ' Titles already in the library stay, but these files go back to waiting until they match again.' : ''}`,
			label: 'Read again',
			run: async () => {
				const r = await reinterpretMediaRootFiles(root.id, status || undefined);
				toasts.show(`Reading ${plural(r.count, 'file name')} again`);
				await Promise.all([invalidateAll(), load()]);
			}
		};
	}

	function folderAction(d: DirectoryEntry, action: 'ignore' | 'rematch') {
		asking = {
			title:
				action === 'ignore'
					? `Ignore everything in ${d.name}?`
					: `Match everything in ${d.name} again?`,
			message:
				action === 'ignore'
					? `All ${plural(d.file_count, 'file')} in this folder and the folders inside it are ignored. Titles already in the library stay.`
					: `All ${plural(d.file_count, 'file')} in this folder and the folders inside it are matched again from scratch.`,
			label: action === 'ignore' ? 'Ignore folder' : 'Match again',
			run: async () => {
				const r = await directoryAction(root.id, d.path, action);
				toasts.show(
					action === 'ignore'
						? `Ignored ${plural(r.count, 'file')}`
						: `Matching ${plural(r.count, 'file')} again`
				);
				await Promise.all([invalidateAll(), load()]);
			}
		};
	}
</script>

<SectionCard id="root-file-list" title="Files">
	{#snippet actions()}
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
				<button role="menuitem" type="button" disabled={!rereadCount} onclick={reinterpret}>
					Read {status ? statusLabel(status).toLowerCase() + ' ' : ''}file names again<span
						class="hint"
					>
						{rereadCount}
					</span>
				</button>
			</Menu>
		</div>
	{/snippet}

	<div class="tools">
		<label class="search">
			<Search size={18} />
			<span class="sr-only">Search files</span>
			<input
				class="input"
				type="search"
				placeholder="Search file names"
				value={query}
				oninput={(e) => onQuery(e.currentTarget.value)}
			/>
		</label>
		<div class="seg" role="group" aria-label="View">
			<button type="button" aria-pressed={mode === 'list'} onclick={() => (mode = 'list')}>
				All files
			</button>
			<button type="button" aria-pressed={mode === 'folders'} onclick={() => (mode = 'folders')}>
				By folder
			</button>
		</div>
	</div>

	<div class="chips" role="group" aria-label="Filter by status">
		<button type="button" class="chip" aria-pressed={status === ''} onclick={() => (status = '')}>
			All <span>{allCount.toLocaleString()}</span>
		</button>
		{#each STATUS_FILTERS as s (s)}
			{#if counts[s]}
				<button type="button" class="chip" aria-pressed={status === s} onclick={() => (status = s)}>
					{statusLabel(s)} <span>{counts[s].toLocaleString()}</span>
				</button>
			{/if}
		{/each}
	</div>

	{#if mode === 'folders' && !activeQuery}
		<nav class="trail" aria-label="Folder">
			{#each trail as c, i (c.path)}
				{#if i > 0}<span class="sep" aria-hidden="true">/</span>{/if}
				<button
					type="button"
					class="crumb"
					aria-current={c.path === dir ? 'location' : undefined}
					onclick={() => (dir = c.path)}
				>
					{c.name}
				</button>
			{/each}
		</nav>
	{/if}

	{#if selected.size}
		<div class="bulk" role="toolbar" aria-label="Selected files">
			<span class="count">{selected.size} selected</span>
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={busy}
				onclick={() => onresolve([...selected], label([...selected]))}
			>
				Find a match
			</button>
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={busy}
				onclick={() => onreassign([...selected], label([...selected]))}
			>
				Match to a title
			</button>
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={busy}
				onclick={() => bulk('rematch')}
			>
				Match again
			</button>
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={busy}
				onclick={() => bulk('ignore')}
			>
				Ignore
			</button>
			<button type="button" class="btn btn-quiet btn-sm" onclick={() => (selected = new Set())}>
				Clear
			</button>
		</div>
	{/if}

	{#if loadError}
		<p class="err" role="alert">
			Could not load the files: {loadError}
			<button type="button" class="btn btn-quiet btn-sm" onclick={() => load()}>Try again</button>
		</p>
	{:else}
		<div class="head">
			<label class="all">
				<input
					type="checkbox"
					checked={allSelected}
					disabled={!shown.length}
					onchange={() => (selected = allSelected ? new Set() : new Set(shown.map((r) => r.id)))}
				/>
				<span>Select all</span>
			</label>
			<button
				type="button"
				class="link"
				disabled={!shown.some((r) => needsMatch(r.status))}
				onclick={() =>
					(selected = new Set(shown.filter((r) => needsMatch(r.status)).map((r) => r.id)))}
			>
				Select files that need a match
			</button>
			<span class="muted shown">
				{#if loading}Loading…{:else if activeQuery}{plural(
						shown.length,
						'result'
					)}{:else if mode === 'list'}Showing {rows.length.toLocaleString()} of {total.toLocaleString()}{/if}
			</span>
		</div>
		<ul class="list" aria-busy={loading}>
			{#each dirs as d (d.path)}
				<li class="dir">
					<button type="button" class="dirbtn" onclick={() => (dir = d.path)}>
						<Folder size={20} />
						<span class="dname">{d.name}</span>
						<span class="muted dsub">
							{plural(d.file_count, 'file')}{d.unmatched_count + d.ambiguous_count
								? ` · ${d.unmatched_count + d.ambiguous_count} need a match`
								: ''}{d.review_count ? ` · ${d.review_count} ready to add` : ''}
						</span>
					</button>
					<div class="more">
						<button
							type="button"
							class="icon-btn"
							aria-label="More for {d.name}"
							aria-haspopup="menu"
							aria-expanded={dirMenu === d.path}
							onclick={() => (dirMenu = dirMenu === d.path ? '' : d.path)}
						>
							<Ellipsis size={20} />
						</button>
						<Menu open={dirMenu === d.path} onClose={() => (dirMenu = '')} label="Folder actions">
							<button role="menuitem" type="button" onclick={() => folderAction(d, 'rematch')}>
								Match everything again
							</button>
							<hr />
							<button
								role="menuitem"
								type="button"
								class="danger"
								onclick={() => folderAction(d, 'ignore')}
							>
								Ignore this folder
							</button>
						</Menu>
					</div>
				</li>
			{/each}
			{#each shown as row (row.id)}
				<FileItem
					{row}
					rootPath={root.path}
					selected={selected.has(row.id)}
					{busy}
					onselect={(on) => toggle(row.id, on)}
					oninfo={() => oninfo(row.id)}
					onresolve={() => onresolve([row.id], row.name)}
					onreassign={() => onreassign([row.id], row.name)}
					onadd={() =>
						act(
							() => addMediaRootFileToLibrary(row.id),
							`Added ${row.name}`,
							'Could not add that file'
						)}
					onrematch={() =>
						act(
							() => rematchMediaRootFile(row.id),
							`Matching ${row.name} again`,
							'Could not match that file again'
						)}
					onignore={() =>
						act(
							() => ignoreMediaRootFile(row.id),
							`Ignored ${row.name}`,
							'Could not ignore that file'
						)}
				/>
			{/each}
		</ul>
		{#if !loading && !shown.length && !dirs.length}
			<p class="empty">
				{activeQuery
					? 'No files match that search.'
					: status
						? `No files are ${statusLabel(status).toLowerCase()}.`
						: 'No files here.'}
			</p>
		{/if}
		{#if more}
			<div class="foot">
				<button type="button" class="btn btn-quiet" disabled={loading} onclick={() => load(true)}>
					{loading ? 'Loading…' : 'Show more'}
				</button>
			</div>
		{/if}
	{/if}
</SectionCard>

{#if asking}
	{@const a = asking}
	<Confirm
		title={a.title}
		message={a.message}
		confirmLabel={a.label}
		danger={false}
		onCancel={() => (asking = null)}
		onConfirm={async () => {
			try {
				await a.run();
				asking = null;
			} catch (e) {
				toasts.error('That did not work', e);
				throw e;
			}
		}}
	/>
{/if}

<style>
	.tools {
		display: flex;
		gap: 12px;
		flex-wrap: wrap;
		align-items: center;
		margin-bottom: 12px;
	}
	.search {
		position: relative;
		flex: 1 1 240px;
		min-width: 0;
		color: var(--text-lo);
	}
	.search :global(svg) {
		position: absolute;
		left: 12px;
		top: 50%;
		translate: 0 -50%;
		pointer-events: none;
	}
	.search .input {
		padding-left: 38px;
	}
	.seg {
		display: inline-flex;
		padding: 3px;
		border-radius: var(--pill);
		background: var(--elev2);
	}
	.seg button {
		min-height: 38px;
		padding: 0 14px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--text-lo);
	}
	.seg button[aria-pressed='true'] {
		background: var(--elev3);
		color: var(--text-hi);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 12px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 40px;
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		color: var(--text-md);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.chip span {
		color: var(--text-lo);
		font-weight: 500;
	}
	.chip[aria-pressed='true'] {
		background: var(--text-hi);
		border-color: var(--text-hi);
		color: var(--bg);
	}
	.chip[aria-pressed='true'] span {
		color: inherit;
	}
	.trail {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px;
		margin-bottom: 8px;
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
	.sep {
		color: var(--text-xlo);
	}
	.bulk {
		position: sticky;
		top: calc(var(--topbar-h) + 8px);
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		padding: 8px 12px;
		margin-bottom: 8px;
		border-radius: var(--r3);
		background: var(--elev2);
		box-shadow: var(--shadow-lift);
	}
	.count {
		font-weight: 650;
		margin-right: auto;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px 16px;
		min-height: var(--hit);
	}
	.all {
		display: inline-flex;
		align-items: center;
		gap: 0;
		font-weight: 600;
	}
	.all input {
		width: 20px;
		height: 20px;
		margin: 12px;
		accent-color: var(--action);
	}
	.link {
		min-height: var(--hit);
		color: var(--action);
		font-weight: 600;
	}
	.link:disabled {
		color: var(--text-xlo);
	}
	.shown {
		margin-left: auto;
		font-size: var(--fs-sm);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--line-soft);
	}
	.dir {
		display: flex;
		align-items: center;
		gap: 8px;
		border-bottom: 1px solid var(--line-soft);
	}
	.dirbtn {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 0 12px;
		text-align: left;
		flex-wrap: wrap;
	}
	.dirbtn :global(svg) {
		flex: none;
		color: var(--text-lo);
	}
	.dname {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.dsub {
		font-size: var(--fs-sm);
	}
	.dirbtn:hover {
		background: var(--elev2);
	}
	.more {
		position: relative;
		flex: none;
	}
	.err {
		color: var(--err);
	}
	.foot {
		display: flex;
		justify-content: center;
		padding-top: 12px;
	}
</style>
