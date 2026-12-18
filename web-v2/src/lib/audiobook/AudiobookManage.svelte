<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { AudioTrackFile } from '#lib/api/audiobooks.js';
	import type { Book, JobEvent, UnifiedChapter } from '#lib/api/types.js';
	import { ManageCard, Confirm, toasts } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, on } from '#lib/state/events.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { copyLine } from '#lib/media/copy.js';
	import ChapterEditor from './ChapterEditor.svelte';
	import FileOrder from './FileOrder.svelte';
	import TitleEditor from '#lib/library/editor/TitleEditor.svelte';
	import { bookAdapter } from '#lib/library/editor/bookAdapter.js';
	import { bookJobOutcome, bookJobProgress, type BookJob } from './jobs.js';
	import { chapterSources, formatClock, SOURCE_LABELS } from './timeline.js';

	type Status = Awaited<ReturnType<typeof api.hasTranscript>>;

	let {
		book,
		files,
		chapters,
		status,
		here,
		onplay
	}: {
		book: Book;
		files: AudioTrackFile[];
		chapters: UnifiedChapter[];
		status: Status;
		here: { fileId: string; seconds: number } | null;
		onplay: (fileId: string, seconds: number) => void;
	} = $props();

	let running = $state<Partial<Record<BookJob, boolean>>>({});
	let percent = $state<Partial<Record<BookJob, number | null>>>({});
	let busy = $state('');
	let editing = $state(false);
	let details = $state(false);
	let releases = $state(false);
	let asin = $state('');
	let confirm = $state<null | 'replace' | 'reject' | 'regenerate' | 'retranscribe'>(null);

	const hasEbook = $derived((book.formats?.length ?? 0) > 0);
	const totalSize = $derived(files.reduce((a, f) => a + f.file_size, 0));
	const totalTime = $derived(files.reduce((a, f) => a + (f.duration_seconds ?? 0), 0));
	// One download fills every part, so the first recorded release names the whole copy.
	const release = $derived(files.find((f) => f.release_title)?.release_title ?? null);
	const sources = $derived(chapterSources(chapters));

	function track(e: Parameters<typeof bookJobProgress>[0]) {
		const p = bookJobProgress(e, book.id);
		if (!p) return;
		running = { ...running, [p.kind]: true };
		percent = { ...percent, [p.kind]: p.percent };
	}

	// A transcription can run for hours, so pick up one already under way.
	onMount(() => {
		for (const status of ['running', 'pending'])
			api
				.getJobs({ status, job_type: 'audiobook_transcribe', exclude_routine: false, limit: 200 })
				.then(
					(r) => r.jobs.forEach(track),
					() => {}
				);
	});

	const onJob = on('job', (e: JobEvent) => {
		track(e);
		const r = bookJobOutcome(e, book.id);
		if (!r) return;
		running = { ...running, [r.kind]: false };
		percent = { ...percent, [r.kind]: null };
		if (r.ok) toasts.show(r.message);
		else toasts.error(r.message);
		if (r.ok) void invalidateAll();
	});
	onDestroy(() => off('job', onJob));

	async function job(kind: BookJob, fn: () => Promise<unknown>, started: string) {
		running = { ...running, [kind]: true };
		try {
			await fn();
			toasts.show(started);
		} catch (e) {
			running = { ...running, [kind]: false };
			toasts.error("That didn't start", e);
		}
	}

	async function act(key: string, fn: () => Promise<unknown>, done: string) {
		busy = key;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error("That didn't work", e);
		} finally {
			busy = '';
		}
	}
</script>

<div class="grid">
	<ManageCard title="Files">
		{#if release}<p class="copy small">
				<span class="muted">Copy:</span>
				<bdi>{copyLine({ release_title: release, file_size: totalSize })}</bdi>
			</p>{/if}
		<p class="muted small">
			{joinMeta(
				`${files.length} ${files.length === 1 ? 'file' : 'files'}`,
				formatBytes(totalSize),
				totalTime ? formatClock(totalTime) : null
			)}
		</p>
		<FileOrder bookId={book.id} {files} />
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (releases = true)}>
				Search releases
			</button>
			{#if files.length && auth.isAdmin}<button
					class="btn btn-quiet btn-sm danger-text"
					onclick={() => (confirm = 'replace')}
				>
					Replace audiobook
				</button>{/if}
			<button class="btn btn-quiet btn-sm danger-text" onclick={() => (confirm = 'reject')}>
				Reject download
			</button>
		</div>
	</ManageCard>

	<ManageCard title="Chapters">
		<p class="muted small">
			{chapters.length
				? joinMeta(
						`${chapters.length} chapters`,
						sources.map((s) => SOURCE_LABELS[s] ?? s).join(', ')
					)
				: 'No chapters yet.'}
		</p>
		<div class="btns">
			<button
				class="btn btn-primary btn-sm"
				disabled={!files.length}
				onclick={() => (editing = true)}
			>
				Edit chapters
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={running.probe}
				onclick={() => job('probe', () => api.probeAudioFiles(book.id), 'Reading the files again')}
			>
				{running.probe ? 'Reading files' : 'Re-read files'}
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={running.silence}
				onclick={() =>
					job('silence', () => api.detectChapters(book.id), 'Looking for chapters in the silences')}
			>
				{running.silence ? 'Finding chapters' : 'Find from silences'}
			</button>
			{#if status.has_audio_transcript}
				<button
					class="btn btn-quiet btn-sm"
					disabled={running.text}
					onclick={() =>
						job(
							'text',
							() => api.detectTextChapters(book.id),
							'Looking for chapter headings in the text'
						)}
				>
					{running.text ? 'Finding chapters' : 'Find in the text'}
				</button>
			{/if}
			{#if files.length > 1}
				<button
					class="btn btn-quiet btn-sm"
					disabled={busy === 'gen'}
					onclick={() =>
						chapters.length
							? (confirm = 'regenerate')
							: act('gen', () => api.generateChapters(book.id, false), 'One chapter per file')}
				>
					One chapter per file
				</button>
			{/if}
		</div>
		<form
			class="asin"
			onsubmit={(e) => {
				e.preventDefault();
				const a = asin.trim();
				if (a)
					void act(
						'asin',
						() => api.fetchAudnexusChapters(book.id, a),
						'Chapters fetched from Audible'
					).then(() => (asin = ''));
			}}
		>
			<input
				class="input"
				placeholder="Audible ASIN, like B0DCFM4KGY"
				aria-label="Audible ASIN"
				bind:value={asin}
			/>
			<button class="btn btn-quiet btn-sm" disabled={busy === 'asin' || !asin.trim()}>
				{busy === 'asin' ? 'Fetching' : 'Fetch chapters'}
			</button>
		</form>
	</ManageCard>

	<ManageCard title="Text and narration">
		{#if status.transcript_mode !== 'off' || status.has_audio_transcript}
			<div class="row">
				<span class="grow">
					<strong>Transcript</strong>
					{#if running.transcribe}
						<span class="muted small block">
							{percent.transcribe ? `Transcribing, ${percent.transcribe}% done` : 'Transcribing'}
						</span>
						<span
							class="bar"
							role="progressbar"
							aria-label="Transcription"
							aria-valuenow={percent.transcribe ?? 0}
							aria-valuemin={0}
							aria-valuemax={100}
						>
							<span style:width="{percent.transcribe ?? 0}%"></span>
						</span>
					{:else}
						<span class="muted small block">
							{status.has_audio_transcript
								? 'Done. Read-along and search use it.'
								: 'Lets you read along and search what is said.'}
						</span>
					{/if}
				</span>
				{#if !running.transcribe && !status.has_audio_transcript}
					<button
						class="btn btn-quiet btn-sm"
						onclick={() =>
							job('transcribe', () => api.transcribeAudiobook(book.id), 'Transcription queued')}
					>
						Transcribe
					</button>
				{:else if !running.transcribe && status.transcript_mode !== 'off'}
					<button class="btn btn-quiet btn-sm" onclick={() => (confirm = 'retranscribe')}>
						Transcribe again
					</button>
				{/if}
			</div>
		{/if}
		{#if hasEbook}
			<div class="row">
				<span>
					<strong>Ebook text</strong><span class="muted small block">
						{status.has_ebook_segments ? 'Extracted.' : 'Needed for a full-cast version.'}
					</span>
				</span>
				{#if !status.has_ebook_segments}
					<button
						class="btn btn-quiet btn-sm"
						disabled={running.extract}
						onclick={() => job('extract', () => api.extractEbookText(book.id), 'Extraction queued')}
					>
						{running.extract ? 'Extracting' : 'Extract'}
					</button>
				{/if}
			</div>
		{/if}
		{#if auth.isAdmin && hasEbook && status.full_cast_available}
			<div class="row">
				<span>
					<strong>Full cast</strong><span class="muted small block">
						{status.has_ebook_segments
							? 'A voice for every character, made from the ebook.'
							: 'Extract the ebook text first.'}
					</span>
				</span>
				{#if status.has_ebook_segments}<a
						class="btn btn-quiet btn-sm"
						href={route('/audiobooks/[id]/cast', { id: book.id })}
					>
						Open
					</a>{/if}
			</div>
		{/if}
		{#if status.transcript_mode === 'off' && !status.has_audio_transcript && !hasEbook}
			<p class="muted small">Transcription is turned off in Settings.</p>
		{/if}
	</ManageCard>

	<ManageCard title="Details">
		<p class="muted small">Title, authors, narrator, series and description.</p>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (details = true)}>Edit details</button>
		</div>
	</ManageCard>
</div>

{#if editing}
	<ChapterEditor
		bookId={book.id}
		{chapters}
		{files}
		{here}
		{onplay}
		onsaved={() => void invalidateAll()}
		onclose={() => (editing = false)}
	/>
{/if}
{#if details}
	<TitleEditor adapter={bookAdapter(book, true)} onClose={() => (details = false)} />
{/if}
{#if releases}
	<ReleaseDialog
		entityTitle={book.title}
		scopeLabel="book"
		searchFn={(q, scope) => api.searchBookReleases(book.id, q, scope)}
		smartSearchFn={() => api.searchBookReleases(book.id)}
		queueFn={async (r, source) => {
			await api.queueBookRelease(book.id, r as unknown as Record<string, unknown>, source);
			await invalidateAll();
		}}
		onClose={() => (releases = false)}
	/>
{/if}
{#if confirm === 'replace'}
	<Confirm
		title="Replace this audiobook?"
		message="Every file of this audiobook is deleted from disk, the release is marked bad, and a search for a better one starts."
		confirmLabel="Replace"
		onCancel={() => (confirm = null)}
		onConfirm={async () => {
			await api.replaceFile('audiobook', book.id, files[0].id);
			confirm = null;
			toasts.show('Replacement search started');
			await invalidateAll();
		}}
	/>
{:else if confirm === 'reject'}
	<Confirm
		title="Reject this download?"
		message="The release this book came from is marked bad and the search starts again. Files already on disk stay."
		confirmLabel="Reject"
		onCancel={() => (confirm = null)}
		onConfirm={async () => {
			await api.rejectDownload('book', book.id);
			confirm = null;
			toasts.show('Download rejected, searching again');
			await invalidateAll();
		}}
	/>
{:else if confirm === 'retranscribe'}
	<Confirm
		title="Transcribe this book again?"
		message="Every file is sent through speech-to-text again and its transcript is replaced as it finishes. Long books take a while."
		confirmLabel="Transcribe again"
		danger={false}
		onCancel={() => (confirm = null)}
		onConfirm={async () => {
			confirm = null;
			await job('transcribe', () => api.transcribeAudiobook(book.id), 'Transcription queued');
		}}
	/>
{:else if confirm === 'regenerate'}
	<Confirm
		title="Replace the chapters?"
		message="Every chapter this book has now is deleted and each file becomes one chapter."
		confirmLabel="Replace chapters"
		onCancel={() => (confirm = null)}
		onConfirm={async () => {
			const r = await api.generateChapters(book.id, true);
			confirm = null;
			toasts.show(`${r.generated} chapters made`);
			await invalidateAll();
		}}
	/>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr));
		gap: 16px;
	}
	.btns {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.copy {
		overflow-wrap: anywhere;
	}
	.block {
		display: block;
	}
	.danger-text {
		color: var(--err);
	}
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.grow {
		flex: 1;
		min-width: 0;
	}
	.bar {
		display: block;
		height: 4px;
		margin-top: 6px;
		border-radius: 2px;
		background: var(--elev2);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
		transition: width 0.4s ease;
	}
	.asin {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
	}
	.asin .input {
		flex: 1 1 200px;
	}
</style>
