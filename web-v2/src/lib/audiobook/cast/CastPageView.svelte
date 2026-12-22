<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { assignCastLines, getCastChapterText, type CastAssign } from '#lib/api/cast.js';
	import type { BookCast, BookCastText } from '#lib/api/types.js';
	import { toasts } from '@koblibs/ui';
	import CastLinePicker from './CastLinePicker.svelte';
	import CastPageText from './CastPageText.svelte';
	import {
		alternation,
		isOpen,
		labelOf,
		legend,
		pageBreaks,
		sayer,
		type TextLine
	} from './castPages.js';
	import { lineKey } from './castSuggest.js';
	import { chapterName } from './castTriage.js';

	interface Props {
		bookId: string;
		cast: BookCast;
		onChanged: () => void;
	}

	let { bookId, cast, onChanged }: Props = $props();

	let chapter = $state(0);
	let page = $state(0);
	let text = $state<BookCastText | null>(null);
	let loading = $state(false);
	let openKey = $state<string | null>(null);
	let focus = $state<string | null>(null);
	let alt = $state(true);
	let busy = $state(false);
	let changed = $state(0);
	// Where to land once a chapter has loaded: its first page, its last, or a line.
	let landing: 'first' | 'last' | string = 'first';

	const chapters = $derived(cast.chapters.total);
	const byId = $derived(new Map(cast.characters.map((c) => [c.id, c])));
	const breaks = $derived(text ? pageBreaks(text.paragraphs) : [0]);
	const pages = $derived(Math.max(breaks.length, 1));
	const paragraphs = $derived(
		text ? text.paragraphs.slice(breaks[page] ?? 0, breaks[page + 1] ?? text.paragraphs.length) : []
	);
	const segments = $derived(new Set(paragraphs.map((p) => p.segment_index)));
	const lines = $derived(text?.lines.filter((l) => segments.has(l.segment_index)) ?? []);
	const keyed = $derived(legend(lines, byId));
	const openLine = $derived(text?.lines.find((l) => lineKey(l) === openKey) ?? null);
	const altCount = $derived(openKey ? alternation(text?.lines ?? [], openKey, '\u0000').length : 0);

	async function load(n: number) {
		loading = true;
		try {
			const got = await getCastChapterText(bookId, n);
			text = got;
			const b = pageBreaks(got.paragraphs);
			if (landing === 'last') page = b.length - 1;
			else if (landing === 'first') page = 0;
			else {
				const seg = got.lines.find((l) => lineKey(l) === landing)?.segment_index ?? 0;
				const i = got.paragraphs.findIndex((p) => p.segment_index === seg);
				page = Math.max(
					0,
					b.findLastIndex((x) => x <= i)
				);
				openKey = landing;
			}
			landing = 'first';
		} catch (e) {
			toasts.error('Could not load the chapter', e);
		} finally {
			loading = false;
		}
	}

	$effect(() => {
		void load(chapter);
	});

	$effect(() => {
		void page;
		void chapter;
		changed = 0;
	});

	function turn(delta: number) {
		openKey = null;
		const next = page + delta;
		if (next >= 0 && next < pages) {
			page = next;
			scrollTo({ top: 0 });
			return;
		}
		const c = chapter + delta;
		if (c < 0 || c >= chapters) return;
		landing = delta < 0 ? 'last' : 'first';
		chapter = c;
		scrollTo({ top: 0 });
	}

	function nextUnknown() {
		const all = text?.lines ?? [];
		const after = openKey ? all.findIndex((l) => lineKey(l) === openKey) : -1;
		const next = all.slice(after + 1).find(isOpen) ?? all.find(isOpen);
		if (!next) return;
		const i = text!.paragraphs.findIndex((p) => p.segment_index === next.segment_index);
		page = Math.max(
			0,
			breaks.findLastIndex((x) => x <= i)
		);
		openKey = lineKey(next);
		queueMicrotask(() =>
			document
				.querySelector(`[data-line="${openKey}"]`)
				?.scrollIntoView({ block: innerWidth <= 700 ? 'start' : 'center', behavior: 'smooth' })
		);
	}

	async function answer(items: CastAssign[]) {
		busy = true;
		try {
			await assignCastLines(bookId, items);
			changed += items.length;
			openKey = null;
			onChanged();
			const got = await getCastChapterText(bookId, chapter);
			text = got;
		} catch (e) {
			toasts.error('Could not set who says it', e);
		} finally {
			busy = false;
		}
	}

	function pick(l: TextLine, characterId: string | null) {
		const ref = { segment_index: l.segment_index, span_start: l.span_start };
		const after =
			alt && characterId && isOpen(l)
				? alternation(text?.lines ?? [], lineKey(l), characterId)
				: [];
		void answer([{ ...ref, character_id: characterId }, ...after]);
	}

	const labelFor = (l: TextLine) => {
		const who = sayer(l, byId);
		return `${who === 'open' ? 'Unknown speaker' : labelOf(who, byId).name}: change who says this`;
	};
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && openKey) {
			openKey = null;
			e.preventDefault();
		}
	}}
/>

<section class="reading">
	<header class="head">
		<div class="where">
			<h2>{chapterName(chapter, text?.chapter?.title)}</h2>
			<span class="muted">Page {page + 1} of {pages}</span>
		</div>
		<div class="nav">
			<button
				type="button"
				class="icon-btn ringed"
				aria-label="Previous page"
				disabled={loading || (page === 0 && chapter === 0)}
				onclick={() => turn(-1)}
			>
				<ChevronLeft size={18} />
			</button>
			<button
				type="button"
				class="icon-btn ringed"
				aria-label="Next page"
				disabled={loading || (page >= pages - 1 && chapter >= chapters - 1)}
				onclick={() => turn(1)}
			>
				<ChevronRight size={18} />
			</button>
			<label class="jump">
				<span class="sr-only">Chapter</span>
				<select
					class="select"
					value={chapter}
					onchange={(e) => (chapter = Number(e.currentTarget.value))}
				>
					{#each Array.from({ length: chapters }, (_, i) => i) as n (n)}<option value={n}>
							Chapter {n + 1}
						</option>{/each}
				</select>
			</label>
		</div>
		<span class="spacer"></span>
		{#if keyed.open > 0}
			<span class="unknown">
				<span class="dash" aria-hidden="true"></span>{keyed.open === 1
					? '1 line needs a speaker'
					: `${keyed.open} lines need a speaker`}
			</span>
			<button type="button" class="btn btn-ghost outline" onclick={nextUnknown}>
				Go to the next one
			</button>
		{:else if text}
			<span class="muted">Every line on this page has a speaker</span>
		{/if}
	</header>

	<div class="body">
		<aside class="legend" aria-label="On this page">
			<span class="cap">On this page</span>
			{#each keyed.speakers as s (s.id)}
				<button
					type="button"
					class="who"
					aria-pressed={focus === s.id}
					style:--hue={s.hue}
					onclick={() => (focus = focus === s.id ? null : s.id)}
				>
					<span class="dot"></span>
					<span class="text">
						<span class="name">{s.name}</span><span class="n">
							{s.count === 1 ? '1 line' : `${s.count} lines`}
						</span>
					</span>
				</button>
			{/each}
			{#if keyed.open > 0}
				<div class="who static">
					<span class="dot open"></span>
					<span class="text">
						<span class="name">Not known yet</span><span class="n">
							{keyed.open === 1 ? '1 line' : `${keyed.open} lines`}
						</span>
					</span>
				</div>
			{/if}
			<p class="help">
				Click a name to fade everyone else. Click any line in the page to change who says it.
			</p>
		</aside>

		<div class="main">
			<article>
				{#if !text}
					<p class="muted">Loading…</p>
				{:else if paragraphs.length === 0}
					<p class="muted">This chapter has no text.</p>
				{:else}
					<CastPageText
						{paragraphs}
						{lines}
						{byId}
						current={openKey}
						{focus}
						clickable={() => true}
						label={labelFor}
						onLine={(l) => (openKey = openKey === lineKey(l) ? null : lineKey(l))}
					>
						{#snippet after(segment)}
							{#if openLine && openLine.segment_index === segment}
								{const l = $derived(openLine)}
								<div class="slot">
									<CastLinePicker
										{bookId}
										line={l}
										characters={cast.characters}
										{altCount}
										bind:alt
										{busy}
										onPick={(id) => pick(l, id)}
										onNotSpoken={() =>
											answer([
												{
													segment_index: l.segment_index,
													span_start: l.span_start,
													not_speech: true
												}
											])}
										onNew={(name) =>
											answer([
												{ segment_index: l.segment_index, span_start: l.span_start, new_name: name }
											])}
										onClose={() => (openKey = null)}
									/>
								</div>
							{/if}
						{/snippet}
					</CastPageText>
				{/if}
			</article>
			<div class="foot">
				{#if keyed.open > 0}<button
						type="button"
						class="btn btn-ghost outline phone"
						onclick={nextUnknown}
					>
						Next unknown
					</button>{/if}
				<button
					type="button"
					class="btn btn-primary"
					disabled={loading || (page >= pages - 1 && chapter >= chapters - 1)}
					onclick={() => turn(1)}
				>
					Next page
				</button>
				<span class="muted note">
					{changed === 0
						? 'No changes yet'
						: changed === 1
							? '1 change on this page'
							: `${changed} changes on this page`}. Changes save as you go.
				</span>
			</div>
		</div>
	</div>
</section>

<style>
	.reading {
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px 16px;
		flex-wrap: wrap;
	}
	.where {
		display: flex;
		align-items: baseline;
		gap: 12px;
		flex-wrap: wrap;
		min-width: 0;
	}
	h2 {
		font-family: var(--font-display);
		font-size: var(--fs-2xl);
		line-height: 1.1;
	}
	.nav {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.jump .select {
		width: auto;
		border-radius: var(--pill);
	}
	.spacer {
		flex: 1;
	}
	.unknown {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-weight: 600;
		color: var(--action);
	}
	.dash {
		width: 18px;
		border-top: 2px dashed var(--action);
	}
	.outline {
		border: 1px solid var(--line);
	}
	.body {
		display: flex;
		flex-wrap: wrap;
		gap: 40px;
		align-items: flex-start;
		justify-content: center;
	}
	.legend {
		flex: 0 1 240px;
		position: sticky;
		top: calc(var(--topbar-h) + 16px);
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.cap {
		padding: 0 10px 6px;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
	}
	.who {
		--hue: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 52px;
		padding: 8px 10px;
		border-radius: var(--r2);
		text-align: left;
	}
	button.who:hover,
	.who[aria-pressed='true'] {
		background: var(--elev1);
	}
	.dot {
		flex: none;
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: hsl(var(--hue) 70% 55%);
	}
	.dot.open {
		background: none;
		border: 1.5px dashed var(--action);
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.name {
		font-weight: 600;
	}
	.n {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.help {
		margin-top: 6px;
		padding: 10px 10px 0;
		border-top: 1px solid var(--line-soft);
		font-size: var(--fs-sm);
		line-height: 1.5;
		color: var(--text-lo);
	}
	.main {
		flex: 1 1 640px;
		max-width: 820px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	article {
		padding: 32px 36px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.slot {
		grid-column: 2;
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	.note {
		font-size: var(--fs-sm);
	}
	.phone {
		display: none;
	}
	@media (max-width: 1000px) {
		.legend {
			position: static;
			flex: 1 1 100%;
			flex-direction: row;
			flex-wrap: wrap;
			gap: 6px;
		}
		.cap,
		.help {
			display: none;
		}
		.who {
			min-height: 36px;
			padding: 0 12px;
			border-radius: var(--pill);
			border: 1px solid var(--line-soft);
		}
		.who .n {
			display: none;
		}
		.dot {
			width: 8px;
			height: 8px;
		}
		.body {
			gap: 16px;
		}
	}
	@media (max-width: 700px) {
		h2 {
			font-size: var(--fs-xl);
		}
		.head .unknown,
		.head .outline {
			display: none;
		}
		.jump {
			display: none;
		}
		article {
			padding: 0;
			background: none;
			border: 0;
		}
		.slot {
			grid-column: 1;
		}
		.foot {
			position: sticky;
			bottom: calc(60px + env(safe-area-inset-bottom, 0px));
			margin: 0 calc(-1 * clamp(16px, 3vw, 40px));
			padding: 12px 16px;
			background: var(--elev1);
			border-top: 1px solid var(--line-soft);
			flex-wrap: nowrap;
		}
		.foot .btn {
			flex: 1;
		}
		.phone {
			display: inline-flex;
			color: var(--action);
			border-color: var(--action);
		}
		.note {
			display: none;
		}
	}
</style>
