<script lang="ts">
	import type { UnifiedChapter } from '#lib/api/types.js';
	import { chapterSources, chaptersFrom, formatClock, SOURCE_LABELS } from './timeline.js';

	let {
		chapters,
		sources = $bindable([]),
		currentId = null,
		onjump
	}: {
		chapters: UnifiedChapter[];
		sources?: string[];
		currentId?: string | null;
		onjump: (c: UnifiedChapter) => void;
	} = $props();

	const available = $derived(chapterSources(chapters));
	$effect(() => {
		if (sources.length === 0 || !sources.every((s) => available.includes(s)))
			sources = available.slice(0, 1);
	});
	const shown = $derived(chaptersFrom(chapters, sources));
	const multiFile = $derived(new Set(shown.map((c) => c.file_id)).size > 1);
	const fileName = (p: string) =>
		p
			.split('/')
			.pop()
			?.replace(/\.[^.]+$/, '') ?? p;

	function toggle(s: string) {
		if (sources.includes(s)) {
			if (sources.length > 1) sources = sources.filter((x) => x !== s);
		} else sources = [...sources, s];
	}
</script>

{#if available.length > 1}
	<div class="sources" role="group" aria-label="Chapter sources">
		{#each available as s (s)}
			<button
				class={[
					'btn btn-sm',
					{ 'btn-primary': sources.includes(s), 'btn-quiet': !sources.includes(s) }
				]}
				aria-pressed={sources.includes(s)}
				onclick={() => toggle(s)}
			>
				{SOURCE_LABELS[s] ?? s}
			</button>
		{/each}
	</div>
{/if}

{#if shown.length === 0}
	<p class="muted empty-line">No chapters yet.</p>
{:else}
	<ol class="chapters">
		{#each shown as c, i (c.id)}
			{#if multiFile && (i === 0 || shown[i - 1].file_id !== c.file_id)}
				<li class="file" aria-hidden="true">{fileName(c.file_path)}</li>
			{/if}
			<li>
				<button
					class={['row', { now: c.id === currentId }]}
					aria-current={c.id === currentId ? 'true' : undefined}
					onclick={() => onjump(c)}
				>
					<span class="n">{i + 1}</span>
					<span class="t">{c.title || `Chapter ${i + 1}`}</span>
					{#if c.id === currentId}<span class="playing">Playing</span>{/if}
					<span class="d">{formatClock(c.end_seconds - c.start_seconds)}</span>
				</button>
			</li>
		{/each}
	</ol>
{/if}

<style>
	.sources {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 12px;
	}
	.chapters {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.file {
		padding: 14px 12px 6px;
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--text-lo);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 14px;
		width: 100%;
		min-height: 48px;
		padding: 0 12px;
		border-radius: var(--r2);
		text-align: left;
	}
	.row:hover {
		background: var(--elev1);
	}
	.row.now {
		background: var(--elev2);
	}
	.n {
		width: 28px;
		flex: none;
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.t {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.now .t {
		color: var(--action);
		font-weight: 600;
	}
	.playing {
		font-size: var(--fs-xs);
		color: var(--action);
		font-weight: 600;
	}
	.d {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-variant-numeric: tabular-nums;
	}
	.empty-line {
		padding: 12px;
	}
</style>
