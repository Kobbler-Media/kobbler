<script lang="ts">
	import { untrack } from 'svelte';
	import SearchIcon from '@lucide/svelte/icons/search';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import Compass from '@lucide/svelte/icons/compass';
	import Telescope from '@lucide/svelte/icons/telescope';
	import X from '@lucide/svelte/icons/x';
	import { goto } from '$app/navigation';
	import { registerOverlay, unregisterOverlay } from '@koblibs/ui';
	import { ui } from '#lib/state/ui.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { getDiscoverListFilters, type DiscoverListFilters } from '#lib/api/discover.js';
	import { chat } from '#lib/state/chat.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { FIND_KINDS, findKinds, notInLibrary, type FindKind } from './find.js';
	import { forgetRecents, loadRecents, remember } from './recents.js';
	import { browseMatches } from './browse.js';
	import { canNarrow, discoverNarrowed, isNarrowed, narrowParams, NO_NARROW } from './narrow.js';
	import NarrowBar from './NarrowBar.svelte';
	import { hasMore, scoped, sections, topOfEach, type ResultItem } from './results.js';
	import { isLink, namesKinds, type Row, type RowSection } from './rows.js';
	import { scopeDef, scopesFor, stepScope, takePrefix, type Scope } from './scopes.js';
	import { PaletteSearch } from './search.svelte.js';
	import { QUESTIONS, quickJumps, recentsIn } from './start.js';
	import AskPanel from './AskPanel.svelte';
	import FindBar from './FindBar.svelte';
	import PaletteRow from './PaletteRow.svelte';
	import ScopeChips from './ScopeChips.svelte';

	let dialog = $state<HTMLDialogElement>();
	let input = $state<HTMLInputElement>();
	let list = $state<HTMLDivElement>();
	let sel = $state(0);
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

	const inLibrary = $derived.by<RowSection[]>(() => {
		if (scope === 'find' || scope === 'ask') return [];
		const opts = { access, settings: search.settings };
		if (scope === 'all') {
			const { top, rest } = topOfEach(sections(search.library, { ...opts, q }), q);
			const best = top.length ? [{ key: 'top', label: 'Top results', mixed: true, rows: top }] : [];
			return [
				...best,
				...rest.map((s) => ({
					key: s.scope,
					label: s.label,
					rows: s.items,
					action: s.more
						? {
								label: s.total ? `See all ${s.total.toLocaleString('en-GB')}` : 'See all',
								run: () => setScope(s.scope)
							}
						: undefined
				}))
			];
		}
		const within = scope;
		const rows: Row[] = scoped(search.library, within, opts);
		if (rows.length && !search.searching && hasMore(search.library, within))
			rows.push({
				key: 'more',
				title: search.loadingMore ? 'Loading' : 'Show more',
				run: () => search.loadingMore || void search.more(q, within)
			});
		return [
			...(rows.length ? [{ key: scope, rows }] : []),
			...(search.passages.length
				? [{ key: 'passages', label: 'Lines in your books', rows: search.passages }]
				: [])
		];
	});

	const fromProviders = $derived.by<RowSection[]>(() => {
		const f = search.found;
		if (!f) return [];
		if (scope !== 'find') {
			const shown = inLibrary.flatMap((s) => s.rows).flatMap((r) => (isLink(r) ? [r.href] : []));
			const rows = notInLibrary(f, shown);
			if (!rows.length) return [];
			return [
				{
					key: 'new',
					label: 'Not in your library',
					mixed: true,
					rows,
					action: { label: 'Find more', run: () => setScope('find') }
				}
			];
		}
		return f.groups.map((g) => ({
			key: 'find-' + g.kind,
			label: f.groups.length > 1 ? FIND_KINDS.find((k) => k.id === g.kind)?.label : undefined,
			rows: kind ? g.items : g.items.slice(0, 6),
			showOwned: true,
			action:
				!kind && g.items.length > 6
					? { label: `See all ${g.items.length}`, run: () => void (kind = g.kind) }
					: undefined
		}));
	});

	const completions = $derived<RowSection[]>(
		search.suggestions.length
			? [
					{
						key: 'titles',
						label: 'Finish the title',
						rows: search.suggestions.map((s) => ({
							key: 'title:' + s.title,
							title: s.title,
							hint: s.kind,
							icon: SearchIcon,
							run: () => {
								ui.paletteQuery = s.title;
								input?.focus();
							}
						}))
					}
				]
			: []
	);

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
		if (canFind && !search.finding && !fromProviders.length)
			rows.push({
				key: 'find',
				title: `Find "${q}" outside your library`,
				icon: Telescope,
				run: () => setScope('find')
			});
		if (chat.available && !auth.isKids)
			rows.push({
				key: 'ask',
				title: `Ask kobbler "${q}"`,
				icon: Sparkles,
				run: () => ask()
			});
		return rows.length ? [{ key: 'elsewhere', rows }] : [];
	});

	const view = $derived(
		q ? [...inLibrary, ...browse, ...completions, ...fromProviders, ...elsewhere] : start
	);
	const flat = $derived(view.flatMap((s) => s.rows));
	const none = $derived(
		!!q &&
			!asking &&
			!search.failed &&
			!search.searching &&
			!search.loadingMore &&
			!(scope === 'find' ? search.finding || fromProviders.length : inLibrary.length)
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

	function move(by: 1 | -1) {
		sel = Math.max(0, Math.min(flat.length - 1, sel + by));
		document.getElementById('pi-' + sel)?.scrollIntoView({ block: 'nearest' });
	}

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
		} else if (e.key === 'ArrowDown') move(1);
		else if (e.key === 'ArrowUp') move(-1);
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
			<ScopeChips {scopes} value={scope} onpick={setScope} />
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
							{scope === 'find' ? 'No matches' : 'Nothing in your library matches'} "{q}"{scope ===
							'find'
								? ' from your metadata sources.'
								: '.'}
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
							<div class={{ tiles: s.tiles }}>
								{#each s.rows as row (row.key)}
									{const i = $derived(flat.indexOf(row))}
									<PaletteRow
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
									/>
								{/each}
							</div>
						</div>
					{/each}
					{#if q && search.finding}
						<p class="note looking" role="status">
							{scope === 'find' ? 'Searching' : 'Looking outside your library'}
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
					{#if scope === 'find' && auth.canManage}<span><kbd>Shift ↵</kbd> add as wanted</span>{/if}
				{/if}
				<span><kbd>Tab</kbd> next section</span>
			</footer>
		</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(800px, calc(100vw - 32px));
		max-width: none;
		max-height: none;
		margin: 9vh auto 0;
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
		max-height: 80vh;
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
			max-height: none;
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
		.results {
			padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
