<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import type { NextEpisodeInfo } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { episodeSubtitle } from './meta.js';

	interface Props {
		next: NextEpisodeInfo;
		href: string;
		/** Seconds until it starts on its own; null while the current one still plays. */
		countdown: number | null;
		onDismiss: () => void;
	}

	let { next, href, countdown, onDismiss }: Props = $props();
</script>

<section class="upnext" aria-label="Up next">
	<span class="still"><Art src={next.still_url} ratio="16/9" seed={next.episode_id} /></span>
	<div class="text">
		<small>{countdown !== null ? `Up next in ${countdown}` : 'Up next'}</small>
		<strong>{next.show_title}</strong>
		<span>{episodeSubtitle(next.season_identifier, next.episode_identifier, next.title)}</span>
		<div class="actions">
			<a class="btn btn-primary btn-sm" {href} data-sveltekit-replacestate>
				<Play size={16} fill="currentColor" /> Play now
			</a>
			<button class="btn btn-ghost btn-sm" onclick={onDismiss}>Hide</button>
		</div>
	</div>
</section>

<style>
	.upnext {
		position: absolute;
		right: clamp(20px, 4vw, 48px);
		bottom: 132px;
		display: flex;
		gap: 14px;
		width: min(440px, calc(100% - 40px));
		padding: 12px;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
		box-shadow: var(--shadow-lift);
		z-index: 3;
	}
	.still {
		width: 160px;
		flex: none;
		border-radius: var(--r1);
		overflow: hidden;
		align-self: center;
	}
	.text {
		display: grid;
		gap: 2px;
		min-width: 0;
	}
	small {
		color: var(--action);
		font-size: var(--fs-xs);
		font-weight: 600;
	}
	strong,
	span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	span {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.actions {
		display: flex;
		gap: 8px;
		margin-top: 6px;
	}
	@media (max-width: 700px) {
		.still {
			display: none;
		}
	}
</style>
