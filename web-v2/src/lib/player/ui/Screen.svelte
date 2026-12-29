<script lang="ts">
	import { closeSound } from '../audioLevel.js';

	/** Where a player's video is, under everything the player draws. */
	let { video, away = false }: { video: HTMLVideoElement; away?: boolean } = $props();

	const hold = (v: HTMLVideoElement) => (box: HTMLElement) => {
		box.append(v);
		return () => {
			v.remove();
			closeSound(v);
		};
	};
</script>

<div class={{ away }} {@attach hold(video)}></div>

<style>
	div {
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: black;
	}
	.away {
		display: none;
	}
	div > :global(video) {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		background: black;
	}
	div > :global(video::cue) {
		font-family: var(--font);
		font-size: clamp(18px, 2.2vw, 32px);
		background: transparent;
		text-shadow:
			0 2px 6px rgba(0, 0, 0, 0.9),
			0 0 2px black;
	}
</style>
