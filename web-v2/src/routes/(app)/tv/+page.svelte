<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import Plus from '@lucide/svelte/icons/plus';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import * as api from '#lib/api/index.js';
	import type { TvShow } from '#lib/api/types.js';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import ListToolbar from '#lib/tv/ListToolbar.svelte';
	import { AlphaBar, toasts } from '@koblibs/ui';
	import ShowBulkBar from '#lib/tv/ShowBulkBar.svelte';
	import AddShowDialog from '#lib/tv/AddShowDialog.svelte';
	import {
		apiFilters,
		apiParams,
		appendUnique,
		canJump,
		listQuery,
		showTile,
		type ListState
	} from '#lib/tv/list.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();

	let shows = $state<TvShow[]>([]);
	let next = $state<string | null>(null);
	let prev = $state<string | null>(null);
	let loading = $state(false);
	let adding = $state(false);
	let selecting = $state(false);
	let picked = $state(new Set<string>());
	let sentinel = $state<HTMLDivElement>();
	let top = $state<HTMLDivElement>();

	// Each load (filter, sort, search, or a reload after a write) starts a fresh list.
	$effect(() => {
		shows = data.page.items;
		next = data.page.next_cursor;
		prev = data.page.prev_cursor ?? null;
	});

	const total = $derived(data.page.total_count);
	const jump = $derived(canJump(data.state));
	const selected = $derived(shows.filter((s) => picked.has(s.id)));

	function change(s: ListState, opts: { typing?: boolean } = {}) {
		void goto(link('/tv', listQuery(s)), { reset: false, replace: !!opts.typing });
	}

	async function more(backward = false) {
		const cursor = backward ? prev : next;
		if (!cursor || loading) return;
		loading = true;
		try {
			const r = await api.getTvShows(apiParams(data.state, { cursor, backward }));
			if (backward) {
				shows = appendUnique(r.items, shows);
				prev = r.prev_cursor ?? null;
			} else {
				shows = appendUnique(shows, r.items);
				next = r.next_cursor;
			}
		} catch (e) {
			toasts.error('Could not load more shows', e);
		} finally {
			loading = false;
		}
	}

	async function jumpTo(letter: string | null) {
		loading = true;
		try {
			let around: string | undefined;
			if (letter) {
				const { status, genre } = apiFilters(data.state);
				const first = await api.getTvShowFirstByLetter(letter, { status, genre });
				if (!first) {
					toasts.show(`No shows start with ${letter}`);
					return;
				}
				around = first.id;
			}
			const r = await api.getTvShows(apiParams(data.state, { around }));
			shows = r.items;
			next = r.next_cursor;
			prev = r.prev_cursor ?? null;
			top?.scrollIntoView({ block: 'start' });
		} catch (e) {
			toasts.error('Could not jump to that letter', e);
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		if (!sentinel) return;
		const io = new IntersectionObserver(
			(es) => {
				if (es.some((x) => x.isIntersecting)) void more();
			},
			{ rootMargin: '800px 0px' }
		);
		io.observe(sentinel);
		return () => io.disconnect();
	});

	function toggle(id: string) {
		const n = new Set(picked);
		if (n.has(id)) n.delete(id);
		else n.add(id);
		picked = n;
	}
</script>

<svelte:head><title>TV shows · kobbler</title></svelte:head>

<div class="page">
	<div class="page-head">
		<div>
			<h1>TV shows</h1>
			{#if total != null}<p class="muted count">{total} show{total === 1 ? '' : 's'}</p>{/if}
		</div>
		{#if auth.canManage}
			<div class="head-actions">
				<button
					class="btn btn-quiet"
					aria-pressed={selecting}
					onclick={() => {
						selecting = !selecting;
						picked = new Set();
					}}
				>
					<ListChecks size={18} />
					{selecting ? 'Stop selecting' : 'Select'}
				</button>
				<button class="btn btn-primary" onclick={() => (adding = true)}>
					<Plus size={18} /> Add a show
				</button>
			</div>
		{/if}
	</div>

	<ListToolbar state={data.state} genres={data.genres} manage={auth.canManage} onchange={change} />

	{#if selecting}
		<ShowBulkBar
			{selected}
			onselectall={() => (picked = new Set(shows.map((s) => s.id)))}
			onclear={() => {
				selecting = false;
				picked = new Set();
			}}
			ondone={async () => {
				picked = new Set();
				await invalidateAll();
			}}
		/>
	{/if}

	{#if jump && shows.length}
		<AlphaBar letters={data.letters} busy={loading} onjump={jumpTo} />
	{/if}

	<div class="body">
		<div bind:this={top} class="main">
			{#if prev}
				<div class="earlier">
					<button class="btn btn-quiet" disabled={loading} onclick={() => more(true)}>
						Show earlier titles
					</button>
				</div>
			{/if}
			{#if shows.length === 0}
				<div class="empty">
					{#if data.state.q || data.state.filter !== 'all' || data.state.genre}
						<p>No shows match.</p>
						<a class="btn btn-quiet" href={link('/tv')}>Clear filters</a>
					{:else}
						<p>No TV shows yet.</p>
						{#if auth.canManage}<button class="btn btn-primary" onclick={() => (adding = true)}>
								Add a show
							</button>{/if}
					{/if}
				</div>
			{:else}
				<ul class="grid">
					{#each shows as s (s.id)}
						<li class="cell" class:picked={picked.has(s.id)}>
							<PosterCard tile={showTile(s)} showStatus={!selecting} />
							{#if selecting}
								<button
									class="pick"
									aria-pressed={picked.has(s.id)}
									aria-label="Select {s.title}"
									onclick={() => toggle(s.id)}
								>
									<span class="box"></span>
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			<div bind:this={sentinel} class="sentinel" aria-hidden="true"></div>
			{#if loading}<p class="muted loading" role="status">Loading…</p>{/if}
		</div>
	</div>
</div>

{#if adding}<AddShowDialog onClose={() => (adding = false)} />{/if}

<style>
	.count {
		margin: 4px 0 0;
	}
	.head-actions {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(128px, 8.5vw + 40px, 200px), 1fr));
		gap: 20px 16px;
	}
	.cell {
		position: relative;
		--card-w: 100%;
	}
	.pick {
		position: absolute;
		inset: 0;
		border-radius: var(--r2);
		display: flex;
		align-items: flex-start;
		justify-content: flex-end;
		padding: 10px;
		background: transparent;
	}
	.picked .pick {
		box-shadow: inset 0 0 0 3px var(--action);
		background: color-mix(in srgb, var(--bg) 30%, transparent);
	}
	.box {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		border: 2px solid var(--cover-text);
		background: color-mix(in srgb, var(--bg) 50%, transparent);
	}
	.picked .box {
		background: var(--action);
		border-color: var(--action);
	}
	.earlier {
		display: flex;
		justify-content: center;
		margin-bottom: 16px;
	}
	.sentinel {
		height: 1px;
	}
	.loading {
		text-align: center;
		padding: 16px;
	}
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
	@media (max-width: 699px) {
		.grid {
			grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
			gap: 14px 10px;
		}
	}
</style>
