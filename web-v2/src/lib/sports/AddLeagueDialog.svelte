<script lang="ts">
	import { goto } from '$app/navigation';
	import { Modal, toasts, errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { TvSearchResult } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { route } from '#lib/shell/link.js';
	import { joinMeta } from '#lib/media/format.js';

	let { onClose }: { onClose: () => void } = $props();

	let manual = $state(false);
	let query = $state('');
	let results = $state<TvSearchResult[] | null>(null);
	let searching = $state(false);
	let error = $state('');
	let busy = $state(false);
	let title = $state('');
	let network = $state('');
	let description = $state('');

	async function search(e: SubmitEvent) {
		e.preventDefault();
		if (!query.trim()) return;
		searching = true;
		error = '';
		try {
			results = await api.searchSportsLeagues(query.trim());
		} catch (err) {
			error = errorText(err, 'Search failed');
		} finally {
			searching = false;
		}
	}

	async function create(body: Parameters<typeof api.createSportsLeague>[0]) {
		busy = true;
		try {
			const { id } = await api.createSportsLeague(body);
			toasts.show(`Added ${body.title}. Seasons and events are loading.`);
			onClose();
			await goto(route('/sports/[id]', { id }));
		} catch (err) {
			toasts.error('Could not add that league', err);
		} finally {
			busy = false;
		}
	}

	function pick(r: TvSearchResult) {
		if (r.library_id) {
			onClose();
			void goto(route('/sports/[id]', { id: r.library_id }));
			return;
		}
		void create({
			title: r.title,
			year: r.year,
			description: r.description,
			poster_url: r.poster_url,
			backdrop_url: r.backdrop_url,
			identifiers: { ...(r.identifiers ?? {}), [r.provider]: r.external_id },
			genres: r.genres ?? [],
			network: r.network
		});
	}
</script>

<Modal title="Add a league" {onClose} width="720px" sheet>
	{#if !manual}
		<form class="search" onsubmit={search}>
			<input
				class="input"
				placeholder="Formula 1, Premier League, NBA"
				aria-label="League name"
				bind:value={query}
			/>
			<button class="btn btn-primary" disabled={searching || !query.trim()}>
				{searching ? 'Searching' : 'Search'}
			</button>
		</form>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
		{#if results && results.length === 0}
			<p class="muted">No leagues found. Try another name, or add it by hand.</p>
		{/if}
		{#if results?.length}
			<ul class="results">
				{#each results as r (r.provider + r.external_id)}
					<li>
						<button disabled={busy} onclick={() => pick(r)}>
							<span class="poster">
								<Art src={r.poster_url} alt="" ratio="2 / 3" seed={r.title} />
							</span>
							<span class="txt">
								<strong>{r.title}</strong>
								<span class="muted">
									{joinMeta(r.network, r.year, r.library_id ? 'Already in your library' : null)}
								</span>
								{#if r.description}<span class="desc">{r.description}</span>{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{:else}
		<form
			id="manual-league"
			class="manual"
			onsubmit={(e) => {
				e.preventDefault();
				if (title.trim())
					void create({
						title: title.trim(),
						network: network.trim() || null,
						description: description.trim() || null,
						genres: []
					});
			}}
		>
			<label><span>Name</span><input class="input" bind:value={title} /></label>
			<label><span>Broadcaster or network</span><input class="input" bind:value={network} /></label>
			<label>
				<span>Description</span><textarea class="input" bind:value={description}></textarea>
			</label>
		</form>
	{/if}
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={() => (manual = !manual)}>
			{manual ? 'Back to search' : 'Add by hand'}
		</button>
		{#if manual}<button
				class="btn btn-primary"
				form="manual-league"
				disabled={busy || !title.trim()}
			>
				Add league
			</button>{/if}
	{/snippet}
</Modal>

<style>
	.search {
		display: flex;
		gap: 8px;
		margin-bottom: 14px;
	}
	.results {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.results button {
		display: flex;
		gap: 14px;
		width: 100%;
		padding: 8px;
		border-radius: var(--r2);
		text-align: left;
	}
	.results button:hover {
		background: var(--elev2);
	}
	.poster {
		width: 64px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.txt {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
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
	.manual {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	label span {
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.err {
		color: var(--err);
	}
</style>
