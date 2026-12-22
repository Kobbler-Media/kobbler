<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import Check from '@lucide/svelte/icons/check';
	import Art from '#lib/ui/Art.svelte';
	import type { Candidate, Match } from './adapter.js';

	let {
		match,
		ticked,
		posterRatio,
		ontoggle,
		search,
		onpick
	}: {
		match: Match;
		ticked: boolean;
		posterRatio: string;
		ontoggle: () => void;
		search: (q: string) => Promise<Candidate[]>;
		onpick: (c: Candidate) => Promise<void>;
	} = $props();

	let changing = $state(false);
	let q = $state('');
	let results = $state<Candidate[] | null>(null);
	let busy = $state(false);
	let error = $state('');

	async function find(e?: SubmitEvent) {
		e?.preventDefault();
		if (!q.trim()) return;
		busy = true;
		error = '';
		try {
			results = await search(q.trim());
		} catch (err) {
			error = errorText(err, 'Search failed');
		} finally {
			busy = false;
		}
	}

	async function use(c: Candidate) {
		busy = true;
		try {
			await onpick(c);
			changing = false;
			results = null;
		} catch (err) {
			error = errorText(err, 'Could not load that match');
		} finally {
			busy = false;
		}
	}
</script>

<div class={['card', { on: ticked }]}>
	<button type="button" class="main" aria-pressed={ticked} onclick={ontoggle}>
		<span class="box" aria-hidden="true">
			{#if ticked}<Check size={14} strokeWidth={3} />{/if}
		</span>
		<span class="poster" style:aspect-ratio={posterRatio}>
			<Art src={match.art} ratio={posterRatio} seed={match.title} alt="" />
		</span>
		<span class="text">
			<span class="title">{match.title}</span>
			{#if match.meta}<span class="meta">{match.meta}</span>{/if}
			<span class="tags">
				<span class="prov">{match.label}</span>{#if match.byTitle}<span class="by">
						found by name
					</span>{/if}
			</span>
		</span>
	</button>
	<button
		type="button"
		class="btn btn-ghost btn-sm change"
		aria-expanded={changing}
		onclick={() => {
			changing = !changing;
			q ||= match.title;
			if (changing && !results) void find();
		}}
	>
		{changing ? 'Done' : 'Wrong one?'}
	</button>
	{#if changing}
		<form class="search" onsubmit={find}>
			<input class="input" bind:value={q} aria-label="Search {match.label}" />
			<button class="btn btn-quiet btn-sm" disabled={busy || !q.trim()}>
				{busy ? 'Searching…' : 'Search'}
			</button>
		</form>
		{#if error}<p class="err" role="alert">{error}</p>{/if}
		{#if results}
			{#if results.length === 0}<p class="muted small">
					Nothing on {match.label} by that name.
				</p>{/if}
			<ul class="cands">
				{#each results as c (c.id)}
					<li>
						<button type="button" class="cand" disabled={busy} onclick={() => use(c)}>
							<span class="poster mini" style:aspect-ratio={posterRatio}>
								<Art src={c.art} ratio={posterRatio} seed={c.title} alt="" />
							</span>
							<span class="text">
								<span class="title">{c.title}</span><span class="meta">{c.meta}</span>
							</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
</div>

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 8px;
		border-radius: var(--r3);
		border: 1.5px solid var(--line-soft);
	}
	.card.on {
		border-color: var(--action);
		background: var(--elev1);
	}
	.main {
		display: flex;
		gap: 12px;
		align-items: center;
		text-align: left;
		color: var(--text-hi);
		min-height: var(--hit);
	}
	.box {
		display: grid;
		place-items: center;
		flex: none;
		width: 22px;
		height: 22px;
		border-radius: var(--r1);
		border: 2px solid var(--text-lo);
		color: var(--on-action);
	}
	.on .box {
		background: var(--action);
		border-color: var(--action);
	}
	.poster {
		flex: none;
		width: 40px;
		border-radius: var(--r1);
		overflow: hidden;
		background: var(--elev2);
	}
	.poster.mini {
		width: 32px;
	}
	.text {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}
	.title {
		font-weight: 600;
		line-height: 1.3;
	}
	.meta {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.tags {
		display: flex;
		gap: 6px;
		align-items: center;
		flex-wrap: wrap;
	}
	.prov {
		height: 22px;
		padding: 0 8px;
		border-radius: var(--pill);
		background: var(--elev3);
		color: var(--text-md);
		font-size: var(--fs-xs);
		font-weight: 600;
		display: inline-flex;
		align-items: center;
	}
	.by {
		font-size: var(--fs-xs);
		color: var(--warn);
	}
	.change {
		align-self: flex-start;
		margin-left: 34px;
	}
	.search {
		display: flex;
		gap: 8px;
	}
	.search .input {
		flex: 1;
		min-width: 0;
	}
	.cands {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.cand {
		display: flex;
		gap: 10px;
		align-items: center;
		width: 100%;
		padding: 6px;
		border-radius: var(--r2);
		text-align: left;
		color: var(--text-hi);
	}
	.cand:hover {
		background: var(--elev2);
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
		margin: 0;
	}
	.small {
		font-size: var(--fs-sm);
		margin: 0;
	}
</style>
