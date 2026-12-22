<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import { untrack, type Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import Search from '@lucide/svelte/icons/search';
	import {
		identifySearch,
		type IdentifyDomain,
		type IdentifyKind,
		type IdentifyProvider,
		type IdentifyResult
	} from '#lib/api/identify.js';
	import { formatRuntime, joinMeta } from '#lib/media/format.js';
	import Art from '#lib/ui/Art.svelte';
	import {
		KIND_LABEL,
		flipSource,
		keptSources,
		resultKey,
		selection,
		toggle,
		type PickState,
		type Selection
	} from './pick.js';

	let {
		domain,
		initialQuery = '',
		kinds,
		forLine = '',
		detailsChoice = true,
		useLabel = 'Use these',
		outcome,
		onuse,
		onmanual,
		children
	}: {
		domain: IdentifyDomain;
		initialQuery?: string;
		/** The kinds this flow can take; more than one shows a type filter. */
		kinds: IdentifyKind[];
		forLine?: string;
		/** Offer "Title, summary and art from" when the picks span several sources. */
		detailsChoice?: boolean;
		useLabel?: string | ((s: Selection) => string);
		outcome?: (s: Selection) => string;
		onuse: (s: Selection) => Promise<void>;
		onmanual?: () => void;
		/** A closing line under the results, such as another way to fix the title. */
		children?: Snippet;
	} = $props();

	const PLACEHOLDER: Record<IdentifyDomain, string> = {
		video: 'Title',
		books: 'Title, author, ISBN or ASIN',
		sports: 'League or championship'
	};

	let query = $state(untrack(() => initialQuery));
	let year = $state('');
	let type = $state<IdentifyKind | null>(untrack(() => (kinds.length === 1 ? kinds[0] : null)));
	let off = $state<string[]>([]);
	let providers = $state<IdentifyProvider[]>([]);
	let results = $state<IdentifyResult[]>([]);
	let searched = $state(false);
	let searching = $state(false);
	let error = $state('');
	let pick = $state<PickState>({ picks: [], dropped: {}, detailsFrom: null });
	let using = $state(false);
	let sheet = $state(false);

	const sel = $derived(selection(results, pick));
	const label = (id: string) => providers.find((p) => p.id === id)?.label ?? id;
	const shown = $derived(results.filter((r) => !type || r.kind === type));

	let gen = 0;
	async function search() {
		const q = query.trim();
		if (!q) return;
		const mine = ++gen;
		searching = true;
		error = '';
		try {
			const y = /^\d{4}$/.test(year.trim()) ? Number(year.trim()) : undefined;
			const only = off.length
				? providers.filter((p) => !off.includes(p.id)).map((p) => p.id)
				: undefined;
			const r = await identifySearch({
				q,
				domain,
				type: type ?? undefined,
				year: y,
				sources: only
			});
			if (mine !== gen) return;
			if (!providers.length || !off.length) providers = r.providers;
			const keep = new Set(pick.picks);
			results = [
				...r.results.filter((x) => !keep.has(resultKey(x))),
				...results.filter((x) => keep.has(resultKey(x)))
			].sort((a, b) => Number(keep.has(resultKey(b))) - Number(keep.has(resultKey(a))));
			searched = true;
		} catch (e) {
			if (mine === gen) error = errorText(e, 'Search failed');
		} finally {
			if (mine === gen) searching = false;
		}
	}

	$effect(() => {
		if (untrack(() => query.trim())) void untrack(search);
	});

	function refilter(fn: () => void) {
		fn();
		void search();
	}

	async function use() {
		if (!sel || using) return;
		using = true;
		try {
			await onuse(sel);
		} finally {
			using = false;
		}
	}

	const kindLine = (r: IdentifyResult) =>
		joinMeta(
			r.year,
			KIND_LABEL[r.kind],
			r.page_count ? `${r.page_count} pages` : null,
			r.duration_seconds ? formatRuntime(Math.round(r.duration_seconds / 60)) : null
		);
	const byLine = (r: IdentifyResult) =>
		joinMeta(r.byline, r.narrator ? `Read by ${r.narrator}` : null);
</script>

{#snippet pickPanel(s: Selection)}
	<div class="who">
		<span class="thumb"><Art src={s.primary.art} alt="" seed={s.primary.title} ratio="2/3" /></span>
		<div class="t">
			<strong>{s.primary.title}</strong>
			<span class="muted">{joinMeta(s.primary.year, KIND_LABEL[s.kind])}</span>
			{#if s.primary.byline}<span class="muted">{s.primary.byline}</span>{/if}
		</div>
	</div>
	<div class="block">
		<span class="cap">
			Linked on {s.sources.length}
			{s.sources.length === 1 ? 'source' : 'sources'}
		</span>
		<div class="chips">
			{#each s.sources as src (src.provider + src.provider_id)}<span class="chip on">
					<Check size={14} aria-hidden="true" />{label(src.provider)}
				</span>{/each}
		</div>
		{#if s.clash}
			<p class="warn">
				{domain === 'books'
					? 'These look like different books. Pick only results for the same book.'
					: 'These look like different titles: check the year and type before you link them.'}
			</p>
		{:else if pick.picks.length > 1}
			<p class="muted small">
				{s.bookAndRecording
					? 'The book and its recording become one title, so you can read or listen.'
					: `${pick.picks.length} results become one title.`} Updates and art can come from any of them.
			</p>
		{/if}
	</div>
	{#if detailsChoice && s.sources.length > 1}
		<div class="block">
			<span class="cap" id="details-from">Title, summary and art from</span>
			<div class="seg" role="radiogroup" aria-labelledby="details-from">
				{#each s.sources as src (src.provider + src.provider_id)}
					<button
						type="button"
						role="radio"
						aria-checked={src === s.primary}
						class={{ on: src === s.primary }}
						onclick={() => (pick = { ...pick, detailsFrom: src.provider })}
					>
						{label(src.provider)}
					</button>
				{/each}
			</div>
		</div>
	{/if}
	<div class="use">
		{#if outcome}<span class="muted small">{outcome(s)}</span>{/if}
		<button type="button" class="btn btn-primary" disabled={using || s.clash} onclick={use}>
			{using ? 'Working…' : typeof useLabel === 'string' ? useLabel : useLabel(s)}
		</button>
	</div>
{/snippet}

<div class="identify">
	<header>
		{#if forLine}<p class="for muted">{forLine}</p>{/if}
		<form
			class="q"
			role="search"
			onsubmit={(e) => {
				e.preventDefault();
				void search();
			}}
		>
			<label class="box">
				<Search size={18} aria-hidden="true" />
				<span class="sr-only">Search</span>
				<input type="search" bind:value={query} placeholder={PLACEHOLDER[domain]} />
			</label>
			<button class="btn btn-quiet" disabled={searching || !query.trim()}>
				{searching ? 'Searching…' : 'Search'}
			</button>
		</form>
		<div class="filters">
			{#if providers.length > 1}
				<div class="chips" role="group" aria-label="Sources">
					{#each providers as p (p.id)}
						{const on = $derived(!off.includes(p.id))}
						<button
							type="button"
							class={['chip', { on }]}
							aria-pressed={on}
							onclick={() =>
								refilter(
									() =>
										(off = on
											? off.length + 1 >= providers.length
												? off
												: [...off, p.id]
											: off.filter((x) => x !== p.id))
								)}
						>
							{#if on}<Check size={14} aria-hidden="true" />{/if}{p.label}
						</button>
					{/each}
				</div>
			{/if}
			{#if kinds.length > 1}
				<div class="seg" role="radiogroup" aria-label="Type">
					<button
						type="button"
						role="radio"
						aria-checked={type === null}
						class={{ on: type === null }}
						onclick={() => refilter(() => (type = null))}
					>
						Any
					</button>
					{#each kinds as k (k)}
						<button
							type="button"
							role="radio"
							aria-checked={type === k}
							class={{ on: type === k }}
							onclick={() => refilter(() => (type = k))}
						>
							{KIND_LABEL[k]}s
						</button>
					{/each}
				</div>
			{/if}
			{#if domain !== 'sports'}
				<label class="year">
					<span>Year</span>
					<input
						class="input"
						inputmode="numeric"
						maxlength="4"
						placeholder="Any"
						bind:value={year}
						onchange={() => void search()}
					/>
				</label>
			{/if}
		</div>
	</header>

	<div class="body">
		<section class="results" aria-label="Results">
			{#if error}
				<p class="err" role="alert">Search failed: {error}</p>
			{:else if searched}
				<p class="muted small">
					{shown.length}
					{shown.length === 1 ? 'title' : 'titles'}. The same title from several sources is shown
					once. Pick more than one to link them.
				</p>
			{/if}
			{#each shown as r (resultKey(r))}
				{const key = $derived(resultKey(r))}
				{const on = $derived(pick.picks.includes(key))}
				{const kept = $derived(keptSources(r, pick).map((s) => s.provider))}
				<article class={['card', { on }]}>
					<button
						type="button"
						class="check-hit"
						aria-pressed={on}
						aria-label="Pick {r.title}, {r.year ?? 'no year'}"
						onclick={() => (pick = toggle(pick, key))}
					>
						<span class={['box-mark', { on }]}>
							{#if on}<Check size={14} strokeWidth={3.2} aria-hidden="true" />{/if}
						</span>
					</button>
					<button
						type="button"
						class="poster"
						tabindex="-1"
						aria-hidden="true"
						onclick={() => (pick = toggle(pick, key))}
					>
						<Art src={r.art} alt="" seed={r.title} ratio="2/3" />
					</button>
					<div class="text">
						<div class="line">
							<strong>{r.title}</strong><span class="muted small">{kindLine(r)}</span>
						</div>
						{#if byLine(r)}<span class="by">{byLine(r)}</span>{/if}
						{#if r.description}<p class="blurb muted">{r.description}</p>{/if}
						{#if r.library_id}<span class="note ok">Already in your library</span>{/if}
						{#if r.related && !on}<span class="note">
								Same title? Pick it too to link both.
							</span>{/if}
						<div class="chips on-line">
							<span class="muted small">On</span>
							{#each r.sources as s (s.provider + s.provider_id)}
								{const k = $derived(on && kept.includes(s.provider))}
								<button
									type="button"
									class={['chip', { on: k }]}
									aria-pressed={k}
									disabled={!on}
									title={on
										? k
											? `Don't link ${label(s.provider)}`
											: `Link ${label(s.provider)}`
										: undefined}
									onclick={() => (pick = flipSource(pick, r, s.provider))}
								>
									{#if k}<Check size={14} aria-hidden="true" />{/if}{label(s.provider)}
								</button>
							{/each}
						</div>
					</div>
				</article>
			{/each}
			{#if searched && !shown.length && !error}<p class="empty muted">
					Nothing found with these filters.
				</p>{/if}
			{#if onmanual}
				<p class="manual">
					<span class="muted">Not listed anywhere?</span>
					<button type="button" class="link" onclick={onmanual}>Add it by hand</button>
				</p>
			{/if}
			{@render children?.()}
		</section>

		<aside class="pick" aria-label="Your pick">
			<span class="cap">Your pick</span>
			{#if sel}
				{@render pickPanel(sel)}
			{:else}
				<p class="muted small">
					Pick a result on the left. Pick a second one from another source to link them as the same
					title.
				</p>
			{/if}
		</aside>
	</div>

	{#if sel}
		<div class="bar">
			<button type="button" class="review" aria-haspopup="dialog" onclick={() => (sheet = true)}>
				<span class="mini">
					<Art src={sel.primary.art} alt="" seed={sel.primary.title} ratio="2/3" />
				</span>
				<span class="t">
					<strong>{sel.primary.title}</strong><span class="muted small">
						{sel.sources.length}
						{sel.sources.length === 1 ? 'source' : 'sources'} · Review
					</span>
				</span>
			</button>
			<button type="button" class="btn btn-primary" disabled={using || sel.clash} onclick={use}>
				{typeof useLabel === 'string' ? useLabel : useLabel(sel)}
			</button>
		</div>
	{/if}
	{#if sheet && sel}
		<button type="button" class="backdrop" aria-label="Close" onclick={() => (sheet = false)}
		></button>
		<div class="sheet" role="dialog" aria-label="Your pick">
			<span class="grip" aria-hidden="true"></span>
			<span class="cap">Your pick</span>
			{@render pickPanel(sel)}
		</div>
	{/if}
</div>

<style>
	.identify {
		display: flex;
		flex-direction: column;
		gap: 16px;
		min-width: 0;
	}
	header {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.for {
		font-size: var(--fs-sm);
	}
	.q {
		display: flex;
		gap: 8px;
	}
	.box {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 48px;
		padding: 0 16px;
		border-radius: var(--pill);
		background: var(--elev1);
		border: 1px solid var(--line);
		color: var(--text-lo);
	}
	.box:focus-within {
		border-color: var(--action);
	}
	.box input {
		flex: 1;
		min-width: 0;
		border: 0;
		background: transparent;
		color: var(--text-hi);
		font: inherit;
		font-size: var(--fs-lg);
		outline: none;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px 16px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
		padding: 0 12px;
		border-radius: var(--pill);
		border: 1px solid var(--line-soft);
		color: var(--text-lo);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.chip.on {
		background: var(--elev2);
		border-color: var(--line);
		color: var(--text-hi);
	}
	.chip:disabled {
		cursor: default;
	}
	.seg {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		padding: 3px;
		border-radius: var(--pill);
		background: var(--elev1);
	}
	.seg button {
		min-height: 38px;
		padding: 0 14px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--text-md);
	}
	.seg button.on {
		background: var(--action);
		color: var(--on-action);
	}
	.year {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--text-lo);
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.year .input {
		width: 80px;
	}
	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 340px;
		gap: 24px;
		align-items: start;
	}
	.results {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}
	.card {
		display: flex;
		gap: 12px;
		padding: 12px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.card.on {
		border-color: var(--action);
	}
	.check-hit {
		flex: none;
		width: var(--hit);
		height: var(--hit);
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.box-mark {
		width: 22px;
		height: 22px;
		border-radius: 7px;
		border: 2px solid var(--text-xlo);
		display: flex;
		align-items: center;
		justify-content: center;
		color: var(--on-action);
	}
	.box-mark.on {
		background: var(--action);
		border-color: var(--action);
	}
	.poster {
		flex: none;
		width: 72px;
		align-self: flex-start;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 4px 10px;
	}
	.line strong {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
	}
	.by {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.blurb {
		margin: 0;
		font-size: var(--fs-sm);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.note {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--warn);
	}
	.note.ok {
		color: var(--ok);
	}
	.on-line {
		margin-top: 4px;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
	}
	.empty {
		padding: 24px 0;
	}
	.manual {
		padding: 12px 0;
	}
	.link {
		color: var(--action);
		font-weight: 600;
		min-height: var(--hit);
	}
	.pick {
		position: sticky;
		top: 0;
		display: flex;
		flex-direction: column;
		gap: 14px;
		padding: 16px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.cap {
		font-size: var(--fs-sm);
		font-weight: 650;
		color: var(--text-lo);
	}
	.who {
		display: flex;
		gap: 12px;
	}
	.thumb {
		width: 64px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.t {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.block {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.warn {
		color: var(--warn);
		font-size: var(--fs-sm);
		font-weight: 600;
		margin: 0;
	}
	.use {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding-top: 12px;
		border-top: 1px solid var(--line-soft);
	}
	.bar,
	.sheet,
	.backdrop {
		display: none;
	}
	@media (max-width: 899px) {
		.body {
			grid-template-columns: 1fr;
		}
		.pick {
			display: none;
		}
		.bar {
			position: sticky;
			bottom: 0;
			display: flex;
			align-items: center;
			gap: 10px;
			padding: 10px;
			border-radius: var(--r3);
			background: var(--elev2);
			border: 1px solid var(--line);
			box-shadow: var(--shadow-lift);
		}
		.review {
			flex: 1;
			min-width: 0;
			display: flex;
			align-items: center;
			gap: 10px;
			text-align: left;
			min-height: var(--hit);
		}
		.mini {
			width: 32px;
			flex: none;
			border-radius: 4px;
			overflow: hidden;
		}
		.review strong {
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
		}
		.backdrop {
			display: block;
			position: fixed;
			inset: 0;
			z-index: var(--z-menu);
			background: var(--scrim);
		}
		.sheet {
			display: flex;
			flex-direction: column;
			gap: 14px;
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: var(--z-menu);
			max-height: 85vh;
			overflow: auto;
			padding: 12px 20px calc(20px + env(safe-area-inset-bottom, 0px));
			border-radius: var(--r4) var(--r4) 0 0;
			background: var(--elev1);
		}
		.grip {
			align-self: center;
			width: 40px;
			height: 4px;
			border-radius: 2px;
			background: var(--line);
		}
		.poster {
			width: 56px;
		}
		.blurb {
			display: none;
		}
	}
</style>
