<script lang="ts">
	import { untrack } from 'svelte';
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import Download from '@lucide/svelte/icons/download';
	import History from '@lucide/svelte/icons/history';
	import Ban from '@lucide/svelte/icons/ban';
	import type { IndexerRelease, LibrarySearchResponse } from '#lib/api/types.js';
	import { formatBytes } from '#lib/media/format.js';

	let {
		entityTitle,
		searchFn,
		smartSearchFn,
		queueFn,
		wantFn,
		scopeLabel = 'this type',
		onClose
	}: {
		entityTitle: string;
		searchFn: (query: string, scope?: string) => Promise<LibrarySearchResponse>;
		smartSearchFn?: () => Promise<LibrarySearchResponse>;
		queueFn: (release: IndexerRelease, source: string) => Promise<void>;
		wantFn?: () => Promise<void>;
		scopeLabel?: string;
		onClose: () => void;
	} = $props();

	let mode = $state<'best' | 'manual'>(untrack(() => (smartSearchFn ? 'best' : 'manual')));
	let query = $state(untrack(() => entityTitle));
	let anyCategory = $state(false);
	let results = $state<IndexerRelease[]>([]);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let searched = $state(false);
	let grabbing = $state<string | null>(null);
	let wanting = $state(false);

	async function run(fn: () => Promise<LibrarySearchResponse>) {
		loading = true;
		error = null;
		results = [];
		try {
			results = (await fn()).results;
		} catch (e) {
			error = errorText(e, 'Search failed');
		} finally {
			loading = false;
			searched = true;
		}
	}

	$effect(() => {
		if (mode === 'best' && smartSearchFn && !searched) untrack(() => run(smartSearchFn));
	});

	function manual(e?: SubmitEvent) {
		e?.preventDefault();
		mode = 'manual';
		if (query.trim()) void run(() => searchFn(query.trim(), anyCategory ? 'any' : undefined));
	}

	async function grab(r: IndexerRelease) {
		if (grabbing) return;
		grabbing = r.guid ?? r.title;
		try {
			await queueFn(r, r.indexer ?? 'manual');
			toasts.show(`Downloading "${r.title}"`);
			onClose();
		} catch (e) {
			toasts.error('Could not start the download', e);
		} finally {
			grabbing = null;
		}
	}

	async function want() {
		if (!wantFn) return;
		wanting = true;
		try {
			await wantFn();
			toasts.show('Added to Wanted. kobbler will grab the best release it finds.');
			onClose();
		} catch (e) {
			toasts.error('Could not add to Wanted', e);
		} finally {
			wanting = false;
		}
	}

	function age(iso?: string): string {
		if (!iso) return '';
		const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
		if (d < 1) return 'today';
		if (d < 30) return `${d}d`;
		if (d < 365) return `${Math.floor(d / 30)}mo`;
		return `${Math.floor(d / 365)}y`;
	}
	const score = (r: IndexerRelease) => (typeof r.score === 'number' ? r.score : null);
</script>

<Modal title="Releases for {entityTitle}" {onClose} width="860px" sheet>
	<div class="bar">
		{#if smartSearchFn}
			<div class="seg" role="tablist" aria-label="Search mode">
				<button
					role="tab"
					aria-selected={mode === 'best'}
					class:on={mode === 'best'}
					onclick={() => {
						mode = 'best';
						searched = false;
					}}
				>
					Best matches
				</button>
				<button
					role="tab"
					aria-selected={mode === 'manual'}
					class:on={mode === 'manual'}
					onclick={() => (mode = 'manual')}
				>
					Search by name
				</button>
			</div>
		{/if}
		{#if mode === 'manual'}
			<form class="q" onsubmit={manual}>
				<input class="input" bind:value={query} aria-label="Release search" />
				<button class="btn btn-primary btn-sm" type="submit" disabled={loading}>Search</button>
			</form>
			<label class="any">
				<input type="checkbox" bind:checked={anyCategory} /> Include releases filed outside {scopeLabel}
				categories
			</label>
		{/if}
	</div>

	{#if loading}
		<p class="state">Searching indexers…</p>
	{:else if error}
		<p class="state err" role="alert">{error}</p>
	{:else if searched && results.length === 0}
		<p class="state">
			No releases found.{#if mode === 'best'}
				Try searching by name.{/if}
		</p>
	{:else if results.length}
		<ul class="list">
			{#each results as r (r.guid ?? r.title)}
				{@const s = score(r)}
				<li>
					<div class="main">
						<span class="t" title={r.title}>{r.title}</span>
						<span class="meta">
							{#if s !== null}<span
									class="score"
									class:hi={s >= 0.8}
									class:mid={s >= 0.5 && s < 0.8}
								>
									{Math.round(s * 100)}% match
								</span>{/if}
							{#if r.size}<span>{formatBytes(r.size)}</span>{/if}
							{#if r.seeders != null}<span>{r.seeders} seeders</span>{/if}
							{#if r.indexer}<span>{r.indexer}</span>{/if}
							{#if r.publish_date}<span>{age(r.publish_date)}</span>{/if}
							{#if r.previously_downloaded}<span class="warn">
									<History size={13} /> Downloaded before
								</span>{/if}
							{#if r.rejected_release}<span class="bad">
									<Ban size={13} /> Rejected before
								</span>{/if}
						</span>
					</div>
					<button class="btn btn-quiet btn-sm" disabled={!!grabbing} onclick={() => grab(r)}>
						<Download size={16} />
						{grabbing === (r.guid ?? r.title) ? 'Starting…' : 'Grab'}
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#snippet footer()}
		{#if wantFn}
			<p class="hint">Or let kobbler keep looking and grab the best release when one appears.</p>
			<button class="btn btn-primary" onclick={want} disabled={wanting}>
				{wanting ? 'Adding…' : 'Add to Wanted'}
			</button>
		{:else}
			<button class="btn btn-quiet" onclick={onClose}>Close</button>
		{/if}
	{/snippet}
</Modal>

<style>
	.bar {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-bottom: 12px;
	}
	.seg {
		display: inline-flex;
		align-self: flex-start;
		padding: 3px;
		border-radius: var(--pill);
		background: var(--elev2);
	}
	.seg button {
		height: 34px;
		padding: 0 14px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--text-md);
	}
	.seg button.on {
		background: var(--elev3);
		color: var(--text-hi);
	}
	.q {
		display: flex;
		gap: 8px;
	}
	.any {
		display: flex;
		gap: 8px;
		align-items: center;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.state {
		padding: 32px 0;
		text-align: center;
		color: var(--text-lo);
	}
	.err {
		color: var(--err);
	}
	.list {
		list-style: none;
		padding: 0;
		margin: 0;
	}
	li {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 4px;
		border-bottom: 1px solid var(--line-soft);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.t {
		font-weight: 550;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.meta {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.meta span {
		display: inline-flex;
		gap: 4px;
		align-items: center;
	}
	.score {
		color: var(--err);
		font-weight: 650;
	}
	.score.mid {
		color: var(--warn);
	}
	.score.hi {
		color: var(--ok);
	}
	.warn {
		color: var(--warn);
	}
	.bad {
		color: var(--err);
	}
	.hint {
		flex: 1;
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
</style>
