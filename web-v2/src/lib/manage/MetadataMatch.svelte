<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { MetadataResult } from '#lib/api/library.js';
	import type { Book } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { joinMeta } from '#lib/media/format.js';
	import { applyPayload, displayTitle } from './ingest.js';

	let { item, onApplied }: { item: Book; onApplied: (title: string) => Promise<void> } = $props();

	let title = $state('');
	let author = $state('');
	let results = $state<MetadataResult[] | null>(null);
	let busy = $state(false);
	let applying = $state(-1);
	let error = $state('');

	$effect(() => {
		void item.id;
		title = item.title?.trim() || displayTitle(item).replace(/\.[a-z0-9]+$/i, '');
		author = item.authors?.[0]?.name ?? item.ingest_info?.pending_authors?.[0]?.name ?? '';
		results = null;
	});

	async function search(e?: SubmitEvent) {
		e?.preventDefault();
		busy = true;
		error = '';
		try {
			results = await api.searchIngestMetadata({
				title: title.trim() || undefined,
				author: author.trim() || undefined
			});
		} catch (err) {
			error = errorText(err, 'Search failed.');
		} finally {
			busy = false;
		}
	}

	async function use(r: MetadataResult, i: number) {
		applying = i;
		error = '';
		try {
			await api.applyIngestMetadata(item.id, applyPayload(r));
			await onApplied(r.title);
		} catch (err) {
			error = errorText(err, 'Could not apply that match.');
		} finally {
			applying = -1;
		}
	}
</script>

<form class="q" onsubmit={search}>
	<input class="input" bind:value={title} placeholder="Title" aria-label="Title" />
	<input class="input" bind:value={author} placeholder="Author" aria-label="Author" />
	<button class="btn btn-quiet" disabled={busy || (!title.trim() && !author.trim())}>
		{busy ? 'Searching…' : 'Search'}
	</button>
</form>
{#if error}<p class="err" role="alert">{error}</p>{/if}
{#if results}
	{#if results.length === 0}
		<p class="muted">No matches. Try a shorter title or drop the author.</p>
	{:else}
		<ul class="results">
			{#each results as r, i (r.provider + (r.external_id ?? i))}
				<li>
					<span class="cover"><Art src={r.cover_url} alt="" seed={r.title} ratio="2 / 3" /></span>
					<div class="info">
						<strong>{r.title}</strong>
						<span class="muted">
							{joinMeta(
								r.authors.join(', '),
								r.series
									? `${r.series}${r.series_index != null ? ` #${r.series_index}` : ''}`
									: null,
								r.publish_date?.slice(0, 4),
								r.provider
							)}
						</span>
						{#if r.description}<p class="desc">{r.description}</p>{/if}
					</div>
					<button class="btn btn-quiet btn-sm" disabled={applying !== -1} onclick={() => use(r, i)}>
						{applying === i ? 'Applying…' : 'Use this'}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
{/if}

<style>
	.q {
		display: grid;
		grid-template-columns: 2fr 1.4fr auto;
		gap: 8px;
	}
	@media (max-width: 699px) {
		.q {
			grid-template-columns: 1fr;
		}
	}
	.err {
		color: var(--err);
		margin-top: 10px;
	}
	.muted {
		margin-top: 12px;
	}
	.results {
		list-style: none;
		padding: 0;
		margin: 16px 0 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	li {
		display: grid;
		grid-template-columns: 48px minmax(0, 1fr) auto;
		gap: 14px;
		align-items: center;
		padding: 10px;
		border-radius: var(--r2);
	}
	li:hover {
		background: var(--elev2);
	}
	.cover {
		display: block;
		width: 48px;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.info {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.info .muted {
		margin: 0;
		font-size: var(--fs-sm);
	}
	.desc {
		font-size: var(--fs-sm);
		color: var(--text-md);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
</style>
