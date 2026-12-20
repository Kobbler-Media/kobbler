<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import Volume1 from '@lucide/svelte/icons/volume-1';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import Captions from '@lucide/svelte/icons/captions';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import RectangleHorizontal from '@lucide/svelte/icons/rectangle-horizontal';
	import Settings from '@lucide/svelte/icons/settings';
	import Maximize from '@lucide/svelte/icons/maximize';
	import Minimize from '@lucide/svelte/icons/minimize';
	import type { Snippet } from 'svelte';

	interface Props {
		playing: boolean;
		live: boolean;
		volume: number;
		muted: boolean;
		quality: { label: string; title: string } | null;
		panel: string | null;
		aspectLabel: string;
		fullscreen: boolean;
		canFullscreen: boolean;
		hasNext: boolean;
		hasEpisodes: boolean;
		onToggle: () => void;
		onBack: () => void;
		onForward: () => void;
		onNext: () => void;
		onMute: () => void;
		onVolume: (v: number) => void;
		onPanel: (p: 'tracks' | 'episodes' | 'settings') => void;
		onAspect: () => void;
		onFullscreen: () => void;
		settings: Snippet;
		extra?: Snippet;
	}

	let p: Props = $props();
	const VolumeIcon = $derived(
		p.muted || p.volume === 0 ? VolumeX : p.volume < 0.5 ? Volume1 : Volume2
	);
</script>

<div class="bar">
	<button class="play" aria-label={p.playing ? 'Pause' : 'Play'} onclick={p.onToggle}>
		{#if p.playing}<Pause size={22} fill="currentColor" />{:else}<Play
				size={22}
				fill="currentColor"
			/>{/if}
	</button>
	{#if !p.live}
		<button
			class="icon-btn"
			aria-label="Back 10 seconds"
			title="Back 10 seconds"
			onclick={p.onBack}
		>
			<RotateCcw size={22} />
		</button>
		<button
			class="icon-btn"
			aria-label="Forward 10 seconds"
			title="Forward 10 seconds"
			onclick={p.onForward}
		>
			<RotateCw size={22} />
		</button>
	{/if}
	{#if p.hasNext}
		<button class="icon-btn" aria-label="Next episode" title="Next episode" onclick={p.onNext}>
			<SkipForward size={22} />
		</button>
	{/if}
	<div class="volume">
		<button
			class="icon-btn"
			aria-label={p.muted ? 'Unmute' : 'Mute'}
			title={p.muted ? 'Unmute' : 'Mute'}
			onclick={p.onMute}
		>
			<VolumeIcon size={22} />
		</button>
		<input
			type="range"
			min="0"
			max="1"
			step="0.05"
			aria-label="Volume"
			value={p.muted ? 0 : p.volume}
			style:--fill="{(p.muted ? 0 : p.volume) * 100}%"
			oninput={(e) => p.onVolume(Number(e.currentTarget.value))}
		/>
	</div>
	<div class="spacer"></div>
	{@render p.extra?.()}
	{#if p.quality}
		<span class="chip" title={p.quality.title}>{p.quality.label}</span>
	{/if}
	<button
		class="icon-btn"
		class:active={p.panel === 'tracks'}
		aria-label="Audio and subtitles"
		title="Audio and subtitles"
		aria-expanded={p.panel === 'tracks'}
		onclick={() => p.onPanel('tracks')}
	>
		<Captions size={22} />
	</button>
	{#if p.hasEpisodes}
		<button
			class="icon-btn"
			class:active={p.panel === 'episodes'}
			aria-label="Episodes"
			title="Episodes"
			aria-expanded={p.panel === 'episodes'}
			onclick={() => p.onPanel('episodes')}
		>
			<ListVideo size={22} />
		</button>
	{/if}
	<button
		class="icon-btn hide-phone"
		aria-label={p.aspectLabel}
		title={p.aspectLabel}
		onclick={p.onAspect}
	>
		<RectangleHorizontal size={22} />
	</button>
	<div class="anchor">
		<button
			class="icon-btn"
			class:active={p.panel === 'settings'}
			aria-label="Settings"
			title="Settings"
			aria-haspopup="menu"
			aria-expanded={p.panel === 'settings'}
			onclick={() => p.onPanel('settings')}
		>
			<Settings size={22} />
		</button>
		{#if p.panel === 'settings'}{@render p.settings()}{/if}
	</div>
	{#if p.canFullscreen}
		<button
			class="icon-btn"
			aria-label={p.fullscreen ? 'Exit full screen' : 'Full screen'}
			title={p.fullscreen ? 'Exit full screen' : 'Full screen'}
			onclick={p.onFullscreen}
		>
			{#if p.fullscreen}<Minimize size={22} />{:else}<Maximize size={22} />{/if}
		</button>
	{/if}
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 4px;
		margin-top: 10px;
	}
	.play {
		width: 52px;
		height: 52px;
		border-radius: 50%;
		background: var(--text-hi);
		color: var(--bg);
		display: grid;
		place-items: center;
		margin-right: 4px;
		flex: none;
	}
	.volume {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: 4px;
	}
	input[type='range'] {
		width: 90px;
		height: 24px;
		appearance: none;
		background: transparent;
		cursor: pointer;
	}
	input[type='range']::-webkit-slider-runnable-track {
		height: 4px;
		border-radius: 2px;
		background: linear-gradient(
			to right,
			var(--text-hi) var(--fill),
			color-mix(in srgb, var(--text-hi) 25%, transparent) var(--fill)
		);
	}
	input[type='range']::-moz-range-track {
		height: 4px;
		border-radius: 2px;
		background: linear-gradient(
			to right,
			var(--text-hi) var(--fill),
			color-mix(in srgb, var(--text-hi) 25%, transparent) var(--fill)
		);
	}
	input[type='range']::-webkit-slider-thumb {
		appearance: none;
		width: 12px;
		height: 12px;
		margin-top: -4px;
		border-radius: 50%;
		background: var(--text-hi);
	}
	input[type='range']::-moz-range-thumb {
		width: 12px;
		height: 12px;
		border: 0;
		border-radius: 50%;
		background: var(--text-hi);
	}
	.spacer {
		flex: 1;
	}
	.chip {
		height: 28px;
		padding: 0 10px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--text-hi) 12%, transparent);
		font-size: var(--fs-xs);
		display: inline-flex;
		align-items: center;
		margin-right: 6px;
		white-space: nowrap;
	}
	.active {
		background: var(--action);
		color: var(--on-action);
	}
	.icon-btn.active:hover {
		background: var(--action);
	}
	.anchor {
		position: relative;
	}
	@media (max-width: 700px) {
		.bar {
			gap: 0;
		}
		.volume input,
		.chip,
		.hide-phone {
			display: none;
		}
		.play {
			width: 44px;
			height: 44px;
		}
	}
</style>
