<script lang="ts">
	import SearchIcon from '@lucide/svelte/icons/search';
	import Sparkles from '@lucide/svelte/icons/sparkles';
	import Plus from '@lucide/svelte/icons/plus';
	import Check from '@lucide/svelte/icons/check';
	import BookmarkIcon from '@lucide/svelte/icons/bookmark';
	import { goto } from '$app/navigation';
	import { registerOverlay, unregisterOverlay } from '@koblibs/ui';
	import {
		getSearchSuggestions,
		searchSettings,
		unifiedSearch,
		type SearchSuggestion,
		type SettingHit,
		type UnifiedSearchResponse
	} from '#lib/api/search.js';
	import { ui } from '#lib/state/ui.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { chat } from '#lib/state/chat.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { askFrom, parseQuery, shape, type ResultItem } from './results.js';
	import { addSuggestions } from './addSuggestions.js';

	let input = $state<HTMLInputElement>();
	let res = $state<UnifiedSearchResponse | null>(null);
	let settingHits = $state<SettingHit[]>([]);
	let suggestions = $state<SearchSuggestion[]>([]);
	let searching = $state(false);
	let failed = $state(false);
	let sel = $state(0);
	let seq = 0;

	const parsed = $derived(parseQuery(ui.paletteQuery));
	const mode = $derived(parsed.scope === 'ask' ? 'ask' : ui.paletteMode);
	const shaped = $derived(
		res
			? shape(
					res,
					parsed.scope,
					{ canManage: auth.canManage, isAdmin: auth.isAdmin },
					3,
					settingHits
				)
			: { top: [], sections: [] }
	);

	interface Action {
		key: string;
		title: string;
		hint: string;
		run: () => void;
	}
	const actions = $derived<Action[]>(
		parsed.q
			? [{ key: 'ask', title: `Ask kobbler about "${parsed.q}"`, hint: 'Tab', run: () => ask() }]
			: []
	);
	const shownTitles = $derived(
		[...shaped.top, ...shaped.sections.flatMap((s) => s.items)].map((i) => i.title)
	);
	// Adding is managers' work; titles come from the suggestions endpoint, which knows TMDB and Hardcover beyond the library.
	const adds = $derived<Action[]>(
		parsed.q && auth.canManage
			? [
					{
						key: 'add',
						title: `Find "${parsed.q}" to add`,
						hint: 'TMDB, Hardcover, indexers',
						run: () => open(link('/search', { q: parsed.q, add: 1 }))
					},
					...addSuggestions(suggestions, shownTitles).map((s) => ({
						key: s.key,
						title: s.title,
						hint: s.kind,
						run: () => open(s.href)
					}))
				]
			: []
	);
	const flat = $derived<(ResultItem | Action)[]>([
		...shaped.top,
		...shaped.sections.flatMap((s) => s.items),
		...actions,
		...adds
	]);

	$effect(() => {
		if (!ui.paletteOpen) return;
		registerOverlay('palette', close);
		queueMicrotask(() => input?.focus());
		return () => unregisterOverlay('palette');
	});

	$effect(() => {
		const { q, scope } = parsed;
		if (!ui.paletteOpen || mode === 'ask' || scope === 'ask') return;
		sel = 0;
		if (!q) {
			res = null;
			suggestions = [];
			return;
		}
		const my = ++seq;
		const wantAdds = auth.canManage && scope === 'all';
		const t = setTimeout(async () => {
			searching = true;
			failed = false;
			if (wantAdds)
				void getSearchSuggestions(q, 'movie,tv,book').then(
					(s) => my === seq && (suggestions = s),
					() => my === seq && (suggestions = [])
				);
			else suggestions = [];
			try {
				// Settings search is its own typo-tolerant, role-filtered index; a failure there leaves the rest.
				const settings =
					scope === 'all' || scope === 'settings'
						? searchSettings(q, 8).catch((): SettingHit[] => [])
						: Promise.resolve([]);
				const [r, s] = await Promise.all([unifiedSearch(q, 8), settings]);
				if (my === seq) {
					settingHits = s;
					res = r;
				}
			} catch {
				if (my === seq) failed = true;
			} finally {
				if (my === seq) searching = false;
			}
		}, 120);
		return () => clearTimeout(t);
	});

	function close() {
		ui.paletteOpen = false;
	}

	function open(href: string) {
		close();
		void goto(href);
	}

	function ask() {
		const { q, mode, query } = askFrom(ui.paletteQuery);
		ui.paletteMode = mode;
		ui.paletteQuery = query;
		if (q) void chat.send(q);
	}

	function activate(i: number) {
		const it = flat[i];
		if (!it) return;
		if ('href' in it) open(it.href);
		else it.run();
	}

	function onKeydown(e: KeyboardEvent) {
		const topN = shaped.top.length;
		if (e.key === 'Tab') {
			e.preventDefault();
			ui.paletteMode = mode === 'ask' ? 'search' : 'ask';
			return;
		}
		if (mode === 'ask') {
			if (e.key === 'Enter' && !e.shiftKey) {
				e.preventDefault();
				ask();
			}
			return;
		}
		if (e.key === 'ArrowDown') sel = sel < topN ? topN : Math.min(flat.length - 1, sel + 1);
		else if (e.key === 'ArrowUp') sel = sel <= topN ? 0 : sel - 1;
		else if (e.key === 'ArrowRight' && sel < topN && input?.selectionStart === input?.value.length)
			sel = Math.min(topN - 1, sel + 1);
		else if (
			e.key === 'ArrowLeft' &&
			sel < topN &&
			sel > 0 &&
			input?.selectionStart === input?.value.length
		)
			sel -= 1;
		else if (e.key === 'Enter') activate(sel);
		else return;
		e.preventDefault();
	}

	function highlight(text: string, q: string): { t: string; hit: boolean }[] {
		if (!q) return [{ t: text, hit: false }];
		const i = text.toLowerCase().indexOf(q.toLowerCase());
		if (i < 0) return [{ t: text, hit: false }];
		return [
			{ t: text.slice(0, i), hit: false },
			{ t: text.slice(i, i + q.length), hit: true },
			{ t: text.slice(i + q.length), hit: false }
		];
	}
	const idx = (item: ResultItem | Action) => flat.indexOf(item);
</script>

{#snippet title(text: string)}
	{#each highlight(text, parsed.q) as part, i (i)}{#if part.hit}<mark>
				{part.t}
			</mark>{:else}{part.t}{/if}{/each}
{/snippet}

{#snippet statusIcon(s: ResultItem['status'])}
	{#if s === 'library'}<span class="st" title="In your library">
			<Check size={13} strokeWidth={2.6} />
		</span>
	{:else if s === 'wanted'}<span class="st" title="Wanted">
			<BookmarkIcon size={12} strokeWidth={2.4} />
		</span>{/if}
{/snippet}

{#if ui.paletteOpen}
	<div
		class="backdrop"
		role="presentation"
		onpointerdown={(e) => e.target === e.currentTarget && close()}
	>
		<div class="palette" role="dialog" aria-modal="true" aria-label="Search and ask">
			<div class="field">
				{#if mode === 'ask'}<Sparkles size={20} />{:else}<SearchIcon size={20} />{/if}
				<input
					bind:this={input}
					bind:value={ui.paletteQuery}
					onkeydown={onKeydown}
					placeholder={mode === 'ask'
						? 'Ask about your library'
						: 'Search movies, shows, books, people, settings'}
					role="combobox"
					aria-expanded={flat.length > 0}
					aria-controls="palette-results"
					aria-activedescendant={mode === 'search' && flat[sel] ? `pi-${sel}` : undefined}
					autocomplete="off"
					spellcheck="false"
				/>
				<button class="esc" onclick={close}>Esc</button>
			</div>
			<div class="scopes">
				<span class="muted">Narrow with</span>
				<button onclick={() => (ui.paletteQuery = '> ' + parsed.q)}><kbd>&gt;</kbd> actions</button>
				<button onclick={() => (ui.paletteQuery = '# ' + parsed.q)}><kbd>#</kbd> settings</button>
				<button onclick={() => (ui.paletteQuery = '@ ' + parsed.q)}><kbd>@</kbd> people</button>
				<span class="grow"></span>
				<button onclick={() => (ui.paletteQuery = '? ' + parsed.q)}><kbd>?</kbd> ask</button>
			</div>
			<div class="modes" role="tablist">
				<button
					role="tab"
					aria-selected={mode === 'search'}
					class:on={mode === 'search'}
					onclick={() => (ui.paletteMode = 'search')}
				>
					<SearchIcon size={16} /> Search
				</button>
				<button
					role="tab"
					aria-selected={mode === 'ask'}
					class:on={mode === 'ask'}
					onclick={() => (ui.paletteMode = 'ask')}
				>
					<Sparkles size={16} /> Ask kobbler
				</button>
			</div>

			{#if mode === 'ask'}
				{#await import('./AskPanel.svelte') then { default: AskPanel }}<AskPanel
						onnavigate={close}
					/>{/await}
			{:else}
				<div class="results" id="palette-results" role="listbox">
					{#if shaped.top.length}
						<div class="label">Top matches</div>
						<div class="tops">
							{#each shaped.top as t (t.key)}
								<a
									id="pi-{idx(t)}"
									role="option"
									aria-selected={sel === idx(t)}
									class="top"
									class:sel={sel === idx(t)}
									href={t.href}
									onclick={close}
									onpointermove={() => (sel = idx(t))}
								>
									<span class="thumb" class:round={t.round}>
										{#if t.thumb}<img src={t.thumb} alt="" />{/if}
									</span>
									<span class="tx">
										<small>{t.kind}</small>
										<strong>{@render title(t.title)}</strong>
										<span class="d">{@render statusIcon(t.status)}{t.detail ?? ''}</span>
									</span>
								</a>
							{/each}
						</div>
					{/if}
					{#each shaped.sections as s (s.key)}
						<div class="label">{s.label} <span>{s.items.length + s.more}</span></div>
						{#each s.items as it (it.key)}
							<a
								id="pi-{idx(it)}"
								role="option"
								aria-selected={sel === idx(it)}
								class="row"
								class:sel={sel === idx(it)}
								href={it.href}
								onclick={close}
								onpointermove={() => (sel = idx(it))}
							>
								<span class="thumb sm" class:round={it.round}>
									{#if it.thumb}<img src={it.thumb} alt="" />{/if}
								</span>
								<span class="rt">{@render title(it.title)}</span>
								<span class="d">{it.detail ?? ''}</span>
								{@render statusIcon(it.status)}
								<span class="kind">{it.kind}</span>
							</a>
						{/each}
						{#if s.more}
							<a class="more" href={link('/search', { q: parsed.q })} onclick={close}>
								{s.more} more {s.label.toLowerCase()}
							</a>
						{/if}
					{/each}
					{#if actions.length}
						<div class="label">Actions</div>
						{#each actions as a (a.key)}
							<button
								id="pi-{idx(a)}"
								role="option"
								aria-selected={sel === idx(a)}
								class="row"
								class:sel={sel === idx(a)}
								onclick={a.run}
								onpointermove={() => (sel = idx(a))}
							>
								<span class="thumb sm icon"><Sparkles size={16} /></span>
								<span class="rt">{a.title}</span>
								<span class="kind">{a.hint}</span>
							</button>
						{/each}
					{/if}
					{#if adds.length}
						<div class="label">Find to add</div>
						{#each adds as a (a.key)}
							<button
								id="pi-{idx(a)}"
								role="option"
								aria-selected={sel === idx(a)}
								class="row"
								class:sel={sel === idx(a)}
								onclick={a.run}
								onpointermove={() => (sel = idx(a))}
							>
								<span class="thumb sm icon"><Plus size={16} /></span>
								<span class="rt">
									{#if a.key === 'add'}{a.title}{:else}{@render title(a.title)}{/if}
								</span>
								<span class="kind">{a.hint}</span>
							</button>
						{/each}
					{/if}
					{#if !parsed.q}
						<p class="empty-hint">
							Type to search everything in kobbler. Press Tab to ask a question instead.
						</p>
					{:else if failed}
						<p class="empty-hint err">Search isn't responding. Try again in a moment.</p>
					{:else if !searching && res && !shaped.top.length && !shaped.sections.length}
						<p class="empty-hint">Nothing in your library matches "{parsed.q}".</p>
					{/if}
				</div>
			{/if}

			<footer>
				<span><kbd>↑</kbd><kbd>↓</kbd> move</span>
				<span><kbd>↵</kbd> open</span>
				<span><kbd>←</kbd><kbd>→</kbd> across top matches</span>
				<span><kbd>Tab</kbd> switch to {mode === 'ask' ? 'Search' : 'Ask'}</span>
				<a class="all" href={link('/search', { q: parsed.q })} onclick={close}>See all results</a>
			</footer>
		</div>
	</div>
{/if}

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: var(--z-palette);
		background: rgba(10, 8, 6, 0.55);
		display: flex;
		justify-content: center;
		align-items: flex-start;
		padding: 10vh 16px 16px;
	}
	.palette {
		width: min(720px, 100%);
		max-height: 84vh;
		display: flex;
		flex-direction: column;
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
		gap: 12px;
		padding: 0 16px 0 20px;
		height: 60px;
		border-bottom: 1px solid var(--line-soft);
		color: var(--text-lo);
	}
	.field input {
		flex: 1;
		height: 100%;
		background: none;
		border: 0;
		font-size: var(--fs-lg);
		color: var(--text-hi);
		outline: none;
	}
	.esc,
	kbd {
		font-family: inherit;
		font-size: var(--fs-xs);
		padding: 2px 7px;
		border-radius: 6px;
		border: 1px solid var(--line);
		color: var(--text-md);
	}
	.scopes {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 8px 20px;
		font-size: var(--fs-sm);
		border-bottom: 1px solid var(--line-soft);
		color: var(--text-md);
	}
	.scopes button {
		display: inline-flex;
		gap: 6px;
		align-items: center;
		color: var(--text-md);
	}
	.grow {
		flex: 1;
	}
	.modes {
		display: flex;
		gap: 6px;
		padding: 10px 14px 4px;
	}
	.modes button {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		height: 34px;
		padding: 0 14px;
		border-radius: var(--pill);
		color: var(--text-md);
		font-weight: 600;
	}
	.modes button::after {
		content: '';
		position: absolute;
		inset: -5px 0;
	}
	.modes button.on {
		background: var(--action);
		color: var(--on-action);
	}
	.results {
		overflow-y: auto;
		padding: 4px 8px 8px;
	}
	.label {
		padding: 12px 12px 6px;
		font-size: var(--fs-xs);
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-lo);
	}
	.label span {
		margin-left: 6px;
		font-weight: 500;
	}
	.tops {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		padding: 0 4px;
	}
	.top {
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 10px;
		border-radius: var(--r3);
		background: var(--elev2);
		border: 1px solid transparent;
	}
	.top.sel {
		border-color: var(--action);
		background: color-mix(in srgb, var(--action) 12%, var(--elev2));
	}
	.top .tx {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.top small {
		font-size: var(--fs-xs);
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--text-lo);
	}
	.top strong {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.d {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.thumb {
		flex: none;
		width: 46px;
		height: 68px;
		border-radius: 6px;
		overflow: hidden;
		background: var(--elev3);
		display: grid;
		place-items: center;
	}
	.thumb.sm {
		width: 26px;
		height: 36px;
		border-radius: 4px;
	}
	.thumb.round {
		border-radius: 50%;
		width: 52px;
		height: 52px;
	}
	.thumb.sm.round {
		width: 30px;
		height: 30px;
	}
	.thumb.icon {
		background: none;
		color: var(--text-md);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		width: 100%;
		min-height: 44px;
		padding: 4px 12px;
		border-radius: var(--r2);
		text-align: left;
	}
	.row.sel {
		background: var(--elev2);
	}
	.rt {
		font-weight: 550;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		min-width: 0;
		flex: 0 1 auto;
	}
	/* Block, not flex, so a long detail ends in an ellipsis instead of being cut. */
	.row .d {
		flex: 1;
		min-width: 0;
		display: block;
	}
	.row .d :global(svg) {
		vertical-align: -3px;
		margin-right: 6px;
	}
	.kind {
		margin-left: auto;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		flex: none;
	}
	.st {
		width: 22px;
		height: 22px;
		border-radius: 50%;
		display: inline-grid;
		place-items: center;
		background: var(--elev3);
		color: var(--text-hi);
		flex: none;
	}
	mark {
		background: none;
		color: var(--action);
	}
	.more {
		display: block;
		padding: 8px 12px 8px 50px;
		color: var(--action);
		font-size: var(--fs-sm);
	}
	.empty-hint {
		padding: 20px 12px;
		color: var(--text-lo);
	}
	.err {
		color: var(--err);
	}
	footer {
		display: flex;
		align-items: center;
		gap: 18px;
		padding: 10px 16px;
		border-top: 1px solid var(--line-soft);
		font-size: var(--fs-sm);
		color: var(--text-lo);
		flex-wrap: wrap;
	}
	footer kbd + kbd {
		margin-left: 4px;
	}
	footer span kbd:last-of-type {
		margin-right: 6px;
	}
	.all {
		margin-left: auto;
		color: var(--action);
	}
	@media (max-width: 700px) {
		.backdrop {
			padding: 0;
		}
		.palette {
			max-height: 100dvh;
			height: 100dvh;
			border-radius: 0;
		}
		.tops {
			grid-template-columns: 1fr;
		}
		footer span,
		.scopes {
			display: none;
		}
	}
</style>
