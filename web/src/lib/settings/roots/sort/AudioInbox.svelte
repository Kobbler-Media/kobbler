<script lang="ts">
	import type { MediaRoot } from '#lib/api/types.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { toasts, BulkBar, Menu, StatusPill } from '@koblibs/ui';
	import Art from '#lib/ui/Art.svelte';
	import { plural } from '../detail/labels.js';
	import { addFiles, lookAgain, matchFiles, skipFiles } from './actions.js';
	import SortIdentify from './SortIdentify.svelte';
	import Tick from './Tick.svelte';
	import { asManual, audioFolders, folderStatus, type AudioBook, type SortRow } from './inbox.js';
	import { tap } from './selection.js';

	let { root, rows, onchanged }: { root: MediaRoot; rows: SortRow[]; onchanged: () => void } =
		$props();

	const TINTS = [
		'var(--acc-audio)',
		'var(--acc-tv)',
		'var(--acc-books)',
		'var(--acc-sports)',
		'var(--acc-cal)'
	];

	const folders = $derived(audioFolders(rows));
	let chosen = $state('');
	const folder = $derived(folders.find((f) => f.key === chosen) ?? folders[0]);
	let sel = $state<string[]>([]);
	let anchor = $state<string | null>(null);
	let run = $state(false);
	let opened = $state<string[]>([]);
	let moving = $state(false);
	let identifying = $state<{ ids: string[]; label: string; query: string } | null>(null);

	const files = $derived(folder ? folder.books.flatMap((b) => b.rows) : []);
	const order = $derived(files.map((r) => r.id));
	const totalSize = $derived(files.reduce((n, r) => n + (r.item.file_size ?? 0), 0));
	const tint = (i: number) => TINTS[i % TINTS.length];

	function pick(key: string) {
		chosen = key;
		sel = [];
		moving = false;
	}

	function tick(id: string, e: MouseEvent) {
		const r = tap(sel, id, order, anchor, run || e.shiftKey);
		sel = r.sel;
		anchor = r.anchor;
		run = false;
	}

	async function act(fn: () => Promise<string>, failed: string) {
		try {
			toasts.show(await fn());
		} catch (e) {
			toasts.error(failed, e);
		}
		sel = [];
		moving = false;
		onchanged();
	}

	function find(ids: string[], b: AudioBook | null) {
		identifying = {
			ids,
			label: folder?.label ?? root.name,
			query: b?.candidate ? b.title : (folder?.label ?? '')
		};
	}

	const intro = $derived(
		!folder
			? ''
			: folder.books.length > 1
				? `We found ${folder.books.length} books in this one folder. Check where each ends.`
				: `These ${plural(files.length, 'file')} play as one book, in this order.`
	);
	const shownFiles = (b: AudioBook) =>
		opened.includes(b.key) || b.rows.length <= 4 ? b.rows : b.rows.slice(0, 3);
</script>

<div class="audio">
	<aside aria-label="New folders">
		<div class="ah">
			<span class="cap">New folders · {folders.length}</span>
		</div>
		{#each folders as f (f.key)}
			{const st = $derived(folderStatus(f))}
			<button
				type="button"
				class={['folder', { on: f === folder }]}
				aria-current={f === folder}
				onclick={() => pick(f.key)}
			>
				<span class="covers" style:width="{40 + (Math.min(f.books.length, 3) - 1) * 12}px">
					{#each f.books.slice(0, 3) as b, i (b.key)}<span class="cv" style:left="{i * 12}px">
							<Art src={b.art} alt="" seed={b.title} ratio="1/1" />
						</span>{/each}
				</span>
				<span class="ft">
					<strong>{f.label}</strong>
					<span class="muted">
						{f.books.length > 1 ? `${plural(f.books.length, 'book')} · ` : ''}{plural(
							f.files,
							'file'
						)}
					</span>
					<StatusPill label={st.label} tone={st.tone} />
				</span>
			</button>
		{/each}
	</aside>

	{#if folder}
		<section class="main" aria-label={folder.label}>
			<div class="head">
				<div>
					<h2>{folder.label}</h2>
					<p class="muted">{intro}</p>
				</div>
				<span class="muted">{joinMeta(plural(files.length, 'file'), formatBytes(totalSize))}</span>
			</div>

			<div class="order">
				<div class="segs" role="img" aria-label="Files in playing order, coloured by book">
					{#each folder.books as b, bi (b.key)}
						{#each b.rows as r (r.id)}<span
								title={r.item.file_name}
								style:flex-grow={Math.max(1, r.item.file_size ?? 1)}
								style:background={sel.includes(r.id) ? 'var(--action)' : tint(bi)}
							></span>{/each}
					{/each}
				</div>
				<div class="legend">
					{#each folder.books as b, bi (b.key)}<span>
							<span class="dot" style:background={tint(bi)} aria-hidden="true"></span>{b.title} · {plural(
								b.rows.length,
								'file'
							)}
						</span>{/each}
					<span class="muted">In file name order</span>
				</div>
			</div>

			{#each folder.books as b, bi (b.key)}
				<div class="book">
					<div class="bh">
						<span class="cover"><Art src={b.art} alt="" seed={b.title} ratio="1/1" /></span>
						<div class="bt">
							<strong>{b.title}</strong>
							{#if b.authors}<span class="muted">{b.authors}</span>{/if}
							<span class="muted small">
								{joinMeta(
									plural(b.rows.length, 'file'),
									formatBytes(b.rows.reduce((n, r) => n + (r.item.file_size ?? 0), 0))
								)}
							</span>
							<span class={['match', { ok: b.rows.every((r) => r.kind === 'ready') }]}>
								{b.candidate
									? b.rows.every((r) => r.kind === 'ready')
										? 'Matched with confidence'
										: 'Check these files belong here'
									: 'No tags, no useful names. Search for the book.'}
							</span>
						</div>
						<button
							type="button"
							class="btn btn-ghost btn-sm"
							onclick={() =>
								find(
									b.rows.map((r) => r.id),
									b
								)}
						>
							{b.candidate ? 'Change book' : 'Find the book'}
						</button>
					</div>
					<ol class="files">
						{#each shownFiles(b) as r, i (r.id)}
							<li class={{ on: sel.includes(r.id) }}>
								<Tick
									on={sel.includes(r.id)}
									label="Select {r.item.file_name}"
									onclick={(e) => tick(r.id, e)}
								/>
								<button type="button" class="fb" onclick={(e) => tick(r.id, e)}>
									<span class="n">{i + 1}</span>
									<span class="name">{r.item.file_name}</span>
									<span class="muted small">
										{r.item.file_size != null ? formatBytes(r.item.file_size) : ''}
									</span>
								</button>
							</li>
						{/each}
					</ol>
					{#if shownFiles(b).length < b.rows.length}
						<button
							type="button"
							class="btn btn-quiet all"
							onclick={() => (opened = [...opened, b.key])}
						>
							Show all {plural(b.rows.length, 'file')}
						</button>
					{/if}
				</div>
				{#if bi < folder.books.length - 1 && b.candidate}
					{const next = $derived(folder.books[bi + 1])}
					<div class="join">
						<button
							type="button"
							class="btn btn-quiet btn-sm"
							onclick={() =>
								act(
									() =>
										matchFiles(
											next.rows.map((r) => r.id),
											asManual(b.candidate!)
										),
									'Could not join the books'
								)}
						>
							{next.title === b.title
								? 'These are one book. Join them'
								: `Join ${next.title} onto ${b.title}`}
						</button>
					</div>
				{/if}
			{/each}

			<div class="foot">
				<button
					type="button"
					class="btn btn-primary"
					disabled={folder.books.some((b) => !b.candidate)}
					onclick={() => act(() => addFiles(order), 'Could not add')}
				>
					{folder.books.length > 1 ? `Add ${folder.books.length} books` : 'Add this book'}
				</button>
				<button
					type="button"
					class="btn btn-ghost"
					onclick={() => act(() => skipFiles(order), 'Could not skip')}
				>
					Skip this folder
				</button>
				<span class="muted small">Shift-click selects a run of files.</span>
			</div>

			{#if sel.length}
				<div class="bar-wrap">
					<BulkBar
						label="Selected files"
						count="{plural(sel.length, 'file')} selected"
						detail={run ? 'Now tap the last file' : undefined}
						onClear={() => (sel = [])}
					>
						{#snippet actions()}
							<div class="mv">
								<button
									type="button"
									class="btn btn-primary"
									aria-haspopup="menu"
									aria-expanded={moving}
									onclick={() => (moving = !moving)}
								>
									Move to…
								</button>
								<Menu
									open={moving}
									onClose={() => (moving = false)}
									label="Move the files to"
									placement="above"
									width="300px"
								>
									{#each folder.books.filter((x) => x.candidate) as t (t.key)}
										<button
											role="menuitem"
											type="button"
											onclick={() =>
												act(
													() => matchFiles([...sel], asManual(t.candidate!)),
													'Could not move the files'
												)}
										>
											{t.title}
										</button>
									{/each}
									<button role="menuitem" type="button" onclick={() => find([...sel], null)}>
										A new book<span class="hint">Split these off and search for it</span>
									</button>
								</Menu>
							</div>
							<button type="button" class="btn btn-quiet" onclick={() => find([...sel], null)}>
								New book from these
							</button>
						{/snippet}
						{#snippet more()}
							<button role="menuitem" type="button" onclick={() => (run = true)}>
								Select a run<span class="hint">Then tap the last file</span>
							</button>
							<button
								role="menuitem"
								type="button"
								onclick={() => act(() => lookAgain([...sel]), 'Could not start a new search')}
							>
								Look again with a new search
							</button>
							<button
								role="menuitem"
								type="button"
								onclick={() => act(() => skipFiles([...sel]), 'Could not skip')}
							>
								Leave out of the book
							</button>
						{/snippet}
					</BulkBar>
				</div>
			{/if}
		</section>
	{/if}
</div>

{#if identifying}
	<SortIdentify
		{root}
		fileIds={identifying.ids}
		label={identifying.label}
		query={identifying.query}
		onclose={() => (identifying = null)}
		ondone={() => {
			identifying = null;
			sel = [];
			onchanged();
		}}
	/>
{/if}

<style>
	.audio {
		display: flex;
		gap: 28px;
		align-items: flex-start;
	}
	aside {
		flex: 0 0 300px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		position: sticky;
		top: calc(var(--topbar-h) + 16px);
	}
	.cap {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
	}
	.ah {
		padding: 0 8px 6px;
	}
	.folder {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px;
		border-radius: var(--r3);
		border: 1px solid transparent;
		text-align: left;
	}
	.folder.on {
		background: var(--elev1);
		border-color: var(--line);
	}
	.covers {
		position: relative;
		height: 40px;
		flex: none;
	}
	.cv {
		position: absolute;
		top: 0;
		width: 40px;
		height: 40px;
		border-radius: 6px;
		overflow: hidden;
		box-shadow: 0 0 0 2px var(--bg);
	}
	.ft {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 3px;
		min-width: 0;
		font-size: var(--fs-sm);
	}
	.main {
		flex: 1;
		min-width: 0;
		max-width: 1000px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 8px 16px;
	}
	h2 {
		font-size: var(--fs-xl);
		margin: 0 0 4px;
	}
	.head p {
		margin: 0;
	}
	.segs {
		display: flex;
		gap: 2px;
		height: 12px;
		border-radius: var(--pill);
		overflow: hidden;
	}
	.segs span {
		flex-basis: 0;
		min-width: 3px;
	}
	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 16px;
		margin-top: 10px;
		font-size: var(--fs-sm);
	}
	.legend > span {
		display: inline-flex;
		align-items: center;
		gap: 6px;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
	}
	.book {
		border-radius: var(--r4);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		overflow: hidden;
	}
	.bh {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 14px;
		padding: 14px 16px;
	}
	.cover {
		width: 64px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.bt {
		flex: 1 1 220px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.bt strong {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
	}
	.match {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--warn);
	}
	.match.ok {
		color: var(--ok);
	}
	.small {
		font-size: var(--fs-sm);
	}
	.files {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.files li {
		display: flex;
		align-items: center;
		padding: 2px 16px 2px 6px;
		border-top: 1px solid var(--line-soft);
	}
	.files li.on {
		background: color-mix(in srgb, var(--action) 8%, transparent);
	}
	.fb {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: var(--hit);
		text-align: left;
	}
	.n {
		width: 28px;
		flex: none;
		color: var(--text-lo);
		font-weight: 600;
	}
	.name {
		flex: 1;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.all {
		width: 100%;
		border-radius: 0;
		border-top: 1px solid var(--line-soft);
	}
	.join {
		display: flex;
		justify-content: center;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.mv {
		position: relative;
	}
	.bar-wrap {
		position: sticky;
		bottom: 0;
		z-index: var(--z-menu);
	}
	@media (max-width: 899px) {
		.audio {
			flex-direction: column;
		}
		aside {
			position: static;
			flex: none;
			width: 100%;
		}
	}
</style>
