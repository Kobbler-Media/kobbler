<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import { extractEbookText, getJobs, hasTranscript } from '#lib/api/index.js';
	import type { Book, JobEvent } from '#lib/api/types.js';
	import { ManageCard, errorText, toasts } from '@koblibs/ui';
	import { bookJobOutcome, bookJobProgress } from '#lib/audiobook/jobs.js';
	import { off, on } from '#lib/state/events.svelte.js';
	import EbookTextRows from './EbookTextRows.svelte';

	let { book }: { book: Book } = $props();

	let status = $state<Awaited<ReturnType<typeof hasTranscript>> | null>(null);
	let error = $state('');
	let extracting = $state(false);

	async function load() {
		try {
			status = await hasTranscript(book.id);
			error = '';
		} catch (e) {
			error = errorText(e, 'Could not check the text of this book.');
		}
	}

	function track(e: Parameters<typeof bookJobProgress>[0]) {
		if (bookJobProgress(e, book.id)?.kind === 'extract') extracting = true;
	}

	onMount(() => {
		void load();
		for (const status of ['running', 'pending'])
			getJobs({ status, job_type: 'ebook_extract', exclude_routine: false, limit: 200 }).then(
				(r) => r.jobs.forEach(track),
				() => {}
			);
	});

	const onJob = on('job', (e: JobEvent) => {
		track(e);
		const done = bookJobOutcome(e, book.id);
		if (done?.kind !== 'extract') return;
		extracting = false;
		if (done.ok) toasts.show(done.message);
		else toasts.error(done.message);
		void load();
	});
	onDestroy(() => off('job', onJob));

	async function extract() {
		extracting = true;
		try {
			await extractEbookText(book.id);
			toasts.show('Extraction queued');
		} catch (e) {
			extracting = false;
			toasts.error("That didn't start", e);
		}
	}
</script>

<ManageCard title="Text and narration">
	{#if status}
		<EbookTextRows {book} {status} {extracting} onextract={extract} />
	{:else if error}
		<p class="err" role="alert">{error}</p>
	{:else}
		<p class="muted">Loading…</p>
	{/if}
</ManageCard>

<style>
	.err {
		color: var(--err);
	}
</style>
