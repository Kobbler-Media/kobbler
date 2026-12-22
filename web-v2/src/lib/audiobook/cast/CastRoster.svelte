<script lang="ts">
	import { Modal, toasts, BulkBar, Confirm, Menu } from '@koblibs/ui';
	import ArrowDownUp from '@lucide/svelte/icons/arrow-down-up';
	import {
		dismissCastDuplicate,
		getCastDuplicates,
		mergeCastCharacters,
		setCastPool,
		updateCastCharacters
	} from '#lib/api/cast.js';
	import type { BookCast, BookCastCharacter, BookCastDuplicate } from '#lib/api/types.js';
	import CastCharacterDetail from './CastCharacterDetail.svelte';
	import CastCharacterLines from './CastCharacterLines.svelte';
	import CastDuplicates from './CastDuplicates.svelte';
	import CastPoolPanel from './CastPoolPanel.svelte';
	import CastRosterRow from './CastRosterRow.svelte';
	import {
		GROUPS,
		groupCounts,
		rangeBetween,
		roster,
		SORTS,
		type GroupId,
		type Sort
	} from './castRoster.js';

	interface Props {
		bookId: string;
		cast: BookCast;
		onChanged: () => void;
	}

	let { bookId, cast, onChanged }: Props = $props();

	const FIRST = 12;
	const MORE = 40;

	let query = $state('');
	let only = $state<GroupId | 'all'>('all');
	let sort = $state<Sort>('lines');
	let sorting = $state(false);
	let selecting = $state(false);
	let selected = $state<string[]>([]);
	let anchor = $state<string | null>(null);
	let ranging = $state(false);
	let detailId = $state<string | null>(null);
	let pooling = $state(false);
	let merging = $state(false);
	let reading = $state<string | null>(null);
	let shown = $state<Partial<Record<GroupId, number>>>({});
	let duplicates = $state<BookCastDuplicate[]>([]);
	let busy = $state(false);
	let width = $state(innerWidth);

	const narrow = $derived(width < 1000);
	const speaking = $derived(cast.characters.filter((c) => !c.narrator));
	const byId = $derived(new Map(cast.characters.map((c) => [c.id, c])));
	const groups = $derived(roster(speaking, query, sort, only));
	const counts = $derived(groupCounts(speaking));
	const most = $derived(Math.max(1, ...speaking.map((c) => c.line_count)));
	const order = $derived(groups.flatMap((g) => g.characters.map((c) => c.id)));
	const picked = $derived(
		selected.map((id) => byId.get(id)).filter((c): c is BookCastCharacter => !!c)
	);
	const detail = $derived(
		byId.get(detailId ?? '') ?? speaking.toSorted((a, b) => b.line_count - a.line_count)[0]
	);
	const readingCharacter = $derived(reading ? byId.get(reading) : undefined);
	const live = $derived(duplicates.filter((d) => byId.has(d.from) && byId.has(d.into)));

	async function loadDuplicates() {
		try {
			duplicates = (await getCastDuplicates(bookId)).duplicates;
		} catch (e) {
			toasts.error('Could not look for repeated characters', e);
		}
	}

	$effect(() => {
		void cast.characters.length;
		void loadDuplicates();
	});

	function tap(c: BookCastCharacter, e: MouseEvent) {
		if (!selecting) {
			detailId = c.id;
			pooling = false;
			return;
		}
		const on = !selected.includes(c.id);
		if ((e.shiftKey || ranging) && anchor) {
			const run = rangeBetween(order, anchor, c.id);
			selected = [...new Set([...selected, ...run])];
			ranging = false;
		} else {
			selected = on ? [...selected, c.id] : selected.filter((x) => x !== c.id);
		}
		anchor = c.id;
	}

	function selectAll(ids: string[]) {
		selecting = true;
		selected = [...new Set([...selected, ...ids])];
	}

	function stopSelecting() {
		selecting = false;
		selected = [];
		anchor = null;
		ranging = false;
		pooling = false;
	}

	/** Each character's part before a bulk change, to put back on Undo. */
	function partsOf(ids: string[]) {
		const back = new Map<string, string[]>();
		for (const id of ids) {
			const c = byId.get(id);
			if (!c) continue;
			const k = `${c.pooled}:${c.generic}`;
			back.set(k, [...(back.get(k) ?? []), id]);
		}
		return [...back].map(([k, list]) => {
			const [pooled, generic] = k.split(':').map((x) => x === 'true');
			return { ids: list, pooled, generic };
		});
	}

	async function bulk(
		patch: { pooled?: boolean; generic?: boolean },
		said: string,
		pool?: { off: string[]; before: string[] }
	) {
		const ids = [...selected];
		const back = partsOf(ids);
		busy = true;
		try {
			if (pool && pool.off.join() !== pool.before.join()) await setCastPool(bookId, pool.off);
			await updateCastCharacters(bookId, ids, patch);
			stopSelecting();
			onChanged();
			toasts.show(said, {
				ms: 8000,
				action: {
					label: 'Undo',
					run: async () => {
						try {
							if (pool && pool.off.join() !== pool.before.join())
								await setCastPool(bookId, pool.before);
							for (const b of back)
								await updateCastCharacters(bookId, b.ids, { pooled: b.pooled, generic: b.generic });
							onChanged();
						} catch (e) {
							toasts.error('Could not undo that', e);
						}
					}
				}
			});
		} catch (e) {
			toasts.error('Could not change them', e);
		} finally {
			busy = false;
		}
	}

	const n = (k: number) => (k === 1 ? '1 character' : `${k} characters`);

	async function mergeAll() {
		const [into, ...rest] = picked.toSorted((a, b) => b.line_count - a.line_count);
		for (const c of rest) await mergeCastCharacters(bookId, into.id, c.id);
		toasts.show(`${n(rest.length)} folded into ${into.name}`);
		merging = false;
		stopSelecting();
		detailId = into.id;
		onChanged();
	}

	async function mergeDuplicate(d: BookCastDuplicate) {
		busy = true;
		try {
			await mergeCastCharacters(bookId, d.into, d.from);
			toasts.show(`${byId.get(d.from)?.name} is now part of ${byId.get(d.into)?.name}`);
			detailId = d.into;
			onChanged();
		} catch (e) {
			toasts.error('Could not merge them', e);
		} finally {
			busy = false;
		}
	}

	async function dismiss(d: BookCastDuplicate) {
		duplicates = duplicates.filter((x) => x !== d);
		try {
			await dismissCastDuplicate(bookId, d.from, d.into);
		} catch (e) {
			toasts.error('Could not save that', e);
			void loadDuplicates();
		}
	}
</script>

<svelte:window bind:innerWidth={width} />

{#if readingCharacter}
	<CastCharacterLines
		{bookId}
		character={readingCharacter}
		characters={cast.characters}
		{onChanged}
		onBack={() => (reading = null)}
	/>
{:else}
	<section class="roster">
		<header class="head">
			<div class="title">
				<h2>Characters</h2>
				<p class="muted">
					{speaking.length.toLocaleString()} people speak in this book. Main characters get a voice of
					their own; everyone else shares.
				</p>
			</div>
			<div class="tools">
				<input
					class="input search"
					type="search"
					placeholder="Find by name or alias"
					aria-label="Find a character"
					bind:value={query}
				/>
				<div class="chips" role="group" aria-label="Groups">
					<button
						type="button"
						class="chip"
						aria-pressed={only === 'all'}
						onclick={() => (only = 'all')}
					>
						Everyone <span>{counts.all}</span>
					</button>
					{#each GROUPS as g (g.id)}
						<button
							type="button"
							class="chip"
							aria-pressed={only === g.id}
							onclick={() => (only = g.id)}
						>
							{g.title} <span>{counts[g.id]}</span>
						</button>
					{/each}
				</div>
				<span class="spacer"></span>
				<div class="sort">
					<button
						type="button"
						class="btn btn-ghost"
						aria-haspopup="menu"
						aria-expanded={sorting}
						onclick={() => (sorting = !sorting)}
					>
						<ArrowDownUp size={16} aria-hidden="true" />{SORTS.find((s) => s.id === sort)?.label}
					</button>
					<Menu open={sorting} onClose={() => (sorting = false)} label="Sort" width="240px">
						{#each SORTS as s (s.id)}
							<button type="button" role="menuitem" onclick={() => (sort = s.id)}>
								{s.label}{#if s.id === sort}<span class="hint">Now</span>{/if}
							</button>
						{/each}
					</Menu>
				</div>
				{#if selecting}
					<button type="button" class="btn done-sel" onclick={stopSelecting}>Done selecting</button>
				{:else}
					<button type="button" class="btn btn-quiet" onclick={() => (selecting = true)}>
						Select
					</button>
				{/if}
			</div>
		</header>

		<div class="body">
			<div class="list">
				{#if live.length > 0 && !selecting}
					<CastDuplicates
						duplicates={live}
						{byId}
						{busy}
						onMerge={mergeDuplicate}
						onDismiss={dismiss}
					/>
				{/if}

				{#each groups as g (g.id)}
					{const limit = $derived(shown[g.id] ?? FIRST)}
					{const rest = $derived(g.characters.length - limit)}
					<section class="group">
						<div class="ghead">
							<h3>{g.title}</h3>
							<span class="muted">{g.characters.length} · {g.note}</span>
							<span class="spacer"></span>
							{#if selecting}
								<button
									type="button"
									class="link"
									onclick={() => selectAll(g.characters.map((c) => c.id))}
								>
									Select all {g.characters.length}
								</button>
								<button
									type="button"
									class="link range"
									aria-pressed={ranging}
									onclick={() => (ranging = !ranging)}
								>
									{ranging ? 'Now tap the last one' : 'Range'}
								</button>
							{/if}
						</div>
						<div class="rows">
							{#each g.characters.slice(0, limit) as c (c.id)}
								<CastRosterRow
									character={c}
									{most}
									{selecting}
									selected={selected.includes(c.id)}
									active={detail?.id === c.id}
									onTap={(e) => tap(c, e)}
								/>
							{/each}
							{#if rest > 0}
								<button
									type="button"
									class="more"
									onclick={() => (shown = { ...shown, [g.id]: limit + MORE })}
								>
									{selecting && g.characters.slice(limit).every((c) => selected.includes(c.id))
										? `and ${rest} more, all selected`
										: `Show ${Math.min(rest, MORE)} more`}
								</button>
							{/if}
						</div>
					</section>
				{:else}
					<p class="muted">
						{query.trim() ? `Nobody matches “${query.trim()}”.` : 'Nobody in this group.'}
					</p>
				{/each}

				{#if selecting && selected.length > 0}
					<BulkBar
						label="Selected characters"
						count="{selected.length} selected"
						detail={narrow
							? 'Range takes everything between two taps'
							: 'Shift-click selects a range'}
						onClear={() => (selected = [])}
					>
						{#snippet actions()}
							<button
								type="button"
								class="btn btn-primary tight"
								disabled={busy}
								onclick={() => (pooling = true)}
							>
								{narrow ? 'Background voices' : 'Give background voices'}
							</button>
							<button
								type="button"
								class="btn btn-quiet tight"
								disabled={busy}
								onclick={() => bulk({ generic: true }, `The narrator reads ${n(selected.length)}`)}
							>
								{narrow ? 'Narrator' : 'Narrator reads them'}
							</button>
						{/snippet}
						{#snippet more()}
							<button
								type="button"
								role="menuitem"
								disabled={busy || selected.length < 2}
								onclick={() => (merging = true)}
							>
								Merge into one character<span class="hint">
									For extras who are really the same person
								</span>
							</button>
							<button
								type="button"
								role="menuitem"
								disabled={busy}
								onclick={() =>
									bulk(
										{ pooled: false, generic: false },
										`${n(selected.length)} get a voice of their own`
									)}
							>
								Give each their own voice<span class="hint">
									Each is designed and auditioned on their own
								</span>
							</button>
							<button
								type="button"
								role="menuitem"
								disabled={selected.length !== 1}
								onclick={() => (reading = selected[0])}
							>
								Ask who really says their lines<span class="hint">
									{selected.length === 1
										? 'Rereads each line in its scene; nothing changes until you accept'
										: 'Pick one character for this'}
								</span>
							</button>
						{/snippet}
					</BulkBar>
				{/if}
			</div>

			{#if !narrow}
				<aside class="side">
					{#if pooling}
						<div class="panel">
							<CastPoolPanel
								{bookId}
								count={selected.length}
								{busy}
								onApply={(off, before) =>
									bulk(
										{ pooled: true, generic: false },
										`${n(selected.length)} now share background voices`,
										{ off, before }
									)}
								onCancel={() => (pooling = false)}
							/>
						</div>
					{:else if selecting}
						<div class="panel hintbox">
							<h3>Selecting</h3>
							<p>
								Click rows to add them. Shift-click the last of a run to take everything between.
								Select all on a group takes every one in it, including the ones not shown.
							</p>
						</div>
					{:else if detail}
						<div class="panel">
							<CastCharacterDetail
								{bookId}
								character={detail}
								{cast}
								{onChanged}
								onReadAll={() => (reading = detail.id)}
								onMerged={(id) => (detailId = id)}
							/>
						</div>
					{/if}
				</aside>
			{/if}
		</div>
	</section>

	{#if narrow && pooling}
		<Modal title="Background voices" onClose={() => (pooling = false)} width="520px" sheet>
			<CastPoolPanel
				{bookId}
				count={selected.length}
				{busy}
				onApply={(off, before) =>
					bulk(
						{ pooled: true, generic: false },
						`${n(selected.length)} now share background voices`,
						{ off, before }
					)}
				onCancel={() => (pooling = false)}
			/>
		</Modal>
	{:else if narrow && detailId && detail && !selecting}
		<Modal title={detail.name} onClose={() => (detailId = null)} width="560px" sheet>
			<CastCharacterDetail
				{bookId}
				character={detail}
				{cast}
				{onChanged}
				onReadAll={() => (reading = detail.id)}
				onMerged={(id) => (detailId = id)}
			/>
		</Modal>
	{/if}

	{#if merging && picked.length > 1}
		{const into = $derived(picked.toSorted((a, b) => b.line_count - a.line_count)[0])}
		<Confirm
			title="Merge into one character"
			message="{n(
				picked.length - 1
			)} and all their lines fold into {into.name}, whose name and voice they keep."
			confirmLabel="Merge"
			danger={false}
			onConfirm={mergeAll}
			onCancel={() => (merging = false)}
		/>
	{/if}
{/if}

<style>
	.roster {
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.head {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.title {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	h2 {
		font-family: var(--font-display);
		font-size: var(--fs-2xl);
		line-height: 1.1;
	}
	.tools {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		align-items: center;
	}
	.search {
		flex: 0 1 300px;
		border-radius: var(--pill);
	}
	.chips {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.chip {
		min-height: var(--hit);
		padding: 0 16px;
		border-radius: var(--pill);
		border: 1px solid var(--line-soft);
		font-weight: 600;
		color: var(--text-md);
	}
	.chip span {
		font-weight: 500;
		color: var(--text-lo);
	}
	.chip[aria-pressed='true'] {
		background: var(--elev3);
		border-color: var(--line);
		color: var(--text-hi);
	}
	.spacer {
		flex: 1;
	}
	.sort {
		position: relative;
	}
	.done-sel {
		border: 1px solid var(--action);
		color: var(--action);
	}
	.body {
		display: flex;
		flex-wrap: wrap;
		gap: 28px;
		align-items: flex-start;
	}
	.list {
		flex: 999 1 640px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.group {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.ghead {
		display: flex;
		align-items: center;
		gap: 10px;
		flex-wrap: wrap;
	}
	h3 {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
	}
	.ghead .muted {
		font-size: var(--fs-sm);
	}
	.link {
		min-height: 40px;
		padding: 0 14px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--action);
	}
	.link.range {
		color: var(--text-md);
		border: 1px solid var(--line-soft);
	}
	.link.range[aria-pressed='true'] {
		background: var(--elev3);
		color: var(--text-hi);
	}
	.rows {
		display: flex;
		flex-direction: column;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		overflow: hidden;
	}
	.rows > :global(.row:first-child) {
		border-top: 0;
	}
	.more {
		min-height: 48px;
		border-top: 1px solid var(--line-soft);
		font-weight: 600;
		color: var(--text-md);
	}
	.more:hover {
		background: var(--elev2);
	}
	.side {
		flex: 1 1 400px;
		max-width: 460px;
		position: sticky;
		top: calc(var(--topbar-h) + 16px);
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.panel {
		padding: 22px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.hintbox {
		display: flex;
		flex-direction: column;
		gap: 10px;
		border-style: dashed;
		border-color: var(--line);
		color: var(--text-md);
		line-height: 1.5;
	}
	@media (max-width: 700px) {
		h2 {
			font-size: var(--fs-xl);
		}
		.title .muted {
			font-size: var(--fs-sm);
		}
		.search {
			flex: 1 1 100%;
		}
		.chip {
			min-height: 40px;
			padding: 0 14px;
		}
		.sort {
			display: none;
		}
		.tight {
			min-width: 0;
			padding: 0 10px;
		}
		.list :global(.btn.btn-primary.tight) {
			flex: 1.6 1 0;
		}
		.list :global(.more .btn) {
			padding: 0 10px;
		}
		.rows {
			border-radius: 0;
			border-width: 1px 0;
			margin: 0 calc(-1 * clamp(16px, 3vw, 40px));
		}
	}
</style>
