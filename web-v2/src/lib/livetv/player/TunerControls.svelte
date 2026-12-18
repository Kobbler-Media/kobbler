<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import Volume2 from '@lucide/svelte/icons/volume-2';
	import VolumeX from '@lucide/svelte/icons/volume-x';
	import Maximize from '@lucide/svelte/icons/maximize';
	import Minimize from '@lucide/svelte/icons/minimize';

	interface Props {
		playing: boolean;
		atLive: boolean;
		behind: string;
		canGoLive: boolean;
		canRestart: boolean;
		canSwitch: boolean;
		record: { recording: boolean; busy: boolean } | null;
		muted: boolean;
		panelOpen: boolean;
		fullscreen: boolean;
		canFullscreen: boolean;
		onToggle: () => void;
		onSeekBy: (s: number) => void;
		onLive: () => void;
		onRestart: () => void;
		onChannel: (delta: number) => void;
		onRecord: () => void;
		onMute: () => void;
		onPanel: () => void;
		onFullscreen: () => void;
	}

	let p: Props = $props();
</script>

<div class="bar">
	<button class="play" aria-label={p.playing ? 'Pause' : 'Play'} onclick={p.onToggle}>
		{#if p.playing}<Pause size={22} fill="currentColor" />{:else}<Play
				size={22}
				fill="currentColor"
			/>{/if}
	</button>
	<button
		class="icon-btn hide-phone"
		aria-label="Back 10 seconds"
		title="Back 10 seconds"
		onclick={() => p.onSeekBy(-10)}
	>
		<RotateCcw size={22} />
	</button>
	<button
		class="icon-btn hide-phone"
		aria-label="Forward 10 seconds"
		title="Forward 10 seconds"
		disabled={p.atLive}
		onclick={() => p.onSeekBy(10)}
	>
		<RotateCw size={22} />
	</button>
	<button
		class="live"
		class:at={p.atLive}
		disabled={p.atLive || !p.canGoLive}
		title={p.canGoLive ? undefined : 'A recording is using this tuner, so live is paused'}
		onclick={p.onLive}
	>
		<span class="dot" aria-hidden="true"></span>
		{p.atLive ? 'Live' : `Go live · ${p.behind}`}
	</button>
	{#if p.canRestart}
		<button class="btn btn-quiet btn-sm hide-phone" onclick={p.onRestart}>Start over</button>
	{/if}
	<div class="spacer"></div>
	{#if p.record}
		<button
			class="btn btn-sm rec"
			class:on={p.record.recording}
			aria-pressed={p.record.recording}
			disabled={p.record.busy || p.record.recording}
			aria-label={p.record.recording ? 'Recording' : 'Record'}
			title={p.record.recording ? 'Recording' : 'Record from when you tuned in'}
			onclick={p.onRecord}
		>
			<span class="rec-dot" aria-hidden="true"></span><span class="rec-text">
				{p.record.recording ? 'Recording' : 'Record'}
			</span>
		</button>
	{/if}
	{#if p.canSwitch}
		<button
			class="icon-btn"
			aria-label="Channel down"
			title="Channel down"
			onclick={() => p.onChannel(-1)}
		>
			<ChevronDown size={24} />
		</button>
		<button
			class="icon-btn"
			aria-label="Channel up"
			title="Channel up"
			onclick={() => p.onChannel(1)}
		>
			<ChevronUp size={24} />
		</button>
	{/if}
	<button
		class="icon-btn"
		class:active={p.panelOpen}
		aria-label="Channels"
		title="Channels"
		aria-expanded={p.panelOpen}
		onclick={p.onPanel}
	>
		<ListVideo size={22} />
	</button>
	<button
		class="icon-btn hide-phone"
		aria-label={p.muted ? 'Unmute' : 'Mute'}
		title={p.muted ? 'Unmute' : 'Mute'}
		onclick={p.onMute}
	>
		{#if p.muted}<VolumeX size={22} />{:else}<Volume2 size={22} />{/if}
	</button>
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
	.live {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 14px;
		margin-left: 6px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--text-hi) 14%, transparent);
		font-weight: 600;
		font-size: var(--fs-sm);
		white-space: nowrap;
	}
	.live:disabled {
		cursor: default;
	}
	.live:disabled:not(.at) {
		opacity: 0.6;
	}
	.live.at {
		background: transparent;
	}
	.dot,
	.rec-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--text-lo);
		flex: none;
	}
	.live.at .dot {
		background: var(--acc-live);
	}
	.spacer {
		flex: 1;
	}
	.rec {
		gap: 8px;
		margin-right: 4px;
		background: color-mix(in srgb, var(--text-hi) 14%, transparent);
	}
	.rec .rec-dot {
		background: var(--err);
	}
	.rec.on {
		color: var(--err);
	}
	.rec:disabled {
		opacity: 1;
		cursor: default;
	}
	.active {
		background: var(--action);
		color: var(--on-action);
	}
	.icon-btn.active:hover {
		background: var(--action);
	}
	@media (max-width: 700px) {
		.bar {
			gap: 0;
			flex-wrap: wrap;
		}
		.hide-phone,
		.rec-text {
			display: none;
		}
		.rec {
			width: 44px;
			padding: 0;
			justify-content: center;
		}
		.play {
			width: 44px;
			height: 44px;
		}
	}
</style>
