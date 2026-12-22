<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import Search from '@lucide/svelte/icons/search';
	import X from '@lucide/svelte/icons/x';
	import type { PlaybackAudioTrack, PlaybackSubtitleTrack } from '#lib/api/types.js';
	import { audioLabel, subtitleLabel } from './trackLabels.js';

	interface Props {
		audio: PlaybackAudioTrack[];
		activeAudio: number | null;
		subtitles: PlaybackSubtitleTrack[];
		activeSubtitle: string | null;
		delay: number;
		/** Set when the viewer may fetch more subtitles for this title. */
		search: { mediaType: 'movie' | 'episode'; mediaId: string; sessionId: string } | null;
		onAudio: (streamIndex: number) => void;
		onSubtitle: (trackId: string | null) => void;
		onDelay: (seconds: number) => void;
		onDownloaded: (track: PlaybackSubtitleTrack) => void;
		onClose: () => void;
	}

	let {
		audio,
		activeAudio,
		subtitles,
		activeSubtitle,
		delay,
		search,
		onAudio,
		onSubtitle,
		onDelay,
		onDownloaded,
		onClose
	}: Props = $props();

	let searching = $state(false);
	const step = (d: number) => onDelay(Math.round((delay + d) * 10) / 10);
</script>

<aside class="panel" aria-label="Audio and subtitles">
	<header>
		<h2>Audio &amp; subtitles</h2>
		<button class="icon-btn" aria-label="Close" onclick={onClose}><X size={20} /></button>
	</header>
	<div class="body">
		{#if audio.length > 0}
			<h3>Audio</h3>
			<ul role="listbox" aria-label="Audio track">
				{#each audio as a (a.stream_index)}
					{const l = $derived(audioLabel(a))}
					<li>
						<button
							role="option"
							aria-selected={a.stream_index === activeAudio}
							onclick={() => onAudio(a.stream_index)}
						>
							<span class="tick">
								{#if a.stream_index === activeAudio}<Check size={16} />{/if}
							</span>
							<span class="label"><span>{l.name}</span><small>{l.detail}</small></span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		<h3>Subtitles</h3>
		<ul role="listbox" aria-label="Subtitles">
			<li>
				<button
					role="option"
					aria-selected={activeSubtitle === null}
					onclick={() => onSubtitle(null)}
				>
					<span class="tick">
						{#if activeSubtitle === null}<Check size={16} />{/if}
					</span>
					<span class="label"><span>Off</span></span>
				</button>
			</li>
			{#each subtitles as s (s.track_id)}
				{const l = $derived(subtitleLabel(s))}
				<li>
					<button
						role="option"
						aria-selected={s.track_id === activeSubtitle}
						onclick={() => onSubtitle(s.track_id)}
					>
						<span class="tick">
							{#if s.track_id === activeSubtitle}<Check size={16} />{/if}
						</span>
						<span class="label"><span>{l.name}</span><small>{l.detail}</small></span>
					</button>
				</li>
			{/each}
		</ul>
		{#if search}
			<button class="find" aria-expanded={searching} onclick={() => (searching = !searching)}>
				<Search size={18} /> Find more subtitles
			</button>
			{#if searching}
				{#await import('./SubtitleSearch.svelte') then { default: SubtitleSearch }}<SubtitleSearch
						{...search}
						onDownloaded={(t) => {
							searching = false;
							onDownloaded(t);
						}}
					/>{/await}
			{/if}
		{/if}
	</div>
	<footer>
		<span>Subtitle offset</span>
		<div class="stepper">
			<button class="icon-btn" aria-label="Show subtitles earlier" onclick={() => step(-0.1)}>
				<Minus size={16} />
			</button>
			<output aria-live="polite">{delay > 0 ? '+' : ''}{delay.toFixed(1)} s</output>
			<button class="icon-btn" aria-label="Show subtitles later" onclick={() => step(0.1)}>
				<Plus size={16} />
			</button>
		</div>
	</footer>
</aside>

<style>
	.panel {
		position: absolute;
		top: 16px;
		right: 16px;
		bottom: 116px;
		width: min(380px, calc(100% - 32px));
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
	h3 {
		font-family: var(--font);
		font-size: var(--fs-xs);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-lo);
		padding: 16px 24px 6px;
	}
	.body {
		flex: 1;
		overflow-y: auto;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0 10px;
	}
	li button,
	.find {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: var(--hit);
		padding: 6px 14px;
		border-radius: var(--r2);
		text-align: left;
	}
	li button:hover {
		background: color-mix(in srgb, var(--text-hi) 7%, transparent);
	}
	li button[aria-selected='true'] {
		background: color-mix(in srgb, var(--action) 18%, transparent);
	}
	.tick {
		width: 18px;
		color: var(--action);
		display: grid;
		place-items: center;
	}
	.label {
		display: grid;
		min-width: 0;
	}
	.label span {
		font-weight: 500;
	}
	small {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.find {
		margin: 4px 10px 8px;
		width: calc(100% - 20px);
		color: var(--action);
		font-weight: 600;
	}
	.find:hover {
		background: color-mix(in srgb, var(--action) 10%, transparent);
	}
	footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px 16px 12px 24px;
		border-top: 1px solid var(--line-soft);
		color: var(--text-md);
	}
	.stepper {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.stepper .icon-btn {
		background: var(--elev2);
	}
	output {
		min-width: 56px;
		text-align: center;
		color: var(--text-hi);
		font-variant-numeric: tabular-nums;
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
