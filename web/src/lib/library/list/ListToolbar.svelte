<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import ListFilter from '@lucide/svelte/icons/list-filter';
	import Plus from '@lucide/svelte/icons/plus';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import X from '@lucide/svelte/icons/x';
	import { Modal } from '@koblibs/ui';
	import Choice from '#lib/ui/Choice.svelte';
	import ExtraField from './ExtraField.svelte';
	import FilterSection from './FilterSection.svelte';
	import PillChoice from './PillChoice.svelte';
	import { filterSections, isSet, said } from './sections.js';
	import {
		isFiltered,
		narrowedBy,
		setExtras,
		unset,
		usable,
		type ListSpec,
		type ListState
	} from './query.js';
	import type { Genre } from './section.js';
	import { thenBy, thenLabel, withSortAt } from './sorts.js';

	/** The one row above every library list. Where it doesn't fit on one line everything but the chips
	 *  moves behind one button. */
	let {
		spec,
		view,
		genres,
		total,
		manage,
		add,
		onchange
	}: {
		spec: ListSpec;
		view: ListState;
		genres: Genre[];
		total?: number;
		manage: boolean;
		add?: { label: string; run: () => void };
		onchange: (next: ListState, opts?: { typing?: boolean }) => void;
	} = $props();

	const phone = new MediaQuery('(max-width: 699px)');
	/** How wide the row was when it last had too little room. */
	let tooWide = $state(0);
	let room = $state(0);
	const compact = $derived(phone.current || (tooWide > 0 && room < tooWide));

	function fit(row: HTMLElement) {
		const measure = () => {
			room = row.clientWidth;
			if (!compact && row.scrollWidth > row.clientWidth) tooWide = row.scrollWidth;
		};
		const resized = new ResizeObserver(measure);
		const changed = new MutationObserver(measure);
		resized.observe(row);
		changed.observe(row, { childList: true, characterData: true, subtree: true });
		return () => {
			resized.disconnect();
			changed.disconnect();
		};
	}
	const can = <O extends { manage?: boolean }>(list: readonly O[]) =>
		list.filter((o) => manage || !o.manage);

	const filters = $derived(can(spec.filters));
	const keys = $derived(view.sort.split(','));
	// A shared link can carry an order this person isn't offered; it still shows as chosen.
	const sorts = $derived(spec.sorts.filter((o) => manage || !o.manage || keys.includes(o.id)));
	const extras = $derived(
		Object.entries(spec.extras ?? {})
			.filter(([, x]) => usable(x, view.filter, spec))
			.map(([key, x]) => [key, 'options' in x ? { ...x, options: can(x.options) } : x] as const)
			.filter(([, x]) => {
				if ('options' in x) return x.options.length > 1;
				return !('from' in x) || x.from.length > 0;
			})
	);
	const behind = $derived(extras.filter(([, x]) => x.more));
	const behindSet = $derived(setExtras(view, spec).filter(([, x]) => x.more).length);
	const setExtra = (key: string, value: string) =>
		onchange({ ...view, extras: { ...view.extras, [key]: value } });
	const second = $derived(spec.oneSort ? [] : thenBy(keys[0], sorts));
	const genreOptions = $derived([
		{ id: '', label: 'All genres' },
		...(view.genre && !genres.some((g) => g.name === view.genre)
			? [{ id: view.genre, label: view.genre }]
			: []),
		...genres.map((g) => ({
			id: g.name,
			label: g.name + (g.count === undefined ? '' : ` (${g.count})`)
		}))
	]);
	const thenOptions = $derived([
		{ id: '', label: 'Then by…' },
		...second.map((o) => ({ id: o.id, label: thenLabel(o) }))
	]);
	const narrowed = $derived(narrowedBy(view, spec) + (view.sort === spec.sorts[0].id ? 0 : 1));
	const adjustable = $derived(
		spec.searchable !== false || spec.genres || sorts.length > 1 || extras.length > 0
	);
	const counted = $derived(
		total === undefined
			? ''
			: `${total.toLocaleString('en-GB')} ${total === 1 ? spec.noun[0] : spec.noun[1]}`
	);

	/** More genres than this and they fold into a list. */
	const MANY = 30;

	let sheet = $state(false);
	let moreOpen = $state(false);
	let box = $state<HTMLInputElement>();
	let text = $state(untrack(() => view.q));
	let timer: ReturnType<typeof setTimeout> | undefined;
	onDestroy(() => clearTimeout(timer));

	// Someone still typing keeps their text: the URL lags behind it.
	$effect(() => {
		const q = view.q;
		if (document.activeElement !== box) text = q;
	});

	function typed() {
		clearTimeout(timer);
		timer = setTimeout(() => onchange({ ...view, q: text.trim() }, { typing: true }), 300);
	}

	function clearText() {
		clearTimeout(timer);
		text = '';
		onchange({ ...view, q: '' });
	}

	function clearMore() {
		const cleared = Object.fromEntries(behind.map(([k, x]) => [k, unset(x)]));
		onchange({ ...view, extras: { ...view.extras, ...cleared } });
	}

	function clearAll() {
		clearTimeout(timer);
		text = '';
		onchange({
			filter: view.filter,
			sort: spec.sorts[0].id,
			genre: '',
			q: '',
			extras: Object.fromEntries(Object.entries(spec.extras ?? {}).map(([k, x]) => [k, unset(x)]))
		});
	}
</script>

{#snippet choice(
	label: string,
	options: readonly { id: string; label: string }[],
	value: string,
	pick: (id: string) => void,
	on = false
)}
	<Choice {label} {options} {value} onchange={pick} {on} />
{/snippet}

{#snippet controls()}
	{#if spec.genres && (genres.length || view.genre)}
		{@render choice(
			'Genre',
			genreOptions,
			view.genre,
			(genre) => onchange({ ...view, genre }),
			!!view.genre
		)}
	{/if}
	{#each extras as [key, extra] (key)}
		{#if 'options' in extra && !extra.more}
			{@render choice(
				extra.label,
				extra.options,
				view.extras[key],
				(v) => setExtra(key, v),
				view.extras[key] !== extra.options[0].id
			)}
		{/if}
	{/each}
	{#if sorts.length > 1 && !view.q}
		{@render choice('Sort', sorts, keys[0], (v) =>
			onchange({ ...view, sort: withSortAt(view.sort, 0, v) })
		)}
	{/if}
	{#if second.length && !view.q}
		{@render choice('Then by', thenOptions, keys[1] ?? '', (v) =>
			onchange({ ...view, sort: withSortAt(view.sort, 1, v) })
		)}
	{/if}
{/snippet}

{#snippet fields(some: typeof extras)}
	{#each filterSections(some) as section (section.title)}
		<FilterSection
			title={section.title}
			value={said(section.fields, view.extras)}
			on={isSet(section.fields, view.extras)}
		>
			{#each section.fields as [key, extra] (key)}
				<ExtraField
					{extra}
					value={view.extras[key]}
					named={extra.label !== section.title}
					onchange={(v) => setExtra(key, v)}
				/>
			{/each}
		</FilterSection>
	{/each}
{/snippet}

{#snippet everything()}
	{#if spec.genres && (genres.length || view.genre)}
		<FilterSection title="Genre" value={view.genre || 'Any'} on={!!view.genre}>
			{#if genreOptions.length > MANY}
				<Choice
					label="Genre"
					options={genreOptions}
					value={view.genre}
					onchange={(genre) => onchange({ ...view, genre })}
					field
				/>
			{:else}
				<PillChoice
					label="Genre"
					options={genreOptions}
					value={view.genre}
					onchange={(genre) => onchange({ ...view, genre })}
				/>
			{/if}
		</FilterSection>
	{/if}
	{#if sorts.length > 1 && !view.q}
		<FilterSection
			title="Sort by"
			value={sorts.find((o) => o.id === keys[0])?.label ?? ''}
			on={view.sort !== spec.sorts[0].id}
		>
			<PillChoice
				label="Sort"
				options={sorts}
				value={keys[0]}
				onchange={(v) => onchange({ ...view, sort: withSortAt(view.sort, 0, v) })}
			/>
			{#if second.length}
				<Choice
					label="Then by"
					options={thenOptions}
					value={keys[1] ?? ''}
					onchange={(v) => onchange({ ...view, sort: withSortAt(view.sort, 1, v) })}
					field
				/>
			{/if}
		</FilterSection>
	{/if}
	{@render fields(extras)}
{/snippet}

{#snippet addButton(a: NonNullable<typeof add>)}
	<button type="button" class="btn btn-quiet add" onclick={a.run}>
		<Plus size={17} />
		{a.label}
	</button>
{/snippet}

{#snippet filterBox()}
	<div class="text">
		<ListFilter size={16} aria-hidden="true" />
		<input
			bind:this={box}
			class="input"
			type="search"
			placeholder="Filter"
			aria-label="Filter {spec.noun[1]} by name"
			bind:value={text}
			oninput={typed}
		/>
		{#if text}
			<button class="icon-btn clear" aria-label="Clear the text" onclick={clearText}>
				<X size={15} />
			</button>
		{/if}
	</div>
{/snippet}

<div class={['bar', { compact, phone: phone.current }]} {@attach fit}>
	{#if filters.length > 1}
		<div class={['chips', { segmented: spec.segmented }]} role="radiogroup" aria-label="Show">
			{#each filters as f (f.id)}
				<button
					type="button"
					class="chip"
					role="radio"
					aria-checked={view.filter === f.id}
					onclick={() => onchange({ ...view, filter: f.id })}
				>
					{f.label}
				</button>
			{/each}
		</div>
	{/if}
	{#if compact}
		{#if view.genre && !spec.segmented}
			<button
				type="button"
				class="chip genre"
				aria-label="Stop showing only {view.genre}"
				onclick={() => onchange({ ...view, genre: '' })}
			>
				<span>{view.genre}</span>
				<X size={15} aria-hidden="true" />
			</button>
		{/if}
		{#if filters.length < 2}<span class="count">{counted}</span>{/if}
		<span class="grow"></span>
		{#if !phone.current && spec.searchable !== false}{@render filterBox()}{/if}
		{#if adjustable}<button
				type="button"
				class={['more', { on: narrowed > 0 }]}
				aria-haspopup="dialog"
				onclick={() => (sheet = true)}
			>
				<SlidersHorizontal size={16} />
				Filters{narrowed ? ` (${narrowed})` : ''}
			</button>{/if}
		{#if add && spec.searchable !== false}
			<button type="button" class="icon-btn" aria-label={add.label} onclick={add.run}>
				<Plus size={22} />
			</button>
		{:else if add && !phone.current}{@render addButton(add)}{/if}
	{:else}
		{@render controls()}
		{#if behind.length}
			<button
				type="button"
				class={['more', { on: behindSet > 0 }]}
				aria-haspopup="dialog"
				onclick={() => (moreOpen = true)}
			>
				<SlidersHorizontal size={16} />
				More filters{behindSet ? ` (${behindSet})` : ''}
			</button>
		{/if}
		<span class="count" aria-live="polite">{counted}</span>
		<span class="grow"></span>
		{#if spec.searchable !== false}{@render filterBox()}{/if}
		{#if add}{@render addButton(add)}{/if}
	{/if}
</div>
{#if add && phone.current && spec.searchable === false}
	<div class="under">{@render addButton(add)}</div>
{/if}

{#if moreOpen && !compact}
	<Modal
		title="More filters"
		subtitle={counted}
		width="640px"
		sheet
		onClose={() => (moreOpen = false)}
	>
		{@render fields(behind)}
		{#snippet footer()}
			<button class="btn btn-quiet" disabled={!behindSet} onclick={clearMore}>Clear</button>
			<button class="btn btn-primary" onclick={() => (moreOpen = false)}>
				Show {counted || spec.noun[1]}
			</button>
		{/snippet}
	</Modal>
{/if}

{#if sheet && compact}
	<Modal
		title={sorts.length > 1 ? 'Filter and sort' : 'Filters'}
		subtitle={counted}
		width="640px"
		sheet
		bottomSheet={phone.current}
		onClose={() => (sheet = false)}
	>
		{#if phone.current && spec.searchable !== false}
			<div class="name">{@render filterBox()}</div>
		{/if}
		{@render everything()}
		{#snippet footer()}
			<button
				class="btn btn-quiet"
				disabled={!narrowed && !isFiltered(view, spec)}
				onclick={clearAll}
			>
				Clear
			</button>
			<button class="btn btn-primary" onclick={() => (sheet = false)}>
				Show {counted || spec.noun[1]}
			</button>
		{/snippet}
	</Modal>
{/if}

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 8px 26px;
		margin-bottom: 18px;
		--control-h: 36px;
	}
	.bar > :global(*) {
		flex: none;
	}
	.chips {
		display: flex;
		gap: 6px;
	}
	.chip {
		flex: none;
		min-height: var(--control-h);
		padding: 0 14px;
		border-radius: var(--pill);
		background: var(--elev1);
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-weight: 600;
		white-space: nowrap;
	}
	.chip:hover {
		background: var(--elev2);
	}
	.chip[aria-checked='true'] {
		background: var(--text-hi);
		color: var(--bg);
	}
	/* One choice of a few, so one control. */
	.segmented {
		gap: 0;
		padding: 3px;
		border-radius: var(--pill);
		background: var(--elev1);
	}
	.segmented .chip {
		min-height: calc(var(--control-h) - 6px);
		background: none;
	}
	.segmented .chip[aria-checked='true'] {
		background: var(--text-hi);
	}
	.genre {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		max-width: 38vw;
		padding-right: 10px;
		color: var(--action);
	}
	.genre span {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.more {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: var(--control-h);
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.more:hover {
		color: var(--text-hi);
	}
	.more.on {
		color: var(--action);
		font-weight: 600;
	}
	.count {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		white-space: nowrap;
	}
	.bar > .grow {
		flex: 1;
	}
	.name {
		margin-bottom: 20px;
	}
	.text {
		position: relative;
		display: flex;
		align-items: center;
	}
	.text > :global(svg) {
		position: absolute;
		left: 12px;
		color: var(--text-lo);
		pointer-events: none;
	}
	.text .input {
		padding: 0 34px;
	}
	.text .input::-webkit-search-cancel-button {
		display: none;
	}
	.bar .text .input {
		width: 170px;
		min-height: var(--control-h);
		border-radius: var(--pill);
		border-color: var(--line-soft);
		background: transparent;
		font-size: var(--fs-sm);
	}
	.clear {
		position: absolute;
		right: 0;
		width: 34px;
		height: 34px;
	}
	.under {
		--control-h: 38px;
		margin-bottom: 12px;
	}
	.add {
		min-height: var(--control-h);
		font-size: var(--fs-sm);
	}
	@media (pointer: coarse) {
		.bar {
			--control-h: var(--hit);
		}
	}
	.compact {
		gap: 10px;
	}
	.phone {
		--control-h: 38px;
		gap: 2px;
		margin: 0 -8px 12px 0;
	}
	.phone > .chips {
		flex: 0 1 auto;
		min-width: 0;
		margin: 0 4px 0 -16px;
		padding: 3px 12px 3px 16px;
		overflow-x: auto;
		scrollbar-width: none;
		mask-image: linear-gradient(to right, #000 calc(100% - 20px), transparent);
	}
	.phone .chips.segmented {
		flex: none;
		margin-left: 0;
		padding: 3px;
		mask-image: none;
	}
	.phone .more {
		padding: 0 8px;
		font-weight: 600;
	}
	.phone .icon-btn {
		flex: none;
	}
</style>
