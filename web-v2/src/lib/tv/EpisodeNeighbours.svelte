<script lang="ts">
	import Art from '#lib/ui/Art.svelte';
	import { joinMeta } from '#lib/media/format.js';
	import type { EpisodePlace } from './episodes.js';
	import type { ShowKind } from './kind.js';

	let {
		kind,
		previous,
		next,
		fallbackArt
	}: {
		kind: ShowKind;
		previous: EpisodePlace | null;
		next: EpisodePlace | null;
		fallbackArt?: string | null;
	} = $props();
</script>

{#if previous || next}
	<nav aria-label="Other {kind.episode}s">
		{#each [{ label: 'Previous', to: previous }, { label: 'Next', to: next }] as n (n.label)}
			{#if n.to}
				<a href={kind.episodeHref(n.to.episode.id)}>
					<span class="still">
						<Art
							src={n.to.episode.still_url ?? fallbackArt}
							ratio="16 / 9"
							seed={kind.episodeName(n.to.episode)}
						/>
					</span>
					<span class="words">
						<span class="muted">
							{joinMeta(
								n.label,
								kind.number(n.to.episode)
									? kind.ref(n.to.season, n.to.episode)
									: kind.airs(n.to.episode)
							)}
						</span>
						<strong>{kind.episodeName(n.to.episode)}</strong>
					</span>
				</a>
			{/if}
		{/each}
	</nav>
{/if}

<style>
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
		margin-top: 28px;
	}
	a {
		display: flex;
		align-items: center;
		gap: 12px;
		flex: 0 1 380px;
		min-width: 0;
		padding: 8px;
		border-radius: var(--r3);
		background: var(--elev1);
	}
	a:hover {
		background: var(--elev2);
	}
	.still {
		flex: none;
		width: 112px;
		border-radius: var(--r2);
		overflow: hidden;
	}
	.words {
		min-width: 0;
		display: flex;
		flex-direction: column;
		font-size: var(--fs-sm);
	}
	strong {
		font-size: var(--fs-md);
	}
	.words > * {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	@media (max-width: 699px) {
		nav {
			flex-wrap: nowrap;
			gap: 8px;
			margin-top: 20px;
		}
		a {
			flex: 1 1 0;
		}
		.still {
			display: none;
		}
	}
</style>
