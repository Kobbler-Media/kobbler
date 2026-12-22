<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import { untrack, type Snippet } from 'svelte';
	import * as api from '#lib/api/index.js';
	import Art from '#lib/ui/Art.svelte';
	import type { Kind } from './collection.js';
	import { toHits, type Hit } from './collectionEdit.js';

	let {
		kind,
		initial = '',
		action
	}: { kind: Kind; initial?: string; action: Snippet<[Hit]> } = $props();

	let query = $state(untrack(() => initial));
	let hits = $state<Hit[]>([]);
	let busy = $state(false);
	let searched = $state(false);
	let error = $state('');

	async function search(e?: SubmitEvent) {
		e?.preventDefault();
		const q = query.trim();
		if (!q) return;
		busy = true;
		error = '';
		try {
			hits = toHits(
				kind,
				kind === 'author'
					? (await api.searchAuthorMetadata(q)).results
					: (await api.searchSeries(q)).results
			);
		} catch (err) {
			hits = [];
			const raw = err instanceof Error ? err.message : '';
			error = /api key not configured/i.test(raw)
				? 'Hardcover is not set up yet. Add its key in Settings, under Library.'
				: errorText(err, 'Search failed');
		} finally {
			busy = false;
			searched = true;
		}
	}

	$effect(() => {
		if (untrack(() => query.trim())) untrack(() => void search());
	});
</script>

<form class="q" onsubmit={search}>
	<input
		class="input"
		bind:value={query}
		placeholder={kind === 'author' ? 'Author name' : 'Series name'}
		aria-label={kind === 'author' ? 'Author name' : 'Series name'}
	/>
	<button class="btn btn-primary" disabled={busy || !query.trim()}>
		{busy ? 'Searching…' : 'Search'}
	</button>
</form>

{#if error}
	<p class="err" role="alert">{error}</p>
{:else if searched && !busy && hits.length === 0}
	<p class="muted none">No matches. Check the spelling, or that Hardcover is set up in Settings.</p>
{/if}

<ul class="results">
	{#each hits as h (h.key)}
		<li>
			<div class={['pic', { round: kind === 'author' }]}>
				<Art src={h.image} ratio={kind === 'author' ? '1 / 1' : '2 / 3'} seed={h.name} />
			</div>
			<div class="text">
				<strong>{h.name}</strong>
				{#if h.detail}<span class="muted small">{h.detail}</span>{/if}
			</div>
			<div class="act">{@render action(h)}</div>
		</li>
	{/each}
</ul>

<style>
	.q {
		display: flex;
		gap: 8px;
	}
	.q .input {
		flex: 1;
	}
	.err {
		color: var(--err);
		margin-top: 12px;
	}
	.none {
		margin-top: 16px;
	}
	.results {
		list-style: none;
		margin: 12px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	li {
		display: flex;
		gap: 14px;
		align-items: center;
		padding: 8px;
		border-radius: var(--r2);
	}
	li:hover {
		background: var(--elev1);
	}
	.pic {
		width: 52px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.pic.round {
		border-radius: 50%;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.act {
		flex: none;
	}
</style>
