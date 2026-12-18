<script lang="ts">
	import type { WatchProgress } from '#lib/api/types.js';
	import { episodeSubtitle } from './meta.js';
	import { formatClock } from './timeline.js';

	interface Props {
		offer: WatchProgress;
		countdown: number | null;
		onJump: () => void;
		onStay: () => void;
	}

	let { offer, countdown, onJump, onStay }: Props = $props();
	const where = $derived(
		offer.episode
			? episodeSubtitle(
					offer.episode.season_identifier,
					offer.episode.episode_identifier,
					offer.episode.title
				)
			: (offer.movie_title ?? null)
	);
</script>

<div class="handoff" role="alertdialog" aria-label="Continue from another device">
	<p>
		<strong>{offer.client_label ?? 'Another device'}</strong> got to {formatClock(
			offer.position_seconds
		)}{where ? ` in ${where}` : ''}.
	</p>
	<div class="actions">
		<button class="btn btn-primary btn-sm" onclick={onJump}>Continue from there</button>
		<button class="btn btn-ghost btn-sm" onclick={onStay}>
			Stay here{countdown !== null ? ` (${countdown})` : ''}
		</button>
	</div>
</div>

<style>
	.handoff {
		position: absolute;
		top: 84px;
		left: 50%;
		transform: translateX(-50%);
		width: min(520px, calc(100% - 32px));
		padding: 14px 16px;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
		box-shadow: var(--shadow-lift);
		z-index: 6;
	}
	.actions {
		display: flex;
		gap: 8px;
		margin-top: 10px;
	}
</style>
