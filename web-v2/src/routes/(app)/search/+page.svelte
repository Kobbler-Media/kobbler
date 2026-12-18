<script lang="ts">
	import { goto } from '$app/navigation';
	import Search from '@lucide/svelte/icons/search';
	import Art from '#lib/ui/Art.svelte';
	import ResultRow from '#lib/library/ResultRow.svelte';
	import AddSearch from '#lib/library/AddSearch.svelte';
	import { unifiedSearch, type UnifiedSearchResponse } from '#lib/api/index.js';
	import { SEARCH_STEP, mayHaveMore, searchView } from '#lib/library/searchPage.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toasts } from '@koblibs/ui';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();

	let text = $state('');
	let res = $state<UnifiedSearchResponse | null>(null);
	let limit = $state(SEARCH_STEP);
	let loadingMore = $state(false);

	$effect(() => {
		text = data.q;
		res = data.res;
		limit = SEARCH_STEP;
	});

	// The add view is for managers; anyone else who lands on it gets their library results.
	const add = $derived(data.add && auth.canManage);
	$effect(() => {
		if (add || res || !data.q || auth.status !== 'authed') return;
		unifiedSearch(data.q, SEARCH_STEP).then(
			(r) => (res = r),
			(e) => toasts.error('Search failed', e)
		);
	});
	const access = $derived({ canManage: auth.canManage, isAdmin: auth.isAdmin });
	const view = $derived(res ? searchView(res, data.section, data.passages ?? [], access) : null);
	const allSections = $derived(
		res ? searchView(res, null, data.passages ?? [], access).sections : []
	);

	function go(patch: Record<string, string | undefined>, replace = true) {
		const query = {
			q: data.q || undefined,
			add: data.add ? '1' : undefined,
			in: data.section ?? undefined,
			kind: data.kind ?? undefined,
			provider: data.provider ?? undefined,
			...patch
		};
		return goto(link('/search', query), { replace, reset: false });
	}

	function submit(e: Event) {
		e.preventDefault();
		void go({ q: text.trim() || undefined, in: undefined }, false);
	}

	async function more() {
		if (!res) return;
		loadingMore = true;
		try {
			const next = limit + SEARCH_STEP;
			res = await unifiedSearch(data.q, next);
			limit = next;
		} catch (e) {
			toasts.error('Could not load more results', e);
		} finally {
			loadingMore = false;
		}
	}
</script>

<svelte:head><title>{data.q ? `${data.q} · Search` : 'Search'} · kobbler</title></svelte:head>

<div class="page">
	<form class="q" role="search" onsubmit={submit}>
		<Search size={20} aria-hidden="true" />
		<input
			class="input"
			type="search"
			placeholder={add ? 'Find a movie, show or book to add' : 'Search your library'}
			aria-label="Search"
			bind:value={text}
		/>
		<button class="btn btn-primary">Search</button>
	</form>

	{#if auth.canManage}
		<div class="modes" role="tablist" aria-label="Search in">
			<a
				role="tab"
				aria-selected={!add}
				class:on={!add}
				href={link('/search', { q: data.q || undefined })}
			>
				Your library
			</a>
			<a
				role="tab"
				aria-selected={add}
				class:on={add}
				href={link('/search', { q: data.q || undefined, add: '1' })}
			>
				Find to add
			</a>
		</div>
	{/if}

	{#if add}
		<AddSearch
			q={data.q}
			kind={data.kind}
			provider={data.provider}
			onchange={(p) =>
				go({
					kind: p.kind ?? data.kind ?? undefined,
					provider: p.provider ?? data.provider ?? undefined
				})}
		/>
	{:else if !data.q}
		<div class="empty">
			<h2>Search your library</h2>
			<p>
				Movies, shows, books, people, channels and lines inside your books. Press Ctrl K anywhere
				for quick find.
			</p>
		</div>
	{:else if view && view.total === 0}
		<div class="empty">
			<h2>Nothing in your library matches "{data.q}"</h2>
			{#if auth.canManage}<p>
					<a class="btn btn-quiet" href={link('/search', { q: data.q, add: '1' })}>
						Find it to add
					</a>
				</p>{/if}
		</div>
	{:else if view}
		{#if allSections.length > 1}
			<div class="chips" role="group" aria-label="Show">
				<button
					class:on={!data.section}
					aria-pressed={!data.section}
					onclick={() => go({ in: undefined })}
				>
					All
				</button>
				{#each allSections as s (s.key)}
					<button
						class:on={data.section === s.key}
						aria-pressed={data.section === s.key}
						onclick={() => go({ in: s.key })}
					>
						{s.label}
					</button>
				{/each}
			</div>
		{/if}

		{#if view.top.length}
			<section>
				<h2>Top matches</h2>
				<ul class="top">
					{#each view.top as t (t.key)}
						<li>
							<a href={t.href} class="tile">
								<span class="art" class:round={t.round}>
									<Art src={t.thumb} alt="" ratio={t.round ? '1 / 1' : '2 / 3'} seed={t.title} />
								</span>
								<span class="tt">
									<span class="kind">{t.kind}</span>
									<strong>{t.title}</strong>
									{#if t.detail}<span class="muted">{t.detail}</span>{/if}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</section>
		{/if}

		{#each view.sections as s (s.key)}
			<section>
				<h2>{s.label} <span class="muted">{s.items.length}</span></h2>
				<ul class="rows">
					{#each s.items as item (item.key)}<ResultRow {item} />{/each}
				</ul>
			</section>
		{/each}

		{#if data.passages === null && (!data.section || data.section === 'passages')}
			<p class="muted note">Passages inside books couldn't be searched just now.</p>
		{/if}

		{#if res && mayHaveMore(res, limit)}
			<div class="more">
				<button class="btn btn-quiet" disabled={loadingMore} onclick={more}>
					{loadingMore ? 'Loading…' : 'Show more results'}
				</button>
			</div>
		{/if}
	{/if}
</div>

<style>
	.q {
		position: relative;
		display: flex;
		gap: 8px;
		align-items: center;
		max-width: 760px;
		margin-bottom: 16px;
	}
	.q :global(svg) {
		position: absolute;
		left: 16px;
		color: var(--text-lo);
	}
	.q input {
		padding-left: 46px;
		border-radius: var(--pill);
		min-height: 52px;
		font-size: var(--fs-lg);
	}
	.modes {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--line-soft);
		margin-bottom: 20px;
	}
	.modes a {
		height: 48px;
		display: flex;
		align-items: center;
		padding: 0 16px;
		font-weight: 650;
		color: var(--text-lo);
		border-bottom: 2px solid transparent;
		margin-bottom: -1px;
	}
	.modes a.on {
		color: var(--text-hi);
		border-bottom-color: var(--action);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 20px;
	}
	.chips button {
		min-height: var(--hit);
		padding: 0 16px;
		border-radius: var(--pill);
		background: var(--elev1);
		font-weight: 600;
		color: var(--text-md);
	}
	.chips button.on {
		background: var(--text-hi);
		color: var(--bg);
	}
	section {
		margin-bottom: 28px;
		max-width: 960px;
	}
	h2 {
		font-size: var(--fs-lg);
		margin-bottom: 10px;
	}
	.top,
	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.top {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
		gap: 12px;
	}
	.tile {
		display: flex;
		gap: 14px;
		align-items: center;
		padding: 12px;
		border-radius: var(--r3);
		background: var(--elev1);
		height: 100%;
	}
	.tile:hover {
		background: var(--elev2);
	}
	.art {
		flex: none;
		width: 72px;
		border-radius: var(--r2);
		overflow: hidden;
	}
	.art.round {
		border-radius: 50%;
	}
	.tt {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.tt strong {
		font-size: var(--fs-lg);
	}
	.kind {
		font-size: var(--fs-xs);
		color: var(--text-lo);
		font-weight: 650;
	}
	.note {
		margin-bottom: 20px;
	}
	.more {
		display: flex;
		justify-content: center;
	}
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
	.empty h2 {
		color: var(--text-hi);
	}
</style>
