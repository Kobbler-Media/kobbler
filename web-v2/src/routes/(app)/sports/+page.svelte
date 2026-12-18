<script lang="ts">
	import { goto } from '$app/navigation';
	import Plus from '@lucide/svelte/icons/plus';
	import Search from '@lucide/svelte/icons/search';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import AddLeagueDialog from '#lib/sports/AddLeagueDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { link, route } from '#lib/shell/link.js';
	import { leagueTile } from '#lib/sports/sports.js';
	import { leagueUrlParams, letterJumpAvailable } from '#lib/sports/leagueList.js';
	import { AlphaBar, toasts } from '@koblibs/ui';
	import { getSportsLeagueFirstByLetter } from '#lib/api/index.js';

	let { data } = $props();
	const view = $derived(data.query);
	let query = $derived(view.q);
	let adding = $state(false);

	function go(patch: Record<string, string | number | undefined>) {
		void goto(link('/sports', leagueUrlParams(view, patch)), { reset: false });
	}

	async function jump(letter: string | null) {
		if (!letter) return go({ from: undefined, n: undefined });
		try {
			const first = await getSportsLeagueFirstByLetter(letter);
			if (!first) return toasts.show(`No leagues start with ${letter}`);
			go({ from: first.id, n: undefined });
		} catch (e) {
			toasts.error(`Could not jump to ${letter}`, e);
		}
	}
</script>

<svelte:head><title>Sports · kobbler</title></svelte:head>

<div class="page">
	<div class="page-head">
		<h1>Sports</h1>
		{#if auth.canManage}
			<button class="btn btn-primary btn-sm" onclick={() => (adding = true)}>
				<Plus size={18} /> Add a league
			</button>
		{/if}
	</div>

	<div class="tools">
		<form
			class="search"
			role="search"
			onsubmit={(e) => {
				e.preventDefault();
				go({ q: query.trim() || undefined, from: undefined, n: undefined });
			}}
		>
			<Search size={18} aria-hidden="true" />
			<input
				class="input"
				type="search"
				placeholder="Search leagues"
				aria-label="Search leagues"
				bind:value={query}
			/>
		</form>
		<div class="seg-bar" role="group" aria-label="Show">
			<button
				aria-pressed={!view.wanting}
				onclick={() => go({ show: undefined, from: undefined, n: undefined })}
			>
				All
			</button>
			<button
				aria-pressed={view.wanting}
				onclick={() => go({ show: 'wanting', from: undefined, n: undefined })}
			>
				Wanting
			</button>
		</div>
		<select
			class="select"
			aria-label="Sort"
			value={view.sort}
			onchange={(e) =>
				go({
					sort: e.currentTarget.value === 'created_at' ? 'recent' : undefined,
					from: undefined,
					n: undefined
				})}
		>
			<option value="title">A to Z</option>
			<option value="created_at">Recently added</option>
		</select>
	</div>

	{#if letterJumpAvailable(view) && data.letters.length > 1}
		<AlphaBar letters={data.letters} onjump={jump} />
	{/if}

	{#if data.leagues.length === 0}
		<div class="empty">
			<h2>{view.q || view.wanting ? 'No leagues match' : 'No leagues yet'}</h2>
			<p>
				{view.q || view.wanting
					? 'Clear the search or the filter.'
					: auth.canManage
						? 'Add a league and its seasons and events load in.'
						: 'An admin can add leagues to follow.'}
			</p>
		</div>
	{:else}
		<div class="grid">
			{#each data.leagues as l (l.id)}
				<PosterCard tile={leagueTile(l, route('/sports/[id]', { id: l.id }))} />
			{/each}
		</div>
		{#if data.more && view.limit < 200}
			<div class="more">
				<button class="btn btn-quiet" onclick={() => go({ n: view.limit + 60 })}>Show more</button>
			</div>
		{/if}
	{/if}
</div>

{#if adding}<AddLeagueDialog onClose={() => (adding = false)} />{/if}

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-bottom: 20px;
	}
	.tools .select {
		width: auto;
	}
	.search {
		position: relative;
		flex: 1 1 220px;
		max-width: 360px;
		display: flex;
		align-items: center;
	}
	.search :global(svg) {
		position: absolute;
		left: 12px;
		color: var(--text-lo);
		pointer-events: none;
	}
	.search .input {
		padding-left: 38px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(clamp(128px, 11vw, 190px), 1fr));
		gap: 20px 16px;
		--card-w: 100%;
	}
	.more {
		display: flex;
		justify-content: center;
		margin-top: 24px;
	}
	.empty h2 {
		color: var(--text-hi);
		margin-bottom: 8px;
	}
</style>
