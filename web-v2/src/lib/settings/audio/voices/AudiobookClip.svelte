<script lang="ts">
	import { WaveformTrim, blobToMonoSamples, detectBestWindow, errorText } from '@koblibs/ui';
	import { fetchAudiobookClip } from '#lib/api/settings.js';
	import {
		getAudiobook,
		searchAudiobooks,
		suggestAudiobookClip,
		type AudiobookDetail,
		type AudiobookSummary
	} from '#lib/api/voices.js';
	import { clock, type AudiobookSelection } from './preset.js';

	let {
		maxSeconds,
		onchange
	}: { maxSeconds: number; onchange: (sel: AudiobookSelection | null) => void } = $props();

	const WINDOW = 60;

	let query = $state('');
	let results = $state<AudiobookSummary[] | null>(null);
	let book = $state<AudiobookDetail | null>(null);
	let chapter = $state<number | null>(null);
	let offset = $state(0);
	let samples = $state<Float32Array | null>(null);
	let rate = $state(0);
	let trim = $state({ start: 0, end: 0 });
	let busy = $state('');
	let error = $state('');

	function emit() {
		if (!book || chapter == null || !samples || rate <= 0 || trim.end <= trim.start)
			return onchange(null);
		onchange({
			audiobookId: book.id,
			chapterIndex: chapter,
			offsetSeconds: offset + trim.start / rate,
			durationSeconds: (trim.end - trim.start) / rate
		});
	}

	async function step<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
		busy = label;
		error = '';
		try {
			return await fn();
		} catch (e) {
			error = errorText(e, 'That did not work.');
		} finally {
			busy = '';
		}
	}

	async function search(e: SubmitEvent) {
		e.preventDefault();
		const q = query.trim();
		if (!q) return;
		const r = await step('Searching…', () => searchAudiobooks(q));
		if (r) results = r;
	}

	async function pickBook(id: string) {
		const detail = await step('Loading chapters…', () => getAudiobook(id));
		if (!detail) return;
		book = detail;
		samples = null;
		// Skip a likely intro chapter when there are enough to choose from.
		await pickChapter(detail.chapters.length >= 3 ? 1 : 0);
	}

	async function pickChapter(index: number) {
		if (!book) return;
		chapter = index;
		const id = book.id;
		// The server picks the liveliest stretch; without it, skip opening credits.
		const s = await suggestAudiobookClip({
			audiobookId: id,
			chapterIndex: index,
			durationSeconds: WINDOW
		}).catch(() => null);
		const dur = book.chapters[index]?.duration_seconds ?? 0;
		await load(s ? Math.max(0, Math.round(s.offset_seconds)) : dur > WINDOW ? 30 : 0);
	}

	async function load(at: number) {
		if (!book || chapter == null) return;
		const sel = {
			audiobookId: book.id,
			chapterIndex: chapter,
			offsetSeconds: at,
			durationSeconds: WINDOW
		};
		const decoded = await step('Loading audio…', async () =>
			blobToMonoSamples(await fetchAudiobookClip(sel))
		);
		if (!decoded) return;
		offset = at;
		samples = decoded.samples;
		rate = decoded.sampleRate;
		trim = detectBestWindow(decoded.samples, decoded.sampleRate, maxSeconds);
		emit();
	}

	function reset() {
		book = null;
		chapter = null;
		samples = null;
		results = null;
		onchange(null);
	}

	const chapterEnd = $derived(
		book && chapter != null ? (book.chapters[chapter]?.duration_seconds ?? null) : null
	);
</script>

<div class="ab">
	{#if !book}
		<form class="search" onsubmit={search}>
			<input
				class="input"
				type="search"
				placeholder="Search audiobooks by title or narrator"
				aria-label="Search audiobooks"
				bind:value={query}
			/>
			<button class="btn btn-quiet btn-sm" disabled={!!busy || !query.trim()}>Search</button>
		</form>
		{#if results}
			{#if results.length === 0}
				<p class="muted small">No audiobooks match.</p>
			{:else}
				<ul class="results">
					{#each results as r (r.id)}
						<li>
							<button type="button" class="result" disabled={!!busy} onclick={() => pickBook(r.id)}>
								<span class="title">{r.title}</span>
								{#if r.author || r.narrator}<span class="muted small">
										{[r.author, r.narrator && `read by ${r.narrator}`].filter(Boolean).join(', ')}
									</span>{/if}
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	{:else}
		<div class="picked">
			<div class="who">
				<strong>{book.title}</strong>
				{#if book.narrator}<span class="muted small">Read by {book.narrator}</span>{/if}
			</div>
			<button type="button" class="btn btn-quiet btn-sm" onclick={reset}>Change</button>
		</div>
		<label class="lbl" for="ab-chapter">Chapter</label>
		<select
			id="ab-chapter"
			class="select"
			value={chapter ?? 0}
			disabled={!!busy}
			onchange={(e) => pickChapter(Number(e.currentTarget.value))}
		>
			{#each book.chapters as ch, i (ch.index)}
				<option value={i}>
					{ch.title}{ch.duration_seconds != null ? ` (${clock(ch.duration_seconds)})` : ''}
				</option>
			{/each}
		</select>
		{#if samples}
			<div class="pan">
				<span class="muted small">{clock(offset)} to {clock(offset + WINDOW)}</span>
				<button
					type="button"
					class="btn btn-quiet btn-sm"
					disabled={!!busy || offset <= 0}
					onclick={() => load(Math.max(0, offset - WINDOW))}
				>
					Earlier
				</button>
				<button
					type="button"
					class="btn btn-quiet btn-sm"
					disabled={!!busy || (chapterEnd != null && offset + WINDOW >= chapterEnd)}
					onclick={() => load(offset + WINDOW)}
				>
					Later
				</button>
			</div>
			{#key samples}
				<WaveformTrim
					{samples}
					sampleRate={rate}
					{maxSeconds}
					initialStart={trim.start}
					initialEnd={trim.end}
					onchange={(start, end) => {
						trim = { start, end };
						emit();
					}}
				/>
			{/key}
			<p class="muted small">
				Drag the handles over clean speech, up to {maxSeconds} seconds, with no music.
			</p>
		{/if}
	{/if}
	{#if busy}<p class="muted small" role="status">{busy}</p>{/if}
	{#if error}<p class="err" role="alert">{error}</p>{/if}
</div>

<style>
	.ab {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-width: 0;
	}
	.search,
	.picked,
	.pan {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.search .input {
		flex: 1 1 200px;
	}
	.results {
		list-style: none;
		display: flex;
		flex-direction: column;
		max-height: 240px;
		overflow-y: auto;
		border: 1px solid var(--line-soft);
		border-radius: var(--r2);
	}
	.result {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		width: 100%;
		min-height: var(--hit);
		padding: 8px 12px;
		text-align: left;
	}
	.result:hover {
		background: var(--elev2);
	}
	.title {
		font-weight: 600;
	}
	.who {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.pan span {
		margin-right: auto;
	}
	.lbl {
		font-weight: 600;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
