<script lang="ts">
	import { untrack } from 'svelte';
	import { Modal, toasts } from '@koblibs/ui';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import Play from '@lucide/svelte/icons/play';
	import X from '@lucide/svelte/icons/x';
	import Plus from '@lucide/svelte/icons/plus';
	import Scissors from '@lucide/svelte/icons/scissors';
	import type { UnifiedChapter } from '#lib/api/types.js';
	import type { AudioTrackFile } from '#lib/api/audiobooks.js';
	import { getAudioPeaks, replaceFileChapters } from '#lib/api/audiobooks.js';
	import {
		append,
		changedFiles,
		drafts,
		move,
		moveStart,
		payload,
		problem,
		remove,
		splitAt,
		type Draft
	} from './chapterEdit.js';
	import { parsePeaks, type Peaks } from './peaks.js';
	import ChapterWave from './ChapterWave.svelte';
	import { chapterSources, formatClock, parseClock, SOURCE_LABELS } from './timeline.js';

	let {
		bookId,
		chapters,
		files,
		here,
		onplay,
		onsaved,
		onclose
	}: {
		bookId: string;
		chapters: UnifiedChapter[];
		files: AudioTrackFile[];
		here: { fileId: string; seconds: number } | null;
		onplay: (fileId: string, seconds: number) => void;
		onsaved: () => void;
		onclose: () => void;
	} = $props();

	const sources = $derived(chapterSources(chapters));
	let source = $state(untrack(() => chapterSources(chapters)[0] ?? 'embedded'));
	let original = $state<Draft[]>([]);
	let list = $state<Draft[]>([]);
	let saving = $state(false);
	$effect(() => {
		const loaded = drafts(chapters, source);
		original = loaded;
		list = loaded;
	});

	const playable = $derived(
		files.filter((f) => f.available).sort((a, b) => a.file_index - b.file_index)
	);
	// Waveforms are a help, not a need: a file without one keeps the plain rows.
	let waves = $state<Record<string, Peaks>>({});
	$effect(() => {
		for (const f of playable)
			if (!untrack(() => waves[f.id]))
				getAudioPeaks(bookId, f.id).then(
					(buf) => {
						const p = buf && parsePeaks(buf);
						if (p) waves = { ...waves, [f.id]: p };
					},
					() => {}
				);
	});

	const groups = $derived(
		playable.map((f) => ({ file: f, rows: list.filter((d) => d.file_id === f.id) }))
	);
	const changed = $derived(changedFiles(original, list));
	const broken = $derived(list.some((d) => problem(d)));
	const replacesOthers = $derived(sources.length > 1);

	function setTime(d: Draft, field: 'start' | 'end', text: string) {
		const v = parseClock(text);
		list = list.map((x) => (x.key === d.key ? { ...x, [field]: v ?? NaN } : x));
	}

	function setTitle(d: Draft, title: string) {
		list = list.map((x) => (x.key === d.key ? { ...x, title } : x));
	}

	async function save() {
		saving = true;
		try {
			for (const fileId of changed)
				await replaceFileChapters(bookId, fileId, payload(list, fileId));
			toasts.show('Chapters saved');
			onsaved();
			onclose();
		} catch (e) {
			toasts.error('Could not save the chapters', e);
		} finally {
			saving = false;
		}
	}
</script>

<Modal
	title="Edit chapters"
	sheet
	width="860px"
	onClose={onclose}
	canClose={() => changed.length === 0 || confirm('Discard your chapter changes?')}
>
	{#if sources.length > 1}
		<label class="source">
			<span>Chapters to edit</span>
			<select class="select" bind:value={source}>
				{#each sources as s (s)}<option value={s}>{SOURCE_LABELS[s] ?? s}</option>{/each}
			</select>
		</label>
	{/if}
	{#if replacesOthers}
		<p class="muted note">Saving a file replaces every set of chapters it has with this list.</p>
	{/if}

	{#each groups as g (g.file.id)}
		<section class="file">
			{#if playable.length > 1}<h3 title={g.file.file_name}>{g.file.file_name}</h3>{/if}
			{#if g.rows.length === 0}<p class="muted">No chapters in this file.</p>{/if}
			<ol>
				{#each g.rows as d, i (d.key)}
					{const err = $derived(problem(d))}
					<li class={{ bad: !!err }}>
						<span class="n">{i + 1}</span>
						<input
							class="input title"
							aria-label="Title of chapter {i + 1}"
							value={d.title}
							oninput={(e) => setTitle(d, e.currentTarget.value)}
							placeholder="Chapter title"
						/>
						<input
							class="input time start"
							aria-label="Start of chapter {i + 1}"
							value={isFinite(d.start) ? formatClock(d.start) : ''}
							onchange={(e) => setTime(d, 'start', e.currentTarget.value)}
						/>
						<input
							class="input time end"
							aria-label="End of chapter {i + 1}"
							value={isFinite(d.end) ? formatClock(d.end) : ''}
							onchange={(e) => setTime(d, 'end', e.currentTarget.value)}
						/>
						<span class="acts">
							<button
								class="icon-btn"
								aria-label="Play from chapter {i + 1}"
								onclick={() => isFinite(d.start) && onplay(d.file_id, d.start)}
							>
								<Play size={16} />
							</button>
							<button
								class="icon-btn"
								aria-label="Move chapter {i + 1} up"
								disabled={i === 0}
								onclick={() => (list = move(list, d.key, -1))}
							>
								<ArrowUp size={16} />
							</button>
							<button
								class="icon-btn"
								aria-label="Move chapter {i + 1} down"
								disabled={i === g.rows.length - 1}
								onclick={() => (list = move(list, d.key, 1))}
							>
								<ArrowDown size={16} />
							</button>
							<button
								class="icon-btn"
								aria-label="Remove chapter {i + 1}"
								onclick={() => (list = remove(list, d.key))}
							>
								<X size={16} />
							</button>
						</span>
						{#if waves[d.file_id] && isFinite(d.start)}
							<span class="wave-row">
								<ChapterWave
									peaks={waves[d.file_id]}
									at={d.start}
									duration={g.file.duration_seconds ??
										waves[d.file_id].data.length / 2 / waves[d.file_id].perSecond}
									label="Start of chapter {i + 1}"
									onpick={(s) => (list = moveStart(list, d.key, s))}
								/>
							</span>
						{/if}
						{#if err}<span class="err">{err}</span>{/if}
					</li>
				{/each}
			</ol>
			<div class="add">
				<button
					class="btn btn-quiet btn-sm"
					onclick={() =>
						(list = append(
							list,
							g.file.id,
							g.file.file_name,
							g.file.duration_seconds ?? undefined
						))}
				>
					<Plus size={16} /> Add chapter
				</button>
				{#if here && here.fileId === g.file.id}
					<button
						class="btn btn-quiet btn-sm"
						onclick={() =>
							(list = splitAt(
								list,
								g.file.id,
								g.file.file_name,
								Math.floor(here!.seconds),
								g.file.duration_seconds ?? undefined
							))}
					>
						<Scissors size={16} /> New chapter at {formatClock(here.seconds)}
					</button>
				{/if}
			</div>
		</section>
	{/each}

	{#snippet footer()}
		<span class="muted status">
			{changed.length
				? `${changed.length === 1 ? 'One file' : changed.length + ' files'} changed`
				: 'No changes'}
		</span>
		<button class="btn btn-quiet" onclick={onclose} disabled={saving}>Cancel</button>
		<button
			class="btn btn-primary"
			onclick={save}
			disabled={saving || broken || changed.length === 0}
		>
			{saving ? 'Saving' : 'Save chapters'}
		</button>
	{/snippet}
</Modal>

<style>
	.source {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 8px;
	}
	.source .select {
		width: auto;
	}
	.note {
		font-size: var(--fs-sm);
		margin-bottom: 8px;
	}
	.file {
		margin-top: 16px;
	}
	h3 {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		margin-bottom: 8px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	li {
		display: grid;
		grid-template-columns: 28px minmax(0, 1fr) 96px 96px auto;
		align-items: center;
		gap: 8px;
	}
	li.bad .time {
		border-color: var(--err);
	}
	.n {
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.time {
		font-variant-numeric: tabular-nums;
		padding: 0 10px;
	}
	.acts {
		display: flex;
	}
	.wave-row {
		grid-column: 2 / -1;
		margin-bottom: 8px;
	}
	.err {
		grid-column: 2 / -1;
		color: var(--err);
		font-size: var(--fs-xs);
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-top: 10px;
	}
	.status {
		margin-right: auto;
		font-size: var(--fs-sm);
	}
	@media (max-width: 640px) {
		li {
			grid-template-columns: 24px minmax(0, 1fr) minmax(0, 1fr);
		}
		.title {
			grid-column: 2 / -1;
		}
		.start {
			grid-column: 2;
		}
		.end {
			grid-column: 3;
		}
		.acts {
			grid-column: 2 / -1;
		}
	}
</style>
