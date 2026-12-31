<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import type { TitleScores } from '#lib/api/discover.js';
	import { STARS } from '#lib/media/rating.js';
	import SourceMark, { type Source } from './SourceMark.svelte';
	import StarPicker from './StarPicker.svelte';

	/** What others made of a title, each beside the mark of whoever says so. Pressing them is how you
	 *  rate it yourself. */
	let {
		tmdb,
		community,
		votes,
		scores,
		mine,
		onrate,
		rating = $bindable(false)
	}: {
		tmdb?: number | null;
		/** A score out of ten with no mark of its own. */
		community?: number | null;
		votes?: number | null;
		scores?: TitleScores | null;
		mine?: number | null;
		onrate?: (stars: number | null) => void;
		/** The stars to pick from are out. */
		rating?: boolean;
	} = $props();

	let root = $state<HTMLElement>();
	const from = (n: number | null | undefined) =>
		n ? `${n.toLocaleString('en-GB')} votes` : undefined;

	const shown = $derived(
		(
			[
				{ source: null, score: community ? community.toFixed(1) : null, votes: from(votes) },
				// TMDB gives 0 to a title nobody has rated.
				{ source: 'tmdb', score: tmdb ? tmdb.toFixed(1) : null, votes: from(votes) },
				{
					source: 'imdb',
					score: scores?.imdb?.toFixed(1),
					votes: from(scores?.imdb_votes)
				},
				{
					source: 'rotten_tomatoes',
					score: scores?.rotten_tomatoes == null ? null : `${scores.rotten_tomatoes}%`,
					votes: undefined
				}
			] satisfies { source: Source | null; score?: string | null; votes?: string }[]
		).filter((s) => s.score)
	);
</script>

<svelte:window
	onpointerdown={(e) => {
		if (rating && !root?.contains(e.target as Node)) rating = false;
	}}
	onkeydown={(e) => {
		if (rating && e.key === 'Escape') rating = false;
	}}
/>

{#snippet marks()}
	{#each shown as s (s.source)}
		<span class="score" title={s.votes}>
			{#if s.source}<SourceMark source={s.source} />{:else}<Star size={15} />{/if}{s.score}
		</span>
	{/each}
{/snippet}

{#if onrate}
	<div class="rate" bind:this={root}>
		<button
			class="scores"
			title={mine ? 'Change your rating' : 'Rate it'}
			aria-expanded={rating}
			onclick={() => (rating = !rating)}
		>
			{@render marks()}
			{#if mine}
				<span class="score mine">
					<Star size={15} fill="currentColor" aria-hidden="true" />{mine}
					<span class="sr-only">of {STARS}, your rating</span>
				</span>
			{:else if !shown.length}
				<span class="score"><Star size={15} aria-hidden="true" />Rate</span>
			{:else}
				<span class="sr-only">Rate it</span>
			{/if}
		</button>
		{#if rating}
			<div class="picker">
				<StarPicker
					{mine}
					onrate={(n) => {
						onrate(n);
						rating = false;
					}}
				/>
			</div>
		{/if}
	</div>
{:else}
	{@render marks()}
{/if}

<style>
	.score {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
		font-weight: 650;
	}
	.rate {
		position: relative;
	}
	.scores {
		position: relative;
		display: flex;
		align-items: center;
		gap: inherit;
		column-gap: 12px;
		color: inherit;
		font-size: inherit;
	}
	/* Reaches past the line it sits in, for a finger. */
	.scores::after {
		content: '';
		position: absolute;
		inset: -12px -6px;
		border-radius: var(--r2);
	}
	.scores:hover {
		color: var(--action);
	}
	.mine {
		gap: 4px;
		color: var(--action);
	}
	.picker {
		position: absolute;
		top: calc(100% + 8px);
		left: -8px;
		z-index: var(--z-menu);
		padding: 4px 8px;
		border-radius: var(--pill);
		background: var(--bg);
		border: 1px solid var(--line);
		box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
		text-shadow: none;
	}
</style>
