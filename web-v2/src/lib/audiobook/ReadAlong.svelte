<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import LocateFixed from '@lucide/svelte/icons/locate-fixed';
	import {
		getTranscriptSegments,
		searchTranscript,
		type ReadAlongTranscriptSegment,
		type TranscriptSearchResult
	} from '#lib/api/audiobooks.js';
	import { toasts, errorText } from '@koblibs/ui';
	import type { UnifiedChapter } from '#lib/api/types.js';
	import { activeSegment, lastReached, paragraphs, scrollsByHand } from './readAlong.js';
	import { formatClock } from './timeline.js';

	let {
		bookId,
		fileId,
		time,
		chapters,
		globalFor,
		onjump
	}: {
		bookId: string;
		/** The playing file when this book is playing, else null. */
		fileId: string | null;
		time: number;
		/** The chapters the listener has picked, which head the paragraphs. */
		chapters: UnifiedChapter[];
		globalFor: (fileId: string | null, seconds: number) => number;
		onjump: (fileId: string, seconds: number) => void;
	} = $props();

	let segs = $state<ReadAlongTranscriptSegment[]>([]);
	let loadError = $state('');
	let loaded = $state(false);
	let query = $state('');
	let results = $state<TranscriptSearchResult[] | null>(null);
	let searching = $state(false);
	let box = $state<HTMLDivElement>();
	let following = $state(true);

	async function load() {
		loadError = '';
		try {
			segs = await getTranscriptSegments(bookId);
		} catch (e) {
			loadError = errorText(e, 'Could not load the text.');
		}
		loaded = true;
	}
	$effect(() => {
		void bookId;
		void load();
	});

	const current = $derived(activeSegment(segs, fileId, time));
	const placed = $derived(
		segs.map((s) => ({
			start: globalFor(s.file_id, s.start_seconds),
			end: globalFor(s.file_id, s.end_seconds)
		}))
	);
	const marks = $derived(
		chapters
			.map((c) => ({ title: c.title, start: globalFor(c.file_id, c.start_seconds) }))
			.sort((a, b) => a.start - b.start)
	);
	const paras = $derived(paragraphs(placed, marks));
	const reached = $derived(
		fileId
			? lastReached(
					placed.map((p) => p.start),
					globalFor(fileId, time)
				)
			: -1
	);

	$effect(() => {
		if (current < 0 || !box || !following) return;
		box
			.querySelector<HTMLElement>(`[data-i="${current}"]`)
			?.scrollIntoView({ block: 'center', behavior: 'smooth' });
	});

	function byHand(e: Event) {
		if (scrollsByHand(e as KeyboardEvent)) following = false;
	}

	function jump(fileId: string, seconds: number) {
		following = true;
		onjump(fileId, seconds);
	}

	async function search(e: SubmitEvent) {
		e.preventDefault();
		const q = query.trim();
		if (!q) {
			results = null;
			return;
		}
		searching = true;
		try {
			results = (await searchTranscript(bookId, q)).filter(
				(r) => r.source_type === 'audio' && r.start_seconds != null
			);
		} catch (err) {
			toasts.error('Search did not work', err);
		} finally {
			searching = false;
		}
	}
</script>

<div class="readalong">
	<form class="search" role="search" onsubmit={search}>
		<Search size={18} />
		<input
			class="input"
			type="search"
			placeholder="Find a line in this book"
			aria-label="Find a line in this book"
			bind:value={query}
		/>
		<button class="btn btn-quiet btn-sm" disabled={searching}>
			{searching ? 'Searching' : 'Find'}
		</button>
	</form>

	{#if results}
		<div class="results">
			<div class="results-head">
				<span class="muted">{results.length ? `${results.length} matches` : 'No matches'}</span>
				<button class="btn btn-quiet btn-sm" onclick={() => (results = null)}>
					Back to the text
				</button>
			</div>
			<ul>
				{#each results as r (r.id)}
					<li>
						<button class="hit" onclick={() => jump(r.file_id, r.start_seconds ?? 0)}>
							<span class="time">{formatClock(globalFor(r.file_id, r.start_seconds ?? 0))}</span>
							<span>{r.text}</span>
						</button>
					</li>
				{/each}
			</ul>
		</div>
	{:else if loadError}
		<p class="err" role="alert">
			{loadError} <button class="link" onclick={load}>Try again</button>
		</p>
	{:else if loaded && segs.length === 0}
		<p class="muted">This book has no transcript yet.</p>
	{:else}
		<div class="wrap">
			<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
			<div
				class="text"
				role="region"
				aria-label="Transcript"
				bind:this={box}
				onwheel={byHand}
				ontouchmove={byHand}
				onkeydown={byHand}
			>
				{#each paras as p (p.from)}
					{#if p.heading}<h3 class="chapter">{p.heading}</h3>{/if}
					<p class="para">
						{#each segs.slice(p.from, p.to) as s, k (s.id)}
							{@const i = p.from + k}
							<!-- Spans, not buttons: a button never breaks across lines, so the text would not flow as prose. -->
							<span
								class="seg"
								class:now={i === current}
								class:read={i < reached && i !== current}
								role="button"
								data-i={i}
								tabindex={i === current || (current < 0 && i === 0) ? 0 : -1}
								onclick={() => jump(s.file_id, s.start_seconds)}
								onkeydown={(e) =>
									(e.key === 'Enter' || e.key === ' ') &&
									(e.preventDefault(), jump(s.file_id, s.start_seconds))}
							>
								{s.text}
								<!-- eslint-disable-next-line svelte/no-useless-mustaches -- Svelte drops literal whitespace at the end of an each block; only a mustache keeps the space between segments. -->
							</span>{' '}
						{/each}
					</p>
				{/each}
			</div>
			{#if !following && current >= 0}
				<button class="btn btn-primary btn-sm now-btn" onclick={() => (following = true)}>
					<LocateFixed size={16} /> Back to now
				</button>
			{/if}
		</div>
	{/if}
</div>

<style>
	.readalong {
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-height: 0;
	}
	.search {
		display: flex;
		align-items: center;
		gap: 10px;
		color: var(--text-lo);
	}
	.search .input {
		flex: 1;
	}
	.wrap {
		position: relative;
	}
	.now-btn {
		position: absolute;
		left: 50%;
		bottom: 12px;
		transform: translateX(-50%);
		box-shadow: var(--shadow-lift);
	}
	.text {
		max-height: min(60vh, 640px);
		overflow-y: auto;
		line-height: 1.7;
		font-size: var(--fs-lg);
		padding-right: 8px;
	}
	.chapter {
		font-size: var(--fs-xl);
		font-weight: 600;
		color: var(--text-hi);
		margin: 28px 0 10px;
	}
	.chapter:first-child {
		margin-top: 0;
	}
	.para {
		margin: 0 0 18px;
		content-visibility: auto;
		contain-intrinsic-size: auto 120px;
	}
	.seg {
		color: var(--text-hi);
		padding: 2px 0;
		border-radius: var(--r1);
		cursor: pointer;
		box-decoration-break: clone;
	}
	.seg.read {
		color: var(--text-xlo);
	}
	.seg:hover {
		color: var(--text-hi);
		background: var(--elev1);
	}
	.seg.now {
		color: var(--text-hi);
		background: color-mix(in srgb, var(--action) 22%, transparent);
	}
	.results-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 8px;
	}
	.results ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.hit {
		display: flex;
		gap: 14px;
		width: 100%;
		min-height: 48px;
		padding: 10px 12px;
		border-radius: var(--r2);
		text-align: left;
	}
	.hit:hover {
		background: var(--elev1);
	}
	.time {
		color: var(--action);
		font-variant-numeric: tabular-nums;
		font-weight: 600;
		flex: none;
	}
	.err {
		color: var(--err);
	}
	.link {
		color: var(--action);
		font-weight: 600;
	}
</style>
