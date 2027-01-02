<script lang="ts">
	import { untrack } from 'svelte';
	import SearchIcon from '@lucide/svelte/icons/search';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Compass from '@lucide/svelte/icons/compass';
	import X from '@lucide/svelte/icons/x';
	import { goto } from '$app/navigation';
	import { registerOverlay, unregisterOverlay } from '@koblibs/ui';
	import { ui } from '#lib/state/ui.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { getDiscoverListFilters, type DiscoverListFilters } from '#lib/api/discover.js';
	import { chat } from '#lib/state/chat.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { FIND_KINDS, findKinds, takeTurns, type FindKind } from './find.js';
	import { forgetRecents, loadRecents, remember } from './recents.js';
	import { browseMatches } from './browse.js';
	import { canNarrow, discoverNarrowed, isNarrowed, narrowParams, NO_NARROW } from './narrow.js';
	import NarrowBar from './NarrowBar.svelte';
	import { hasMore, scoped, sections, type ResultItem } from './results.js';
	import { isLink, namesKinds, type Row, type RowSection } from './rows.js';
	import { scopeDef, scopesFor, stepScope, takePrefix, type Scope } from './scopes.js';
	import { PaletteSearch } from './search.svelte.js';
	import { QUESTIONS, quickJumps, recentsIn } from './start.js';
	import { step, type Direction } from './step.js';
	import { beyond, onWall, WALL_SCOPES, wallOf, withArt, within } from './wall.js';
	import AskPanel from './AskPanel.svelte';
	import FindBar from './FindBar.svelte';
	import PaletteRow from './PaletteRow.svelte';
	import PaletteTile from './PaletteTile.svelte';
	import ScopeChips from './ScopeChips.svelte';
	import TitleChips from './TitleChips.svelte';

	let dialog = $state<HTMLDialogElement>();
	let input = $state<HTMLInputElement>();
	let list = $state<HTMLDivElement>();
	let sel = $state(0);
	/** The arrows have left the box for the results, so left and right are theirs too. */
	let inResults = $state(false);
	let kind = $state<FindKind | null>(null);
	let provider = $state('');
	let recents = $state.raw<ResultItem[]>([]);
	let narrow = $state.raw(NO_NARROW);
	let choices = $state.raw<DiscoverListFilters | null>(null);
	const search = new PaletteSearch();

	const user = $derived(auth.me?.user_id ?? '');
	const access = $derived({
		canManage: auth.canManage,
		isAdmin: auth.isAdmin,
		isKids: auth.isKids
	});
	const canFind = $derived(!auth.isKids);
	// An admin keeps the Ask chip without a chat model, because it says where to set one up.
	const scopes = $derived(
		scopesFor({
			isKids: auth.isKids,
			on: auth.shown,
			canAsk: auth.isAdmin || chat.available !== false
		})
	);
	const scope = $derived(ui.paletteScope);
	const q = $derived(ui.paletteQuery.trim());
	const asking = $derived(scope === 'ask');
	const narrows = $derived(canNarrow(scope, auth.isKids) && !!choices);
	const held = $derived(narrows ? narrow : NO_NARROW);

	$effect(() => {
		if (!auth.isKids) void chat.checkAvailable();
	});

	$effect(() => {
		if (!ui.paletteOpen || !dialog) return;
		const el = dialog;
		const close = () => ui.closePalette();
		registerOverlay('palette', close);
		untrack(() => {
			recents = loadRecents(user);
			narrow = NO_NARROW;
			search.added = {};
			// Search works without them, so a failure only leaves the filters out.
			if (!choices && !auth.isKids)
				getDiscoverListFilters().then(
					(f) => (choices = f),
					() => {}
				);
		});
		el.showModal();
		input?.focus();
		return () => {
			unregisterOverlay('palette');
			el.close();
		};
	});

	$effect(() => {
		void [q, scope, kind, provider, held, ui.paletteOpen];
		untrack(() => {
			sel = q ? 0 : -1;
			inResults = false;
			list?.scrollTo({ top: 0 });
		});
	});

	$effect(() => {
		if (!ui.paletteOpen) return;
		const offered = kind ? [kind] : findKinds(auth.shown).map((k) => k.id);
		const kinds = offered.filter((k) => k !== 'book' || !isNarrowed(held));
		const request = {
			q,
			scope,
			canFind,
			kinds,
			provider: provider || undefined,
			narrow: narrowParams(held)
		};
		return untrack(() => search.schedule(request));
	});

	function setScope(s: Scope) {
		ui.paletteScope = s;
		input?.focus();
	}

	function type(raw: string) {
		const hit = asking ? null : takePrefix(raw, scopes);
		if (hit) ui.paletteScope = hit.scope;
		ui.paletteQuery = hit ? hit.q : raw;
	}

	function ask(question = q) {
		setScope('ask');
		ui.paletteQuery = '';
		void chat.send(question);
	}

	const start = $derived.by<RowSection[]>(() => {
		if (isNarrowed(held)) {
			const href = discoverNarrowed(held);
			return [
				{
					key: 'browse',
					rows: [
						{
							key: 'browse',
							title: 'Browse these on Discover',
							icon: Compass,
							run: () => go(href)
						}
					]
				}
			];
		}
		const recent = recentsIn(recents, scope);
		const out: RowSection[] = [];
		if (recent.length)
			out.push({
				key: 'recent',
				label: 'Recent',
				mixed: true,
				rows: recent,
				action: {
					label: 'Clear',
					run: () => {
						forgetRecents(user);
						recents = [];
					}
				}
			});
		if (scope !== 'all') return out;
		out.push({
			key: 'jump',
			label: 'Go to',
			tiles: true,
			rows: quickJumps(access, auth.menu).map((j) => ({
				key: 'jump:' + j.href,
				title: j.label,
				icon: j.icon,
				run: () => go(link(j.href))
			}))
		});
		if (chat.available && !auth.isKids)
			out.push({
				key: 'questions',
				label: 'Ask kobbler',
				rows: QUESTIONS.slice(0, 3).map((title) => ({
					key: 'ask:' + title,
					title,
					icon: Sparkles,
					run: () => ask(title)
				}))
			});
		return out;
	});

	const late = $derived(
		search.late.map((l) => ({ kinds: l.kinds, items: takeTurns(l.found.groups) }))
	);
	const wall = $derived.by(() => {
		const known = withArt(
			wallOf(search.wall, access),
			late.flatMap((l) => l.items)
		);
		return { ...known, titles: known.titles.map((i) => search.added[i.key] ?? i) };
	});
	const counts = $derived(
		q && !asking
			? Object.fromEntries(
					WALL_SCOPES.map((s) => {
						const w = within(wall, s);
						return [s, w.titles.length + w.parts.length];
					})
				)
			: {}
	);

	const onThisWall = $derived.by<RowSection[]>(() => {
		if (!q || !onWall(scope)) return [];
		const { titles, parts } = within(wall, scope as 'all');
		const shown = scope === 'all' ? parts.slice(0, 4) : parts;
		const out: RowSection[] = [];
		if (titles.length)
			out.push({
				key: 'wall',
				posters: true,
				rows: titles,
				action:
					search.wallCut && scope !== 'all'
						? {
								label: search.loadingMore ? 'Loading' : 'Show more',
								run: () => search.loadingMore || void search.moreWall(q)
							}
						: undefined
			});
		if (shown.length)
			out.push({
				key: 'parts',
				label: 'Seasons and episodes',
				mixed: true,
				rows: shown,
				action:
					parts.length > shown.length
						? { label: `See all ${parts.length}`, run: () => setScope('tv') }
						: undefined
			});
		return out;
	});

	const inLibrary = $derived.by<RowSection[]>(() => {
		if (scope === 'find' || scope === 'ask') return [];
		const opts = { access, settings: search.settings };
		const passages = search.passages.length
			? [{ key: 'passages', label: 'Lines in your books', rows: search.passages }]
			: [];
		if (scope === 'all')
			return sections(search.library, { ...opts, q }).map((s) => ({
				key: s.scope,
				label: s.label,
				rows: s.items,
				action: s.more
					? {
							label: s.total ? `See all ${s.total.toLocaleString('en-GB')}` : 'See all',
							run: () => setScope(s.scope)
						}
					: undefined
			}));
		if (onWall(scope)) return passages;
		const listed = scope;
		const rows: Row[] = scoped(search.library, listed, opts);
		if (rows.length && !search.searching && hasMore(search.library, listed))
			rows.push({
				key: 'more',
				title: search.loadingMore ? 'Loading' : 'Show more',
				run: () => search.loadingMore || void search.more(q, listed)
			});
		return [...(rows.length ? [{ key: scope, rows }] : []), ...passages];
	});

	const fromProviders = $derived.by<RowSection[]>(() => {
		if (scope !== 'find') {
			// An audiobook search has no wall, and its books were asked for by the same name.
			return late.flatMap(({ kinds, items }) => {
				const rows = beyond(wall, items).filter((i) => i.status !== 'library' || onWall(scope));
				const books = kinds.includes('book');
				return rows.length
					? [
							{
								key: books ? 'late-books' : 'late-videos',
								label: books ? 'More books' : 'More movies and shows',
								posters: true,
								rows
							}
						]
					: [];
			});
		}
		const f = search.found;
		return (f?.groups ?? []).map((g) => ({
			key: 'find-' + g.kind,
			label: f!.groups.length > 1 ? FIND_KINDS.find((k) => k.id === g.kind)?.label : undefined,
			rows: kind ? g.items : g.items.slice(0, 6),
			showOwned: true,
			action:
				!kind && g.items.length > 6
					? { label: `See all ${g.items.length}`, run: () => void (kind = g.kind) }
					: undefined
		}));
	});

	const browse = $derived.by<RowSection[]>(() => {
		if (scope !== 'all' && scope !== 'find') return [];
		const rows = browseMatches(q, choices, auth.shown).map((t) => ({
			key: 'browse:' + t.href,
			title: t.name,
			hint: t.kind,
			icon: Compass,
			run: () => go(t.href)
		}));
		return rows.length ? [{ key: 'browse', label: 'Browse', rows }] : [];
	});

	const elsewhere = $derived.by<RowSection[]>(() => {
		if (scope !== 'all') return [];
		const rows: Row[] = [];
		if (chat.available && !auth.isKids)
			rows.push({
				key: 'ask',
				title: `Ask kobbler "${q}"`,
				icon: Sparkles,
				run: () => ask()
			});
		return rows.length ? [{ key: 'elsewhere', rows }] : [];
	});

	// What the providers add comes last: it is late, and nothing already there may move for it.
	const view = $derived(
		q ? [...onThisWall, ...inLibrary, ...browse, ...elsewhere, ...fromProviders] : start
	);
	const flat = $derived(view.flatMap((s) => s.rows));
	const lateFound = $derived(scope === 'find' ? [] : fromProviders.flatMap((s) => s.rows));
	const none = $derived(
		!!q &&
			!asking &&
			!search.failed &&
			!search.searching &&
			!search.loadingMore &&
			!search.finding &&
			!onThisWall.length &&
			!inLibrary.length &&
			!fromProviders.length
	);

	/** Links opened from here are remembered; a click with a modifier still opens a tab. */
	function openRow(row: Row, e?: MouseEvent) {
		if (!isLink(row)) return row.run();
		remember(user, row);
		if (e && (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0)) return;
		e?.preventDefault();
		go(row.href);
	}

	function go(href: string) {
		ui.closePalette();
		if (href === link('/notifications')) ui.togglePanel('notifications');
		else void goto(href);
	}

	function move(to: Direction) {
		const boxes = flat.map((_, i) => {
			const box = document.getElementById('pi-' + i)?.getBoundingClientRect();
			return { x: box?.left ?? 0, y: Math.round(box?.top ?? 0) };
		});
		inResults = true;
		sel = step(boxes, sel, to);
		document.getElementById('pi-' + sel)?.scrollIntoView({ block: 'nearest' });
	}

	function toLate() {
		inResults = true;
		sel = flat.indexOf(lateFound[0]);
		document.getElementById('pi-' + sel)?.scrollIntoView({ block: 'center' });
	}

	function finish(title: string) {
		ui.paletteQuery = title;
		input?.focus();
	}

	const atEnd = () => input?.selectionStart === ui.paletteQuery.length;

	function onKeydown(e: KeyboardEvent) {
		if (e.isComposing) return;
		const empty = !ui.paletteQuery;
		if (e.key === 'Tab') setScope(stepScope(scopes, scope, e.shiftKey ? -1 : 1));
		else if (empty && e.key === 'ArrowRight') setScope(stepScope(scopes, scope, 1));
		else if (empty && e.key === 'ArrowLeft') setScope(stepScope(scopes, scope, -1));
		else if (empty && e.key === 'Backspace' && scope !== 'all') setScope('all');
		else if (asking) {
			if (e.key !== 'Enter') return;
			ask();
		} else if (e.key === 'ArrowDown') move('down');
		else if (e.key === 'ArrowUp') move('up');
		else if (inResults && e.key === 'ArrowRight') move('right');
		else if (inResults && e.key === 'ArrowLeft') move('left');
		else if (e.key === 'ArrowRight' && atEnd() && search.suggestions.length)
			finish(search.suggestions[0].title);
		else if (e.key === 'Enter') {
			const row = flat[sel];
			if (!row || search.searching) return e.preventDefault();
			if (e.shiftKey && isLink(row) && row.want && auth.canManage) void search.want(row);
			else openRow(row);
		} else return;
		e.preventDefault();
	}
</script>

<dialog
	bind:this={dialog}
	aria-label="Search and ask"
	oncancel={(e) => {
		e.preventDefault();
		ui.closePalette();
	}}
	onclick={(e) => e.target === e.currentTarget && ui.closePalette()}
>
	{#if ui.paletteOpen}
		<div class="palette">
			<div class="field">
				<button class="icon-btn back" aria-label="Close search" onclick={() => ui.closePalette()}>
					<ChevronLeft size={24} />
				</button>
				<span class="glass" aria-hidden="true">
					{#if asking}<Sparkles size={20} />{:else}<SearchIcon size={20} />{/if}
				</span>
				<input
					bind:this={input}
					bind:value={() => ui.paletteQuery, type}
					onkeydown={onKeydown}
					placeholder={scopeDef(scope).placeholder}
					aria-label={scopeDef(scope).placeholder}
					role="combobox"
					aria-expanded={!asking && flat.length > 0}
					aria-controls="palette-results"
					aria-activedescendant={!asking && flat[sel] ? `pi-${sel}` : undefined}
					autocomplete="off"
					autocapitalize="off"
					enterkeyhint={asking ? 'send' : 'go'}
					spellcheck="false"
				/>
				{#if asking}
					<button
						class="icon-btn send"
						aria-label="Send"
						disabled={!q || chat.streaming}
						onclick={() => ask()}
					>
						<ArrowUp size={20} />
					</button>
				{:else if ui.paletteQuery}
					<button class="icon-btn" aria-label="Clear" onclick={() => type('')}>
						<X size={18} />
					</button>
				{/if}
				<button class="esc" onclick={() => ui.closePalette()}>Esc</button>
			</div>
			<ScopeChips {scopes} value={scope} {counts} onpick={setScope} />
			{#if scope === 'find'}
				<FindBar
					{kind}
					{provider}
					onchange={(k, p) => {
						kind = k;
						provider = p;
					}}
				/>
			{/if}

			{#if narrows && choices}
				<NarrowBar genres={choices.genres} value={narrow} onchange={(n) => (narrow = n)} />
			{/if}

			{#if q && !asking}<TitleChips
					titles={search.suggestions}
					checking={search.finding}
					found={lateFound.length}
					failed={search.late.some((l) => l.found.errors.length > 0)}
					onpick={finish}
					onjump={toLate}
				/>{/if}

			{#if asking}
				<AskPanel onask={ask} onnavigate={go} />
			{:else}
				<div
					class={['results', { stale: search.searching && !!q }]}
					id="palette-results"
					role="listbox"
					aria-label="Results"
					bind:this={list}
				>
					{#if search.failed}
						<p class="note err" role="alert">Search isn't responding. Try again in a moment.</p>
					{:else if none}
						<p class="note">
							Nothing matches "{q}".
						</p>
					{:else if !q && scope !== 'all' && !start.length}
						<p class="note">
							{scopeDef(scope).placeholder}. Results show up as you type.
						</p>
					{/if}
					{#if scope === 'find'}
						{#each search.found?.errors ?? [] as e (e.kind)}
							<p class="note err" role="alert">
								{FIND_KINDS.find((k) => k.id === e.kind)?.label}: {e.message}
							</p>
						{/each}
					{/if}
					{#if search.addError}<p class="note err" role="alert">{search.addError}</p>{/if}
					{#each view as s (s.key)}
						<div role="group" aria-label={s.label}>
							{#if s.label || s.action}
								<div class="head">
									<h2>{s.label ?? ''}</h2>
									{#if s.action}
										<button tabindex="-1" onclick={s.action.run}>{s.action.label}</button>
									{/if}
								</div>
							{/if}
							<div class={{ tiles: s.tiles, posters: s.posters }}>
								{#each s.rows as row (row.key)}
									{const i = $derived(flat.indexOf(row))}
									{#if s.posters && isLink(row)}
										<PaletteTile
											item={row}
											id="pi-{i}"
											selected={sel === i}
											onopen={(e) => openRow(row, e)}
											adding={search.adding.includes(row.key)}
											onadd={auth.canManage ? () => search.want(row) : undefined}
										/>
									{:else}<PaletteRow
											{row}
											{q}
											id="pi-{i}"
											selected={sel === i}
											showOwned={s.showOwned}
											showKind={namesKinds(s)}
											tile={s.tiles}
											onpoint={() => (sel = i)}
											onopen={(e) => openRow(row, e)}
											adding={search.adding.includes(row.key)}
											onadd={auth.canManage && isLink(row) ? () => search.want(row) : undefined}
										/>{/if}
								{/each}
							</div>
						</div>
					{/each}
					{#if q && search.finding}
						<p class="note looking" role="status">
							{scope === 'find'
								? 'Searching'
								: flat.some(isLink)
									? 'Checking for more'
									: `Nothing yet for "${q}". Still checking other sources`}
						</p>
					{/if}
				</div>
			{/if}

			<footer>
				{#if asking}
					<span><kbd>↵</kbd> ask</span>
				{:else}
					<span><kbd>↑</kbd><kbd>↓</kbd> move</span>
					<span><kbd>↵</kbd> open</span>
					{#if search.suggestions.length && !inResults}<span>
							<kbd>→</kbd> finish the title
						</span>{/if}
					{#if q && auth.canManage && scope !== 'settings' && scope !== 'live'}<span>
							<kbd>Shift ↵</kbd> add as wanted
						</span>{/if}
				{/if}
				<span><kbd>Tab</kbd> next section</span>
			</footer>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(1040px, calc(100vw - 32px));
		max-width: none;
		max-height: none;
		margin: 7vh auto 0;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
	}
	dialog::backdrop {
		background: rgba(10, 8, 6, 0.6);
	}
	.palette {
		display: flex;
		flex-direction: column;
		height: 86vh;
		border-radius: var(--r4);
		background: var(--elev1);
		border: 1px solid var(--line);
		box-shadow: var(--shadow-lift);
		overflow: hidden;
		animation: pop 0.14s var(--ease);
	}
	@keyframes pop {
		from {
			opacity: 0;
			transform: scale(0.98);
		}
	}
	.field {
		display: flex;
		align-items: center;
		gap: 10px;
		flex: none;
		height: 60px;
		padding: 0 14px 0 20px;
		color: var(--text-lo);
	}
	.glass {
		display: grid;
	}
	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		border: 0;
		outline: none;
		background: none;
		color: var(--text-hi);
		font-size: var(--fs-lg);
		text-overflow: ellipsis;
	}
	.back {
		display: none;
	}
	.send {
		width: 36px;
		height: 36px;
		background: var(--action);
		color: var(--on-action);
	}
	.esc,
	kbd {
		padding: 2px 7px;
		border: 1px solid var(--line);
		border-radius: var(--r1);
		color: var(--text-md);
		font-family: inherit;
		font-size: var(--fs-xs);
	}
	.results {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 6px 8px 12px;
		transition: opacity 0.15s 0.25s;
	}
	.results.stale {
		opacity: 0.6;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 36px;
		padding: 6px 12px 2px 8px;
	}
	h2 {
		font-family: var(--font);
		font-size: var(--fs-sm);
		font-weight: 650;
		color: var(--text-lo);
	}
	.head button {
		position: relative;
		color: var(--action);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.head button::after {
		content: '';
		position: absolute;
		inset: -12px;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(156px, 1fr));
		gap: 6px;
		padding: 2px 4px 6px;
	}
	.posters {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
		gap: 12px;
		padding: 6px 8px 10px;
	}
	.note {
		padding: 16px 12px;
		color: var(--text-lo);
	}
	.looking {
		animation: breathe 1.4s ease-in-out infinite;
	}
	@keyframes breathe {
		50% {
			opacity: 0.45;
		}
	}
	.err {
		color: var(--err);
	}
	footer {
		display: flex;
		flex: none;
		gap: 18px;
		padding: 9px 18px;
		border-top: 1px solid var(--line-soft);
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	footer kbd {
		margin-right: 4px;
	}
	@media (max-width: 699px) {
		dialog {
			width: 100%;
			height: 100dvh;
			margin: 0;
		}
		.palette {
			height: 100%;
			border: 0;
			border-radius: 0;
			background: var(--bg);
			padding-top: env(safe-area-inset-top, 0px);
		}
		.field {
			height: 54px;
			padding: 0 8px 0 4px;
			gap: 4px;
		}
		.back {
			display: inline-grid;
		}
		.glass,
		.esc,
		footer {
			display: none;
		}
		.posters {
			grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
			gap: 10px;
		}
		.results {
			padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
