<script lang="ts">
	import type { TitleScores } from '#lib/api/discover.js';

	/** Scores from elsewhere, beside TMDB's own. */
	let { scores }: { scores: TitleScores | null | undefined } = $props();
</script>

{#if scores?.imdb != null}
	<span aria-hidden="true">·</span>
	<span
		class="score"
		title={scores.imdb_votes ? `${scores.imdb_votes.toLocaleString('en-GB')} votes` : undefined}
	>
		<span class="from">IMDb</span>
		{scores.imdb.toFixed(1)}
	</span>
{/if}
{#if scores?.rotten_tomatoes != null}
	<span aria-hidden="true">·</span>
	<span class="score">
		<span class="from">Rotten Tomatoes</span>
		{scores.rotten_tomatoes}%
	</span>
{/if}

<style>
	.score {
		white-space: nowrap;
		font-weight: 650;
	}
	.from {
		font-weight: 400;
		color: var(--text-md);
	}
</style>
