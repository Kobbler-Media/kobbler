<script lang="ts">
	import X from '@lucide/svelte/icons/x';
	import type { TvEpisode } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { episodeLabel } from '#lib/media/format.js';

	interface Props {
		episodes: TvEpisode[];
		currentId: string;
		hrefFor: (ep: TvEpisode) => string;
		onClose: () => void;
	}

	let { episodes, currentId, hrefFor, onClose }: Props = $props();
	const playable = $derived(episodes.filter((e) => e.is_in_library));
</script>

<aside class="panel" aria-label="Episodes">
	<header>
		<h2>Episodes</h2>
		<button class="icon-btn" aria-label="Close" onclick={onClose}><X size={20} /></button>
	</header>
	<ol>
		{#each playable as ep (ep.id)}
			<li>
				<a
					href={hrefFor(ep)}
					aria-current={ep.id === currentId ? 'true' : undefined}
					data-sveltekit-replacestate
				>
					<span class="still"><Art src={ep.still_url} ratio="16/9" seed={ep.id} /></span>
					<span class="text">
						<small>
							{episodeLabel(`E${ep.episode_identifier}`) ?? ep.episode_identifier}{ep.watched
								? ' · Watched'
								: ''}
						</small>
						<span>{ep.title ?? `Episode ${ep.episode_identifier}`}</span>
					</span>
				</a>
			</li>
		{/each}
	</ol>
</aside>

<style>
	.panel {
		position: absolute;
		top: 16px;
		right: 16px;
		bottom: 116px;
		width: min(400px, calc(100% - 32px));
		display: flex;
		flex-direction: column;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r4);
		box-shadow: var(--shadow-lift);
		z-index: 4;
		overflow: hidden;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 16px 12px 8px 24px;
	}
	h2 {
		font-size: var(--fs-lg);
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0 10px 12px;
		overflow-y: auto;
	}
	a {
		display: flex;
		gap: 12px;
		align-items: center;
		padding: 8px;
		border-radius: var(--r2);
	}
	a:hover {
		background: color-mix(in srgb, var(--text-hi) 7%, transparent);
	}
	a[aria-current='true'] {
		background: color-mix(in srgb, var(--action) 18%, transparent);
	}
	.still {
		width: 120px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
	}
	.text {
		display: grid;
		min-width: 0;
	}
	.text span {
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	small {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	@media (max-width: 700px) {
		.panel {
			top: auto;
			left: 0;
			right: 0;
			bottom: 0;
			width: 100%;
			max-height: 75%;
			border-radius: var(--r4) var(--r4) 0 0;
		}
	}
</style>
