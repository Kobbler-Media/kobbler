<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { BulkBar, Confirm, EmptyState, Segmented, toasts } from '@koblibs/ui';
	import Search from '@lucide/svelte/icons/search';
	import { tick, untrack, type Snippet } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import type { ManualCandidate } from '#lib/api/media-roots.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { isLibraryTitle, type LibraryTitle } from '#lib/identify/library.js';
	import { toggleSelection } from '#lib/library/selection.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import FileInfoDialog from '../detail/FileInfoDialog.svelte';
	import { plural } from '../detail/labels.js';
	import {
		addAs,
		addEpisodes,
		addFiles,
		deleteFiles,
		lookAgain,
		moveFiles,
		skipFiles
	} from './actions.js';
	import AddedConfirm from './AddedConfirm.svelte';
	import FileDetails from './FileDetails.svelte';
	import FileLine from './FileLine.svelte';
	import GroupLine from './GroupLine.svelte';
	import {
		biggestPile,
		clusters,
		defaultOpen,
		flatten,
		folderGroups,
		matches,
		problemGroups,
		titleGroups,
		type Cluster,
		type Group,
		type Line
	} from './groups.js';
	import { better, filterCounts, inFilter, type SortFilter, type SortRow } from './inbox.js';
	import { linkEpisodes, matchToLibrary } from './link.js';
	import MatchTitlesDialog from './MatchTitlesDialog.svelte';
	import MoveDialog from './MoveDialog.svelte';
	import { placements, planIssues, startPlan } from './plan.js';
	import PlanDialog from './PlanDialog.svelte';
	import { similar } from './similar.js';
	import type { AddedAction } from './settled.js';
	import SortIdentify from './SortIdentify.svelte';
	import { Suggestions } from './suggest.svelte.js';
	import WindowedList from './WindowedList.svelte';

	let {
		root,
		rows,
		startFilter,
		tools,
		onchanged
	}: {
		root: MediaRoot;
		rows: SortRow[];
		/** Opens on this filter whatever the address says. */
		startFilter?: SortFilter;
		/** Extra controls at the end of the toolbar. */
		tools?: Snippet;
		onchanged: () => Promise<void>;
	} = $props();

	const VIEWS = [
		{ value: 'folders', label: 'Folders' },
		{ value: 'titles', label: 'Titles' },
		{ value: 'problems', label: 'Problems' }
	];
	const tv = $derived(root.media_type === 'tv');
	const video = $derived(tv || root.media_type === 'movie' || root.media_type === 'sport');
	const suggestions = $derived(
		root.media_type === 'tv' || root.media_type === 'movie'
			? new Suggestions(root.media_type)
			: null
	);

	const params = untrack(() => page.url.searchParams);
	let view = $state<string>(
		VIEWS.some((v) => v.value === params.get('view')) ? params.get('view')! : 'folders'
	);
	let filter = $state<string>(untrack(() => startFilter) ?? params.get('show') ?? 'all');
	let query = $state(params.get('q') ?? '');
	let typed = $state(untrack(() => query));

	function remember() {
		const url = new URL(page.url.href);
		const put = (k: string, v: string, unset: string) =>
			v === unset ? url.searchParams.delete(k) : url.searchParams.set(k, v);
		put('view', view, 'folders');
		put('show', filter, 'all');
		put('q', query, '');
		if (url.search !== page.url.search)
			void goto(url, { state: page.state, shallow: true, replace: true });
	}

	const filters = $derived(filterCounts(rows));
	const current = $derived((filters.some((f) => f.id === filter) ? filter : 'all') as SortFilter);
	const words = $derived(query.toLowerCase().split(/\s+/).filter(Boolean));
	const shown = $derived(rows.filter((r) => inFilter(r, current) && matches(r, words)));
	const tree = $derived.by((): { groups: Group[]; loose: SortRow[] } =>
		view === 'titles'
			? { groups: titleGroups(shown), loose: [] }
			: view === 'problems'
				? { groups: problemGroups(shown, root.media_type), loose: [] }
				: folderGroups(shown)
	);

	/** Groups a person opened or shut; the rest follow defaultOpen. */
	const flipped = new SvelteSet<string>();
	const openAtFirst = $derived(defaultOpen(tree.groups, view === 'folders'));
	const open = $derived(openAtFirst.symmetricDifference(flipped));
	const lines = $derived(flatten(tree.groups, tree.loose, open));
	const pile = $derived(view === 'folders' && !words.length ? biggestPile(shown) : null);

	let selected = $state.raw<ReadonlySet<string>>(new Set());
	const picked = $derived(rows.filter((r) => selected.has(r.id)));
	let anchor: string | null = null;
	const order = $derived([...new Set(lines.flatMap((l) => (l.type === 'file' ? [l.row.id] : [])))]);
	const widen = $derived(picked.length ? similar(shown, selected) : []);

	let active = $state('');
	let detailed = $state('');
	let list = $state<ReturnType<typeof WindowedList<Line>>>();
	let treeEl = $state<HTMLDivElement>();

	let identifying = $state<SortRow[] | null>(null);
	let planning = $state<{ rows: SortRow[]; show: ManualCandidate | LibraryTitle | null } | null>(
		null
	);
	let asking = $state<{ what: AddedAction; rows: SortRow[] } | null>(null);
	let matchingLibrary = $state(false);
	let matching = $state<SortRow[] | null>(null);
	let moving = $state<SortRow[] | null>(null);
	let deleting = $state<SortRow[] | null>(null);
	let info = $state<string | null>(null);

	const ready = $derived(rows.filter((r) => r.kind === 'ready'));
	const movable = $derived(picked.filter((r) => r.kind !== 'added'));
	const ignorable = $derived(picked.filter((r) => r.kind !== 'ignored'));
	const libraryMatch = $derived(
		auth.isAdmin &&
			(tv || root.media_type === 'movie') &&
			rows.some((r) => r.item.match_status === 'review')
	);
	const suggested = $derived(picked.filter((r) => r.kind === 'ready' || r.kind === 'check'));

	$effect(() => {
		const here = new Set(rows.map((r) => r.id));
		const before = untrack(() => selected);
		const kept = [...before].filter((id) => here.has(id));
		if (kept.length !== before.size) selected = new Set(kept);
	});

	function pickView(v: string) {
		view = v;
		flipped.clear();
		active = '';
		remember();
	}

	let timer: ReturnType<typeof setTimeout> | undefined;
	function search(v: string) {
		typed = v;
		clearTimeout(timer);
		timer = setTimeout(() => {
			query = v.trim();
			remember();
		}, 150);
	}

	function flip(id: string) {
		if (flipped.has(id)) flipped.delete(id);
		else flipped.add(id);
	}

	function toggleFile(id: string, shift: boolean) {
		selected = toggleSelection(selected, order, id, anchor, shift);
		anchor = id;
	}

	function toggleGroup(g: Group) {
		const ids = g.all.map((r) => r.id);
		const next = new Set(selected);
		const all = ids.every((id) => next.has(id));
		for (const id of ids) {
			if (all) next.delete(id);
			else next.add(id);
		}
		selected = next;
		anchor = null;
	}

	const toggleLine = (l: Line, shift: boolean) =>
		l.type === 'group' ? toggleGroup(l.group) : toggleFile(l.row.id, shift);

	function pressLine(l: Line, e: MouseEvent) {
		active = l.id;
		treeEl?.focus({ preventScroll: true });
		if (l.type === 'group') flip(l.id);
		else if (selected.size || e.shiftKey) toggleFile(l.row.id, e.shiftKey);
		else detailed = detailed === l.id ? '' : l.id;
	}

	function onclick(e: MouseEvent) {
		const target = e.target as HTMLElement;
		if (target.closest('button, a, input, video, .details')) return;
		const id = target.closest('[data-line]')?.id;
		const l = id && lines.find((x) => x.id === id);
		if (l) pressLine(l, e);
	}

	function go(i: number, extend = false) {
		const l = lines[Math.max(0, Math.min(lines.length - 1, i))];
		if (!l) return;
		active = l.id;
		if (extend && l.type === 'file' && !selected.has(l.row.id)) toggleFile(l.row.id, false);
		void list?.reveal(l.id);
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.target !== treeEl || e.altKey) return;
		const i = lines.findIndex((l) => l.id === active);
		const l = lines[i];
		if ((e.ctrlKey || e.metaKey) && e.key === 'a') selected = new Set(shown.map((r) => r.id));
		else if (e.ctrlKey || e.metaKey) return;
		else if (e.key === 'ArrowDown') go(i + 1, e.shiftKey);
		else if (e.key === 'ArrowUp') go(i < 0 ? 0 : i - 1, e.shiftKey);
		else if (e.key === 'PageDown') go(i + 12);
		else if (e.key === 'PageUp') go(i - 12);
		else if (e.key === 'Home') go(0);
		else if (e.key === 'End') go(lines.length - 1);
		else if (e.key === 'Escape' && selected.size) selected = new Set();
		else if (!l) return;
		else if (e.key === ' ') toggleLine(l, e.shiftKey);
		else if (e.key === 'Enter')
			identify(picked.length ? picked : l.type === 'group' ? l.group.all : [l.row]);
		else if (e.key === 'ArrowRight') {
			if (l.type === 'file') detailed = l.id;
			else if (!l.open) flip(l.id);
			else go(i + 1);
		} else if (e.key === 'ArrowLeft') {
			if (l.type === 'file' && detailed === l.id) detailed = '';
			else if (l.type === 'group' && l.open) flip(l.id);
			else go(lines.findLastIndex((x, j) => j < i && x.level < l.level));
		} else return;
		e.preventDefault();
	}

	async function act(fn: () => Promise<string>, failed: string, undo?: () => void) {
		try {
			toasts.show(await fn(), undo && { ms: 8000, action: { label: 'Undo', run: undo } });
			selected = new Set();
		} catch (e) {
			toasts.error(failed, e);
		}
		await onchanged();
	}

	const ids = (rs: SortRow[]) => rs.map((r) => r.id);

	const add = (rs: SortRow[]) => act(() => addFiles(ids(rs)), 'Could not add the files');

	const inLibrary = (rs: SortRow[]) => rs.some((r) => r.kind === 'added');

	const searchAgain = (rs: SortRow[]) =>
		act(() => lookAgain(ids(rs)), 'Could not start a new search');

	function look(rs: SortRow[]) {
		if (inLibrary(rs)) asking = { what: 'look', rows: rs };
		else void searchAgain(rs);
	}

	function ignore(rs: SortRow[]) {
		if (inLibrary(rs)) asking = { what: 'ignore', rows: rs };
		else void hide(rs);
	}

	function hide(rs: SortRow[]) {
		const gone = ids(rs);
		return act(
			() => skipFiles(gone),
			'Could not ignore the files',
			inLibrary(rs)
				? undefined
				: () => void act(() => lookAgain(gone), 'Could not bring the files back')
		);
	}

	async function addKnown() {
		matchingLibrary = true;
		await act(() => matchToLibrary(root.id), 'Could not match the files to your library');
		matchingLibrary = false;
	}

	function identify(rs: SortRow[]) {
		if (tv && !inLibrary(rs)) planning = { rows: rs, show: null };
		else if (root.media_type === 'movie' && clusters(rs).length > 1) matching = rs;
		else identifying = rs;
	}

	function yes(c: Cluster, as: ManualCandidate) {
		const todo = c.rows.filter((r) => r.kind !== 'added' && r.kind !== 'ignored');
		if (!tv) return void act(() => addAs(ids(todo), as, root.auto_add), 'Could not add the files');
		const plan = startPlan(todo);
		const sure = planIssues(plan, new Map()).size ? null : placements(plan);
		if (sure) void act(() => addEpisodes(as, sure, root.auto_add), 'Could not add the episodes');
		else planning = { rows: todo, show: as };
	}

	async function closeDialogs() {
		identifying = planning = matching = moving = null;
		await tick();
		treeEl?.focus({ preventScroll: true });
	}

	const queryFor = (rs: SortRow[]) => {
		const [c] = clusters(rs).sort((a, b) => b.rows.length - a.rows.length);
		return c ? [c.title, c.year].filter(Boolean).join(' ') : '';
	};
	const named = (rs: SortRow[]) =>
		rs.length === 1 ? rs[0].item.file_name : plural(rs.length, 'file');
</script>

<div class="tools">
	<label class="search">
		<Search size={18} aria-hidden="true" />
		<span class="sr-only">Search names and folders</span>
		<input
			class="input"
			type="search"
			placeholder="Search names and folders"
			value={typed}
			oninput={(e) => search(e.currentTarget.value)}
		/>
	</label>
	<Segmented options={VIEWS} value={view} label="Group files by" onchange={pickView} />
	{@render tools?.()}
</div>

<div class="bar">
	{#if filters.length > 2 || current !== 'all'}
		<div class="chips" role="group" aria-label="Show">
			{#each filters as f (f.id)}
				<button
					type="button"
					class="chip"
					aria-pressed={current === f.id}
					onclick={() => {
						filter = f.id;
						remember();
					}}
				>
					{f.label} <span>{f.count.toLocaleString()}</span>
				</button>
			{/each}
		</div>
	{/if}

	<div class="sum">
		<span class="muted">
			{joinMeta(
				plural(shown.length, 'file'),
				formatBytes(shown.reduce((n, r) => n + (r.item.file_size ?? 0), 0))
			)}
		</span>
		{#if shown.length}
			<button
				type="button"
				class="link"
				onclick={() =>
					(selected = selected.size === shown.length ? new Set() : new Set(ids(shown)))}
			>
				{selected.size === shown.length ? 'Select none' : 'Select all'}
			</button>
		{/if}
		{#if ready.length}
			<button type="button" class="btn btn-primary btn-sm" onclick={() => add(ready)}>
				Add {plural(ready.length, 'ready file')}
			</button>
		{/if}
		{#if libraryMatch}
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				title="Adds only the files whose film or show is already in your library"
				disabled={matchingLibrary}
				onclick={addKnown}
			>
				{matchingLibrary ? 'Matching…' : 'Match to library'}
			</button>
		{/if}
	</div>
</div>

{#if pile}
	<p class="pile">
		{plural(pile.count, 'file')} sit in {pile.folder || 'the top folder'} itself.
		<button type="button" class="link" onclick={() => pickView('titles')}>
			Group them by title
		</button>
	</p>
{/if}

{#if lines.length}
	<div
		bind:this={treeEl}
		class="tree"
		role="tree"
		aria-label="Files"
		aria-multiselectable="true"
		aria-activedescendant={active || undefined}
		tabindex="0"
		{onclick}
		{onkeydown}
	>
		<WindowedList bind:this={list} items={lines}>
			{#snippet line(l)}
				{#if l.type === 'group'}
					{const g = $derived(l.group)}
					<GroupLine
						id={l.id}
						group={g}
						level={l.level}
						active={active === l.id}
						open={l.open}
						selectedCount={selected.size ? g.all.filter((r) => selected.has(r.id)).length : 0}
						selecting={selected.size > 0}
						{suggestions}
						ontoggle={() => toggleGroup(g)}
						onyes={yes}
						onadd={() => add(g.all.filter((r) => r.kind === 'ready'))}
						onidentify={() => identify(g.all)}
						onkeep={() => ignore(g.all.filter((r) => r !== better(g.all) && r.kind !== 'added'))}
					/>
				{:else}
					{const r = $derived(l.row)}
					<FileLine
						id={l.id}
						row={r}
						level={l.level}
						active={active === l.id}
						selected={selected.has(r.id)}
						selecting={selected.size > 0}
						open={detailed === l.id}
						ontoggle={(shift) => toggleFile(r.id, shift)}
					>
						{#snippet details()}
							<FileDetails row={r} {video}>
								{#snippet actions()}
									{#if r.kind === 'ready' || r.kind === 'check'}
										<button type="button" class="btn btn-primary btn-sm" onclick={() => add([r])}>
											Add as {r.title}
										</button>
									{/if}
									<button type="button" class="btn btn-quiet btn-sm" onclick={() => identify([r])}>
										Identify as…
									</button>
									{#if r.kind === 'ignored'}
										<button
											type="button"
											class="btn btn-quiet btn-sm"
											onclick={() => act(() => lookAgain([r.id]), 'Could not bring the file back')}
										>
											Put back to sort
										</button>
									{:else}
										{#if r.kind === 'added'}
											<button type="button" class="btn btn-quiet btn-sm" onclick={() => look([r])}>
												Look again
											</button>
										{/if}
										<button type="button" class="btn btn-quiet btn-sm" onclick={() => ignore([r])}>
											Ignore
										</button>
									{/if}
									{#if auth.isAdmin}
										<button
											type="button"
											class="btn btn-ghost btn-sm"
											onclick={() => (info = r.id)}
										>
											Everything known
										</button>
									{/if}
								{/snippet}
							</FileDetails>
						{/snippet}
					</FileLine>
				{/if}
			{/snippet}
		</WindowedList>
	</div>
	<p class="keys muted">Arrow keys move, Space selects, Enter identifies, Right shows details.</p>
{:else}
	<EmptyState title="Nothing matches" detail="Try other words or another filter." />
{/if}

{#if selected.size}
	<BulkBar
		label="Selected files"
		count="{plural(selected.size, 'file')} selected"
		detail={formatBytes(picked.reduce((n, r) => n + (r.item.file_size ?? 0), 0))}
		onClear={() => (selected = new Set())}
	>
		{#snippet actions()}
			<button type="button" class="btn btn-primary" onclick={() => identify(picked)}>
				Identify as…
			</button>
			<button
				type="button"
				class="btn btn-quiet"
				disabled={!ignorable.length}
				onclick={() => ignore(ignorable)}
			>
				Ignore
			</button>
		{/snippet}
		{#snippet more()}
			{#each widen as w (w.label)}
				<button
					role="menuitem"
					type="button"
					onclick={() => (selected = new Set([...selected, ...w.ids]))}
				>
					Select {plural(w.ids.length, 'similar file')}<span class="hint">{w.label}</span>
				</button>
			{/each}
			{#if suggested.length}
				<button role="menuitem" type="button" onclick={() => add(suggested)}>
					Add {suggested.length} as suggested
				</button>
			{/if}
			<button role="menuitem" type="button" onclick={() => look(picked)}>
				Look again<span class="hint">Reads the names and searches from scratch</span>
			</button>
			{#if auth.isAdmin}
				<button
					role="menuitem"
					type="button"
					disabled={!movable.length}
					onclick={() => (moving = movable)}
				>
					Move to a folder…
				</button>
				<button
					role="menuitem"
					type="button"
					class="danger"
					disabled={!movable.length}
					onclick={() => (deleting = movable)}
				>
					Delete from disk…
				</button>
			{/if}
		{/snippet}
	</BulkBar>
{/if}

{#if planning}
	<PlanDialog
		rows={planning.rows}
		type={root.media_type}
		show={planning.show}
		query={queryFor(planning.rows)}
		autoAdd={root.auto_add}
		onclose={closeDialogs}
		onapply={(show, placed) => {
			void closeDialogs();
			void act(
				() =>
					isLibraryTitle(show)
						? linkEpisodes(show, placed)
						: addEpisodes(show, placed, root.auto_add),
				'Could not add the episodes'
			);
		}}
	/>
{:else if matching && suggestions}
	<MatchTitlesDialog
		rows={matching}
		autoAdd={root.auto_add}
		{suggestions}
		onclose={closeDialogs}
		ondone={(message) => {
			void closeDialogs();
			void act(async () => message, '');
		}}
	/>
{:else if identifying}
	{const files = $derived(identifying)}
	<SortIdentify
		{root}
		fileIds={ids(files)}
		fileNames={files.map((r) => r.item.file_name)}
		added={inLibrary(files)}
		onepisodes={tv || root.media_type === 'sport'
			? (show) => {
					planning = { rows: files, show };
					identifying = null;
				}
			: undefined}
		label={named(files)}
		query={queryFor(files)}
		onclose={closeDialogs}
		ondone={() => {
			void closeDialogs();
			selected = new Set();
			void onchanged();
		}}
	/>
{:else if moving}
	{const files = $derived(moving)}
	<MoveDialog
		count={files.length}
		rootPath={root.path}
		folders={[...new Set(rows.map((r) => r.folder).filter(Boolean))].sort()}
		onclose={closeDialogs}
		onmove={async (directory) => {
			toasts.show(await moveFiles(ids(files), directory));
			selected = new Set();
			void closeDialogs();
			await onchanged();
		}}
	/>
{:else if info}
	<FileInfoDialog
		fileId={info}
		onclose={() => (info = null)}
		onresolve={(f) => {
			info = null;
			identify(rows.filter((r) => r.id === f.id));
		}}
	/>
{/if}

{#if asking}
	{const { what, rows: files } = $derived(asking)}
	<AddedConfirm
		{what}
		rows={files}
		{root}
		onclose={() => (asking = null)}
		onconfirm={async () => {
			await (what === 'look' ? searchAgain(files) : hide(files));
			asking = null;
		}}
	/>
{/if}

{#if deleting}
	{const files = $derived(deleting)}
	<Confirm
		title="Delete {plural(files.length, 'file')} from disk?"
		message="{files
			.slice(0, 3)
			.map((r) => r.item.file_name)
			.join(', ')}{files.length > 3
			? ` and ${files.length - 3} more`
			: ''}. This frees {formatBytes(files.reduce((n, r) => n + (r.item.file_size ?? 0), 0)) ||
			'no space'} and can't be undone."
		confirmLabel="Delete"
		danger
		onCancel={() => (deleting = null)}
		onConfirm={async () => {
			await act(() => deleteFiles(ids(files)), 'Could not delete the files');
			deleting = null;
		}}
	/>
{/if}

<style>
	.tools {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 10px 12px;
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
		width: 100%;
		padding-left: 38px;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px 20px;
	}
	.chips {
		min-width: 0;
		display: flex;
		gap: 8px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.chip {
		flex: none;
		min-height: 38px;
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		color: var(--text-md);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.chip span {
		margin-left: 2px;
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
	.sum {
		flex: 1 1 auto;
		display: flex;
		justify-content: flex-end;
		align-items: center;
		flex-wrap: wrap;
		gap: 4px 16px;
		font-size: var(--fs-sm);
	}
	.link {
		min-height: 36px;
		color: var(--action);
		font-weight: 600;
	}
	.pile {
		margin: 0;
		padding: 4px 14px;
		border-radius: var(--r3);
		background: var(--elev1);
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.tree {
		border-bottom: 1px solid var(--line-soft);
		outline: none;
	}
	.tree :global([data-line]) {
		scroll-margin: calc(var(--topbar-h) + 8px) 0 120px;
	}
	.tree:focus-visible:not([aria-activedescendant]) {
		box-shadow: 0 0 0 2px var(--action);
		border-radius: var(--r1);
	}
	.keys {
		margin: 0;
		font-size: var(--fs-xs);
	}
	@media (hover: none) {
		.keys {
			display: none;
		}
	}
	@media (max-width: 699px) {
		.sum {
			justify-content: space-between;
		}
	}
</style>
