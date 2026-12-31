<script lang="ts" generics="T extends { id: string }">
	import { afterNavigate, beforeNavigate, goto } from '$app/navigation';
	import { untrack, type Snippet } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { AlphaBar, BulkBar, toasts } from '@koblibs/ui';
	import { link } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, onDebounced, type EventType } from '#lib/state/events.svelte.js';
	import EndlessGrid from './EndlessGrid.svelte';
	import { EndlessList } from './endless.svelte.js';
	import GridCell from './GridCell.svelte';
	import ListRails from './ListRails.svelte';
	import ListToolbar from './ListToolbar.svelte';
	import { recall, remember, rememberPlace, type Kept } from './memory.js';
	import { isDefault, isFiltered, urlQuery, type ListState } from './query.js';
	import type { RailKind } from './rails.js';
	import { hasLetters, type Genre, type ListData, type Section } from './section.js';
	import { Selection } from './selection.svelte.js';
	import { fromAround, fromStart } from './slice.js';
	import type { Place } from './window.js';

	let {
		title,
		headed = false,
		section,
		data,
		rails,
		subnav,
		add,
		note,
		detail,
		actions,
		more,
		card,
		empty,
		updates
	}: {
		title: string;
		/** Shows the title, for a list the menu has no name for. A phone has it in its top bar. */
		headed?: boolean;
		section: Section<T>;
		data: ListData<T>;
		/** Shown above the plain, unfiltered list only. */
		rails?: RailKind;
		subnav?: Snippet;
		add?: { label: string; run: () => void };
		/** The line on each card while selecting: what helps decide. */
		note?: (item: T) => string | undefined;
		/** Beside the number selected. */
		detail?: (items: T[]) => string | undefined;
		/** The two main buttons for a selection. Without them nothing can be selected. */
		actions?: Snippet<[T[]]>;
		more?: Snippet<[T[]]>;
		/** A cell that isn't the usual poster card. */
		card?: Snippet<[T]>;
		/** What to say when the whole list is empty, not just this view of it. */
		empty: Snippet;
		/** The server event that means this list changed. */
		updates?: EventType;
	} = $props();

	/** A shorter list is quicker to scroll than to jump around in. */
	const LETTERS_FROM = 40;

	const phone = new MediaQuery('(max-width: 699px)');
	const spec = $derived(section.spec);
	const view = $derived(data.state);
	const selection = new Selection();
	// svelte-ignore state_referenced_locally
	const list = new EndlessList<T>(fetchFor(data.state), section.seeks(data.state));

	let grid = $state<EndlessGrid<T>>();
	let railsRef = $state<ListRails>();
	let letters = $state.raw<string[]>([]);
	let genres = $state.raw<Genre[]>([]);
	let top = $state.raw<T | null>(null);
	/** The view being loaded, so a second choice adds to the first instead of undoing it. */
	let asked = $state.raw<ListState | null>(null);
	let jumping = $state<string | null>(null);
	let loadingAll = $state(false);
	let restore: { scrollY?: number; place: Place | null } | null = null;
	let key = '';

	const items = $derived(list.slice.items);
	const picked = $derived(
		selection.active ? items.filter((x) => selection.ids.has(x.id)) : ([] as T[])
	);
	const lettered = $derived(hasLetters(section, view) && (list.total ?? 0) >= LETTERS_FROM);
	const letter = $derived(jumping ?? (top && section.letters ? section.letters.of(top) : null));

	function fetchFor(s: ListState) {
		return (r: Parameters<Section<T>['fetch']>[1]) => section.fetch(s, r);
	}

	/** Takes on what a load brought: a new view, or the same one asked for again after a change. */
	function take(d: ListData<T>) {
		if (d.key === key) {
			if (d.first) void refresh();
			return;
		}
		key = d.key;
		selection.clear();
		const kept = recall<T>(d.key, section.spec.path);
		const fetch = fetchFor(d.state);
		const seeks = section.seeks(d.state);
		if (kept) {
			list.use(fetch, seeks, kept.slice, kept.total);
			restore = kept;
		} else if (d.first) {
			const slice = d.place ? fromAround(d.first) : fromStart(d.first);
			list.use(fetch, seeks, slice, d.first.total_count);
			restore = d.place ? { place: d.place } : null;
		}
	}
	// Before the first draw, so the titles are in it.
	untrack(() => take(data));
	$effect(() => {
		const d = data;
		untrack(() => take(d));
	});

	$effect(() => {
		let on = true;
		void data.letters.then((l) => on && (letters = l));
		void data.genres.then((g) => on && (genres = g));
		return () => (on = false);
	});

	function snapshot(): Kept<T> {
		return {
			slice: list.slice,
			total: list.total,
			scrollY,
			place: grid?.place() ?? null
		};
	}

	beforeNavigate(() => remember(key, snapshot()));

	afterNavigate((nav) => {
		const r = restore;
		if (!r) {
			if (nav.type !== 'enter' && nav.type !== 'popstate')
				scrollTo({ top: 0, behavior: 'instant' });
			return;
		}
		const back = () => {
			restore = null;
			if (!(r.place && grid?.reveal(r.place.id, r.place.y)) && r.scrollY !== undefined)
				scrollTo({ top: r.scrollY, behavior: 'instant' });
		};
		// After a reload SvelteKit scrolls once more, to a position that fitted a longer list.
		if (nav.type === 'enter') setTimeout(back);
		else back();
		// The list is as it was left; something in it may have changed since.
		if (r.scrollY !== undefined) void refresh();
	});

	function change(next: ListState, opts: { typing?: boolean } = {}) {
		asked = next;
		void goto(link(spec.path, urlQuery(next, spec)), {
			reset: false,
			replace: !!opts.typing
		}).finally(() => {
			if (asked === next) asked = null;
		});
	}

	function refresh(force = false) {
		void railsRef?.refresh();
		// A refresh can come before the view has gone back to its place.
		const place = restore?.place ?? grid?.place();
		return list.refresh(place?.id ?? null, force).catch(() => {});
	}

	/** After changing titles here: fetch them again and end the selection. */
	export async function changed() {
		selection.clear();
		await refresh(true);
	}

	/** After deleting titles here: they go at once, then the list is checked against the server. */
	export async function removed(ids: string[]) {
		list.remove(new Set(ids));
		await changed();
	}

	async function jump(to: string) {
		if (!section.letters) return;
		jumping = to;
		const under = parseFloat(
			getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')
		);
		try {
			const { of } = section.letters;
			const at = items.findIndex((x) => of(x) === to);
			if (at > 0 || (at === 0 && !list.slice.prev)) {
				grid?.reveal(items[at].id, under + 8);
				return;
			}
			const first = await section.letters.first(view, to);
			if (jumping !== to) return;
			if (!first) {
				toasts.show(`No ${spec.noun[1]} start with ${to}`);
				return;
			}
			await grid?.bring(first.id, under + 8);
		} catch (e) {
			toasts.error(`Could not jump to ${to}`, e);
		} finally {
			if (jumping === to) jumping = null;
		}
	}

	async function selectAll() {
		loadingAll = true;
		const ok = await list.all();
		loadingAll = false;
		if (ok) selection.all(list.slice.items.map((x) => x.id));
		else toasts.error(`Could not load every ${spec.noun[0]}`);
	}

	$effect(() => {
		const event = updates;
		if (!event) return;
		const heard = onDebounced(event, () => void refresh(), 800, 5000);
		return () => off(event, heard);
	});

	const tileFor = (item: T) => {
		const t = section.tile(item, view);
		return selection.active && note ? { ...t, meta: note(item) ?? t.meta } : t;
	};
</script>

<svelte:head><title>{title} · kobbler</title></svelte:head>
<svelte:window
	onpagehide={() => rememberPlace(key, grid?.place() ?? null)}
	onkeydown={(e) => {
		if (e.key === 'Escape' && !document.querySelector('[role=dialog], [role=menu]'))
			selection.clear();
	}}
/>

<div class={['page', { lettered }]}>
	<h1 class={headed && !phone.current ? 'title' : 'sr-only'}>{title}</h1>
	{#if subnav}{@render subnav()}{/if}

	<ListToolbar
		{spec}
		view={asked ?? view}
		{genres}
		total={list.total}
		manage={auth.canManage}
		{add}
		onchange={change}
	/>

	{#if rails && isDefault(view, spec)}
		<ListRails bind:this={railsRef} kind={rails} covers={section.covers} beside={lettered}>
			{#if items.length}<h2>All {spec.noun[1]}</h2>{/if}
		</ListRails>
	{/if}

	{#if items.length}
		<div class="grid">
			<EndlessGrid
				bind:this={grid}
				{list}
				label={title}
				settled={() => !restore}
				onview={(x) => (top = x)}
			>
				{#snippet cell(item: T)}
					{#if card}
						{@render card(item)}
					{:else}
						<GridCell
							tile={tileFor(item)}
							badge={section.badge ?? (view.filter === 'wanted' ? 'none' : 'library')}
							covers={section.covers}
							checked={selection.ids.has(item.id)}
							active={selection.active}
							ontoggle={actions
								? (shift) =>
										selection.toggle(
											items.map((x) => x.id),
											item.id,
											shift
										)
								: undefined}
						/>
					{/if}
				{/snippet}
			</EndlessGrid>
		</div>
	{:else if isFiltered(view, spec)}
		<div class="empty">
			<p>No {spec.noun[1]} match.</p>
			<a class="btn btn-quiet" href={link(spec.path)}>Clear filters</a>
		</div>
	{:else}
		<div class="empty">{@render empty()}</div>
	{/if}

	{#if selection.active && actions}
		<BulkBar
			label="Selected {spec.noun[1]}"
			count="{selection.ids.size.toLocaleString('en-GB')} selected"
			detail={detail?.(picked)}
			onSelectAll={loadingAll || selection.ids.size >= (list.total ?? items.length)
				? undefined
				: selectAll}
			selectAll="Select all {(list.total ?? items.length).toLocaleString('en-GB')}"
			onClear={() => selection.clear()}
			more={more ? moreActions : undefined}
		>
			{#snippet actions()}{@render mainActions()}{/snippet}
		</BulkBar>
	{/if}
</div>

{#snippet mainActions()}{@render actions?.(picked)}{/snippet}
{#snippet moreActions()}{@render more?.(picked)}{/snippet}

{#if lettered}
	<AlphaBar {letters} current={letter} onjump={(l) => void jump(l)} />
{/if}

<style>
	.page {
		--alpha-top: var(--topbar-h);
		padding-top: 4px;
	}
	.title {
		margin: 4px 0 14px;
		font-size: var(--fs-2xl);
	}
	h2 {
		margin-bottom: 12px;
		font-size: var(--fs-xl);
	}
	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
	@media (max-width: 699px) {
		h2 {
			font-size: 19px;
			margin-bottom: 8px;
		}
		/* Room for the letters beside the covers. */
		.lettered .grid {
			margin-right: 8px;
		}
	}
</style>
