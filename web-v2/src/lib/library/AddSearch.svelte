<script lang="ts">
	import { goto } from '$app/navigation';
	import { getMetadataProviders, getVideoMetadataProviders } from '#lib/api/index.js';
	import { toasts } from '@koblibs/ui';
	import CandidateRow from './CandidateRow.svelte';
	import {
		addCandidate,
		candidateKey,
		searchProviders,
		type Candidate,
		type ProviderSearch
	} from './addFlows.js';
	import { ADD_KINDS, addKinds } from './searchPage.js';

	let {
		q,
		kind,
		provider,
		onchange
	}: {
		q: string;
		kind: string | null;
		provider: string | null;
		onchange: (patch: { kind?: string; provider?: string }) => void;
	} = $props();

	let providers = $state<{ value: string; label: string; domain: 'video' | 'book' }[]>([]);
	let result = $state<ProviderSearch | null>(null);
	let searching = $state(false);
	let adding = $state<string | null>(null);

	$effect(() => {
		Promise.all([getVideoMetadataProviders(), getMetadataProviders()])
			.then(([v, b]) => {
				providers = [
					...v
						.filter((p) => p.enabled)
						.map((p) => ({
							value: p.provider_type,
							label: p.display_name,
							domain: 'video' as const
						})),
					...b
						.filter((p) => p.enabled)
						.map((p) => ({
							value: p.provider_type,
							label: p.display_name,
							domain: 'book' as const
						}))
				];
			})
			.catch((e) => toasts.error('Could not load metadata providers', e));
	});

	const domain = $derived(providers.find((p) => p.value === provider)?.domain);
	const kinds = $derived(
		addKinds(kind).filter((k) => !domain || (domain === 'book') === (k === 'book'))
	);

	let gen = 0;
	$effect(() => {
		const query = q;
		const ks = kinds;
		const prov = provider ?? undefined;
		if (!query) {
			result = null;
			return;
		}
		const mine = ++gen;
		searching = true;
		searchProviders(query, ks, { provider: prov })
			.then((r) => {
				if (mine === gen) result = r;
			})
			.finally(() => {
				if (mine === gen) searching = false;
			});
	});

	async function add(c: Candidate) {
		adding = candidateKey(c);
		try {
			const href = await addCandidate(c);
			toasts.show(c.kind === 'book' ? `Added ${c.r.title} as wanted` : `Added ${c.r.title}`);
			await goto(href);
		} catch (e) {
			toasts.error(`Could not add ${c.r.title}`, e);
		} finally {
			adding = null;
		}
	}
</script>

<div class="bar">
	<div class="seg" role="group" aria-label="Kind">
		{#each ADD_KINDS as k (k.id)}
			<button
				class:on={(kind ?? 'all') === k.id}
				aria-pressed={(kind ?? 'all') === k.id}
				onclick={() => onchange({ kind: k.id === 'all' ? '' : k.id })}
			>
				{k.label}
			</button>
		{/each}
	</div>
	{#if providers.length > 1}
		<select
			class="select"
			aria-label="Provider"
			value={provider ?? ''}
			onchange={(e) => onchange({ provider: e.currentTarget.value })}
		>
			<option value="">All providers</option>
			{#each providers as p (p.value)}<option value={p.value}>{p.label}</option>{/each}
		</select>
	{/if}
</div>

{#if !q}
	<p class="empty">Type a title to find movies, shows and books to add.</p>
{:else if searching && !result}
	<p class="empty">Searching…</p>
{:else if result}
	{#each result.errors as e (e.kind)}
		<p class="err" role="alert">
			{e.kind === 'tv' ? 'TV' : e.kind === 'movie' ? 'Movie' : 'Book'} search failed: {e.message}
		</p>
	{/each}
	{#if result.results.length}
		<ul class="list">
			{#each result.results as c (candidateKey(c))}
				<CandidateRow {c} busy={adding === candidateKey(c)} onadd={add} />
			{/each}
		</ul>
	{:else if !result.errors.length}
		<p class="empty">No matches for "{q}" from your metadata providers.</p>
	{/if}
{/if}

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		align-items: center;
		margin-bottom: 16px;
	}
	.bar .select {
		width: auto;
	}
	.seg {
		display: flex;
		gap: 4px;
		padding: 4px;
		border-radius: var(--pill);
		background: var(--elev1);
	}
	.seg button {
		min-height: 40px;
		padding: 0 16px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--text-md);
	}
	.seg button.on {
		background: var(--elev3);
		color: var(--text-hi);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		max-width: 960px;
	}
	.err {
		color: var(--err);
		margin-bottom: 8px;
	}
</style>
