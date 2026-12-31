<script lang="ts">
	import type { TitleScores } from '#lib/api/discover.js';
	import SourceMark, { type Source } from './SourceMark.svelte';

	/** What others made of a title, each beside the mark of whoever says so. */
	let {
		tmdb,
		votes,
		scores
	}: {
		tmdb?: number | null;
		votes?: number | null;
		scores?: TitleScores | null;
	} = $props();

	const from = (n: number | null | undefined) =>
		n ? `${n.toLocaleString('en-GB')} votes` : undefined;

	const shown = $derived(
		(
			[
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
			] satisfies { source: Source; score?: string | null; votes?: string }[]
		).filter((s) => s.score)
	);
</script>

{#each shown as s (s.source)}
	<span class="score" title={s.votes}><SourceMark source={s.source} />{s.score}</span>
{/each}

<style>
	.score {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		white-space: nowrap;
		font-weight: 650;
	}
</style>
