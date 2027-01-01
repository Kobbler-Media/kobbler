<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import {
		getWatchHistory,
		removeWatchHistory,
		setWatchHistoryExcluded,
		type WatchHistoryItem,
		type WatchHistorySource
	} from '#lib/api/discover.js';
	import { addPage } from '#lib/state/addPage.js';
	import Rows from '#lib/manage/Rows.svelte';
	import Row from '#lib/manage/Row.svelte';
	import Segmented from '#lib/manage/Segmented.svelte';
	import { StatusPill, Confirm, toasts } from '@koblibs/ui';
	import {
		PAGE,
		SOURCES,
		excludeNext,
		historyHref,
		historyMeta,
		keyOf,
		selectable,
		titles,
		titlesOf
	} from './history.js';

	let { initial }: { initial: { items: WatchHistoryItem[]; total: number } } = $props();

	let items = $state<WatchHistoryItem[]>([]);
	let total = $state(0);
	let q = $state('');
	let source = $state<'' | WatchHistorySource>('');
	let selecting = $state(false);
	let picked = $state(new Set<string>());
	let busy = $state(false);
	let removing = $state(false);

	$effect(() => {
		items = initial.items;
		total = initial.total;
	});

	const chosen = $derived(items.filter((i) => picked.has(keyOf(i))));
	const hide = $derived(excludeNext(chosen));

	async function load(offset = 0) {
		const res = await getWatchHistory({
			source: source || undefined,
			search: q.trim() || undefined,
			limit: PAGE,
			offset
		});
		items = addPage(offset ? items : [], res.items, keyOf);
		total = res.total;
	}

	async function reload() {
		try {
			await load();
		} catch (e) {
			toasts.error('Could not load your history', e);
		}
	}

	let timer: ReturnType<typeof setTimeout> | undefined;
	function onSearch() {
		clearTimeout(timer);
		timer = setTimeout(reload, 300);
	}

	async function more() {
		busy = true;
		try {
			await load(items.length);
		} catch (e) {
			toasts.error('Could not load more', e);
		} finally {
			busy = false;
		}
	}

	function toggle(i: WatchHistoryItem) {
		const next = new Set(picked);
		const k = keyOf(i);
		if (next.has(k)) next.delete(k);
		else next.add(k);
		picked = next;
	}

	function done() {
		selecting = false;
		picked = new Set();
	}

	async function setExcluded() {
		const n = chosen.length;
		const exclude = hide;
		busy = true;
		try {
			await setWatchHistoryExcluded(titlesOf(chosen), exclude);
			toasts.show(
				exclude
					? `${titles(n)} no longer shape your suggestions`
					: `${titles(n)} shape your suggestions again`
			);
			done();
			await load();
		} catch (e) {
			toasts.error('Could not change that', e);
		} finally {
			busy = false;
		}
	}

	async function remove() {
		const n = chosen.length;
		await removeWatchHistory(titlesOf(chosen));
		removing = false;
		toasts.show(`Removed ${titles(n)} from your history`);
		done();
		await reload();
	}
</script>

<div class="tools">
	<label class="search">
		<Search size={18} aria-hidden="true" />
		<input
			class="input"
			type="search"
			placeholder="Find a title"
			aria-label="Find a title"
			bind:value={q}
			oninput={onSearch}
		/>
	</label>
	<Segmented
		label="Show"
		options={SOURCES}
		value={source}
		onchange={(id) => {
			source = id as typeof source;
			void reload();
		}}
	/>
	{#if items.some(selectable)}
		<button
			class="btn btn-quiet btn-sm"
			aria-pressed={selecting}
			onclick={() => (selecting ? done() : (selecting = true))}
		>
			{selecting ? 'Done' : 'Select'}
		</button>
	{/if}
</div>

{#if items.length === 0}
	<p class="empty muted">
		{q || source
			? 'Nothing in your history matches.'
			: 'Nothing watched yet. Finished movies and episodes show up here.'}
	</p>
{:else}
	<p class="muted count">{titles(total)}</p>
	<Rows label="Watch history">
		{#each items as i (keyOf(i))}
			<Row
				title={i.title}
				href={selecting ? null : historyHref(i)}
				art={i.poster_url}
				sub={historyMeta(i)}
				tone={i.excluded ? 'dim' : undefined}
			>
				{#snippet pill()}
					{#if i.excluded}<StatusPill label="Not used for suggestions" tone="quiet" />{/if}
				{/snippet}
				{#snippet actions()}
					{#if selecting && selectable(i)}
						<label class="check-hit">
							<input
								type="checkbox"
								checked={picked.has(keyOf(i))}
								onchange={() => toggle(i)}
							/><span class="sr-only">Select {i.title}</span>
						</label>
					{/if}
				{/snippet}
			</Row>
		{/each}
	</Rows>
	{#if items.length < total}
		<div class="more">
			<button class="btn btn-quiet" disabled={busy} onclick={more}>
				{busy ? 'Loading…' : 'Show more'}
			</button>
		</div>
	{/if}
{/if}

{#if selecting}
	<div class="selbar" role="region" aria-label="Selection">
		<span class="n">{picked.size} selected</span>
		<button
			class="btn btn-quiet btn-sm"
			onclick={() => (picked = new Set(items.filter(selectable).map(keyOf)))}
		>
			Select all {items.filter(selectable).length}
		</button>
		<span class="gap"></span>
		<button class="btn btn-quiet btn-sm" disabled={!chosen.length || busy} onclick={setExcluded}>
			{hide ? "Don't use for suggestions" : 'Use for suggestions'}
		</button>
		<button
			class="btn btn-danger btn-sm"
			disabled={!chosen.length || busy}
			onclick={() => (removing = true)}
		>
			Remove
		</button>
	</div>
{/if}

{#if removing}
	<Confirm
		title="Remove {titles(chosen.length)} from your history?"
		message="Watched marks and resume points are cleared for your profile. Titles that came from Stremio stay there, so they are only left out of your suggestions."
		confirmLabel="Remove"
		onCancel={() => (removing = false)}
		onConfirm={remove}
	/>
{/if}

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		margin-bottom: 16px;
	}
	.search {
		position: relative;
		flex: 1 1 220px;
		max-width: 360px;
		display: flex;
		align-items: center;
	}
	.search :global(svg) {
		position: absolute;
		left: 12px;
		color: var(--text-lo);
		pointer-events: none;
	}
	.search .input {
		padding-left: 38px;
		border-radius: var(--pill);
	}
	.count {
		font-size: var(--fs-sm);
		margin-bottom: 8px;
	}
	.empty {
		padding: 32px 0;
	}
	.more {
		display: flex;
		justify-content: center;
		padding: 24px 0;
	}
	.selbar {
		position: fixed;
		left: 50%;
		bottom: calc(16px + env(safe-area-inset-bottom, 0px));
		transform: translateX(-50%);
		z-index: var(--z-menu);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
		width: max-content;
		max-width: calc(100vw - 24px);
		padding: 10px 12px 10px 18px;
		border-radius: var(--r4);
		background: var(--elev2);
		border: 1px solid var(--line);
		box-shadow: var(--shadow-lift);
	}
	.n {
		font-weight: 650;
	}
	.gap {
		flex: 1;
		min-width: 8px;
	}
	@media (max-width: 700px) {
		.selbar {
			bottom: calc(76px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
