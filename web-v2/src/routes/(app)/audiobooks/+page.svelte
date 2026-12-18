<script lang="ts">
	import { goto } from '$app/navigation';
	import Rail from '#lib/ui/Rail.svelte';
	import AudiobookCard from '#lib/audiobook/AudiobookCard.svelte';
	import { bookTile, continueTile, inProgress, progressById } from '#lib/audiobook/tiles.js';
	import { listAudiobooks } from '#lib/api/audiobooks.js';
	import type { Book } from '#lib/api/types.js';
	import { link } from '#lib/shell/link.js';
	import { toasts } from '@koblibs/ui';

	let { data } = $props();

	let extra = $state<Book[]>([]);
	let cursor = $state<string | null>(null);
	let more = $state(false);
	$effect(() => {
		void data.page;
		extra = [];
		cursor = data.page.next_cursor ?? null;
	});

	const progress = $derived(progressById(data.readNext));
	const resume = $derived(inProgress(data.readNext).map(continueTile));
	const tiles = $derived([...data.page.items, ...extra].map((b) => bookTile(b, progress)));

	async function loadMore() {
		if (!cursor) return;
		more = true;
		try {
			const next = await listAudiobooks({
				sort: data.sort === 'created_at' ? 'created_at' : 'title',
				limit: 60,
				cursor
			});
			extra = [...extra, ...next.items];
			cursor = next.next_cursor ?? null;
		} catch (e) {
			toasts.error('Could not load more audiobooks', e);
		} finally {
			more = false;
		}
	}
</script>

<svelte:head><title>Audiobooks · kobbler</title></svelte:head>

<div class="page">
	<div class="page-head">
		<div>
			<h1>Audiobooks</h1>
			<p class="muted">{data.page.total_count ?? tiles.length} in your library</p>
		</div>
		<label class="sort">
			<span class="muted">Sort</span>
			<select
				class="select"
				value={data.sort === 'created_at' ? 'recent' : 'title'}
				onchange={(e) =>
					goto(
						link('/audiobooks', {
							sort: e.currentTarget.value === 'recent' ? 'recent' : undefined
						}),
						{ reset: false, replace: true }
					)}
			>
				<option value="title">Title</option>
				<option value="recent">Recently added</option>
			</select>
		</label>
	</div>

	{#if resume.length}
		<div class="rail-wrap">
			<Rail title="Continue listening">
				{#each resume as t (t.id)}<AudiobookCard tile={t} />{/each}
			</Rail>
		</div>
	{/if}

	{#if tiles.length === 0}
		<div class="empty">
			<h2>No audiobooks yet</h2>
			<p>Add a folder of audiobooks as a media root in Settings, and they show up here.</p>
		</div>
	{:else}
		<section aria-label="All audiobooks">
			{#if resume.length}<h2 class="all">All audiobooks</h2>{/if}
			<div class="grid">
				{#each tiles as t (t.id)}<AudiobookCard tile={t} fill />{/each}
			</div>
		</section>
		{#if cursor}
			<div class="more">
				<button class="btn btn-quiet" onclick={loadMore} disabled={more}>
					{more ? 'Loading' : 'Show more'}
				</button>
			</div>
		{/if}
	{/if}
</div>

<style>
	.sort {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.sort .select {
		width: auto;
	}
	.rail-wrap {
		--gutter: clamp(16px, 3vw, 40px);
		margin: -28px calc(-1 * var(--gutter)) 24px;
	}
	.all {
		font-size: var(--fs-xl);
		margin-bottom: 14px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(140px, 11vw + 40px, 220px), 1fr));
		gap: 20px 16px;
	}
	.more {
		display: flex;
		justify-content: center;
		margin-top: 28px;
	}
</style>
