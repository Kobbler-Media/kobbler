<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { untrack } from 'svelte';
	import type { PlaybackAudioTrack, PlaybackSubtitleTrack } from '#lib/api/types.js';
	import { audioLabel, distinct, subtitleLabel } from '../trackLabels.js';
	import { useLayout } from '../ui/layout.svelte.js';
	import Menu from '../ui/Menu.svelte';
	import Option from '../ui/Option.svelte';
	import Switch from '../ui/Switch.svelte';
	import { usedLast } from '../ui/thumb.js';

	let {
		audio,
		activeAudio,
		subtitles,
		activeSubtitle,
		delay,
		level,
		onaudio,
		onsubtitle,
		ondelay,
		onlevel,
		onfind
	}: {
		audio: PlaybackAudioTrack[];
		activeAudio: number | null;
		subtitles: PlaybackSubtitleTrack[];
		activeSubtitle: string | null;
		/** Null when subtitles cannot be moved. */
		delay: number | null;
		level: boolean;
		onaudio: (stream: number) => void;
		onsubtitle: (id: string | null) => void;
		ondelay: (seconds: number) => void;
		onlevel: (on: boolean) => void;
		onfind: (() => void) | null;
	} = $props();

	const layout = useLayout();
	const sounds = $derived(
		distinct(audio.map((a) => ({ id: String(a.stream_index), track: a, ...audioLabel(a) })))
	);
	const words = $derived(
		distinct(subtitles.map((s) => ({ id: s.track_id, track: s, ...subtitleLabel(s) })))
	);
	const soundOn = $derived(
		String(activeAudio ?? audio.find((a) => a.is_default)?.stream_index ?? '')
	);
	// Whatever was in use when the menu opened stays by the thumb until it closes.
	const opened = untrack(() => ({ sound: soundOn, words: activeSubtitle }));
	const soundList = $derived(layout.phone ? usedLast([...sounds].reverse(), opened.sound) : sounds);
	const wordList = $derived(layout.phone ? usedLast([...words].reverse(), opened.words) : words);

	const shift = (by: number) => ondelay(Math.round(((delay ?? 0) + by) * 10) / 10);
	const shown = $derived(`${(delay ?? 0) > 0 ? '+' : ''}${(delay ?? 0).toFixed(1)} s`);
</script>

{#snippet timing()}
	{#if activeSubtitle !== null && delay !== null}
		<div class="timing" role="group" aria-label="Subtitle timing">
			<span>Timing</span>
			<button class="ic" aria-label="Subtitles earlier" onclick={() => shift(-0.1)}>
				<Minus size={20} />
			</button>
			<output>{shown}</output>
			<button class="ic" aria-label="Subtitles later" onclick={() => shift(0.1)}>
				<Plus size={20} />
			</button>
		</div>
	{/if}
{/snippet}
{#snippet off()}
	<Option label="Off" on={activeSubtitle === null} onclick={() => onsubtitle(null)} />
{/snippet}
{#snippet tracks()}
	{#each wordList as s (s.id)}
		<Option
			label={s.name}
			detail={s.detail}
			on={s.id === activeSubtitle}
			onclick={() => onsubtitle(s.id)}
		/>
	{/each}
{/snippet}
{#snippet sound()}
	{#each soundList as a (a.id)}
		<Option
			label={a.name}
			detail={a.detail}
			on={a.id === soundOn}
			onclick={() => onaudio(a.track.stream_index)}
		/>
	{/each}
{/snippet}

<Menu id="sound" label="Subtitles and sound" width={560} phoneWidth={404}>
	{#if layout.phone}
		<div class="columns phone">
			<div class="sounds">
				<h3>Sound</h3>
				<Switch label="Even out volume" on={level} onclick={() => onlevel(!level)} />
				<div class="list" data-scrolls>{@render sound()}</div>
			</div>
			<div class="words">
				<div class="top">
					<h3>Subtitles</h3>
					{#if onfind}<button onclick={onfind}>Find more</button>{/if}
				</div>
				<div class="list" data-scrolls>{@render tracks()}</div>
				{@render timing()}
				{@render off()}
			</div>
		</div>
	{:else}
		<div class="columns">
			<div>
				<h3>Subtitles</h3>
				{@render off()}
				{@render tracks()}
				{#if onfind}<button class="find" onclick={onfind}>Find subtitles</button>{/if}
				{@render timing()}
			</div>
			<div>
				<h3>Sound</h3>
				{@render sound()}
				<Switch
					label="Even out volume"
					detail="Quiet talk up, loud bangs down"
					on={level}
					onclick={() => onlevel(!level)}
				/>
			</div>
		</div>
	{/if}
</Menu>

<style>
	.columns {
		display: grid;
		grid-template-columns: 1.25fr 1fr;
		gap: 0 10px;
	}
	.columns.phone {
		display: flex;
		gap: 8px;
		min-height: 0;
	}
	.sounds,
	.words {
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		min-width: 0;
		min-height: 0;
	}
	.sounds {
		flex: 1;
	}
	.words {
		flex: 0 0 212px;
	}
	.phone .list {
		position: relative;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: none;
	}
	.top {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: space-between;
	}
	.top button {
		min-height: 48px;
		padding: 0 10px;
		color: var(--action);
		font-weight: 600;
	}
	.find {
		width: 100%;
		min-height: 44px;
		padding: 4px 12px 4px 42px;
		border-radius: 10px;
		font-weight: 500;
		text-align: left;
	}
	.find:hover {
		background: rgb(255 255 255 / 0.1);
	}
	.timing {
		display: flex;
		flex: none;
		align-items: center;
		gap: 4px;
		padding: 2px 4px 2px 12px;
		color: var(--text-md);
		font-weight: 500;
		font-variant-numeric: tabular-nums;
	}
	.timing span {
		margin-right: auto;
	}
	.timing output {
		min-width: 46px;
		color: var(--text-hi);
		text-align: center;
	}
	.phone .timing {
		gap: 0;
		padding: 0 0 0 10px;
		font-size: 14px;
	}
	.ic {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
	}
	.phone .ic {
		width: 48px;
		height: 48px;
	}
	.ic:hover {
		background: rgb(255 255 255 / 0.1);
	}
</style>
