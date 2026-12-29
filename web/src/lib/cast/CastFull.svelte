<script lang="ts">
	import Cast from '@lucide/svelte/icons/cast';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import { onMount } from 'svelte';
	import { BUTTON_ADS, offerAt } from '#lib/player/prompt.js';
	import Art from '#lib/ui/Art.svelte';
	import CastBar from './CastBar.svelte';
	import CastButtons from './CastButtons.svelte';
	import CastVolume from './CastVolume.svelte';
	import type { ReceiverTracks } from './messages.js';
	import type { Handed } from './remote.svelte.js';
	import { remote } from './remote.js';
	import { castState } from './state.svelte.js';

	let {
		now,
		phone,
		here,
		onhere
	}: { now: Handed; phone: boolean; here: string; onhere: () => void } = $props();

	const close = () => (remote.expanded = false);
	const tracks = $derived(castState.tracks);
	const offer = $derived.by(() => {
		const m = castState.media;
		if (!m || now.live) return null;
		const o = offerAt({
			position: m.currentTime,
			duration: m.duration || now.duration,
			ended: false,
			segments: now.segments,
			hasNext: false,
			film: now.film,
			ads: BUTTON_ADS
		});
		return o?.kind === 'skip' ? o : null;
	});
	const nameOf = (t: ReceiverTracks['subtitles'][number]) =>
		[t.title || t.languageName || t.language || 'Unknown', t.forced && 'forced']
			.filter(Boolean)
			.join(', ');
	const soundOf = (t: ReceiverTracks['audioTracks'][number]) =>
		[
			t.title || t.languageName || t.language || 'Unknown',
			t.channels && t.channels > 2 && 'surround'
		]
			.filter(Boolean)
			.join(', ');

	onMount(() => castState.askTracks());
	const focus = (el: HTMLElement) => el.focus({ preventScroll: true });
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') close();
	}}
/>

<div
	class={['full', { phone }]}
	data-theme="dark"
	role="dialog"
	aria-label="Playing on {castState.deviceName ?? 'another screen'}"
	tabindex="-1"
	{@attach focus}
>
	<header>
		<span><Cast size={18} />{castState.deviceName ?? 'Connecting'}</span>
		<button aria-label="Close" onclick={close}><ChevronDown size={24} /></button>
	</header>
	<div class="art"><Art src={now.art} alt="" ratio="16 / 9" seed={now.title} /></div>
	<h2>{now.title}</h2>
	{#if now.subtitle}<p>{now.subtitle}</p>{/if}
	{#if offer}
		<button class="worded skip" onclick={() => castState.seek(offer.to)}>
			<SkipForward size={18} />{offer.label}
		</button>
	{/if}
	<CastBar {now} />
	<div class="buttons"><CastButtons live={now.live} size={64} /></div>
	<CastVolume />
	{#if tracks?.subtitles.length}
		<label>
			Subtitles
			<select
				value={String(tracks.activeSubtitleId ?? '')}
				onchange={(e) =>
					castState.setSubtitle(e.currentTarget.value ? Number(e.currentTarget.value) : null)}
			>
				<option value="">Off</option>
				{#each tracks.subtitles as t (t.id)}<option value={String(t.id)}>{nameOf(t)}</option>{/each}
			</select>
		</label>
	{/if}
	{#if tracks && tracks.audioTracks.length > 1}
		<label>
			Sound
			<select
				value={String(tracks.activeAudioIndex ?? '')}
				onchange={(e) => castState.setAudio(Number(e.currentTarget.value))}
			>
				{#each tracks.audioTracks as t (t.streamIndex)}
					<option value={String(t.streamIndex)}>{soundOf(t)}</option>
				{/each}
			</select>
		</label>
	{/if}
	<button class="worded wide go" onclick={onhere}>{here}</button>
	<button class="worded wide" onclick={() => remote.stop()}>Stop casting</button>
</div>

<style>
	.full {
		position: fixed;
		right: 16px;
		bottom: calc(var(--tabs-h) + 84px);
		z-index: calc(var(--z-miniplayer) + 1);
		display: flex;
		flex-direction: column;
		width: 372px;
		max-height: calc(100dvh - var(--topbar-h) - 100px);
		padding: 8px 16px 16px;
		overflow-y: auto;
		border-radius: 18px;
		background: var(--elev2);
		color: var(--text-hi);
		box-shadow: var(--shadow-lift);
	}
	.full:focus {
		outline: none;
	}
	.phone {
		inset: 0;
		width: auto;
		max-height: none;
		padding: max(12px, env(safe-area-inset-top)) 24px max(20px, env(safe-area-inset-bottom));
		border-radius: 0;
		background: var(--bg);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 48px;
		color: var(--action);
		font-weight: 600;
	}
	header span {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	header button {
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		margin-right: -12px;
		border-radius: 50%;
		color: var(--text-hi);
	}
	.art {
		flex: none;
		overflow: hidden;
		border-radius: 12px;
	}
	@media (max-height: 520px) {
		.art {
			display: none;
		}
	}
	h2 {
		margin-top: 12px;
		font: 700 24px/1.15 var(--font-display);
	}
	p {
		color: var(--text-md);
	}
	.buttons {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 16px;
		margin: 4px 0;
	}
	label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 48px;
		color: var(--text-md);
	}
	select {
		min-width: 0;
		max-width: 60%;
		min-height: 44px;
		padding: 0 8px;
		border: 0;
		border-radius: 10px;
		background: rgb(255 255 255 / 0.1);
		color: var(--text-hi);
		font: 600 14.5px var(--font);
	}
	option {
		color: #1b1812;
	}
	.worded {
		display: inline-flex;
		flex: none;
		align-items: center;
		justify-content: center;
		gap: 9px;
		min-height: 48px;
		padding: 0 18px;
		border-radius: var(--pill);
		background: rgb(255 255 255 / 0.14);
		font-weight: 600;
	}
	.skip {
		align-self: center;
		margin: 6px 0;
	}
	.wide {
		width: 100%;
		margin-top: 8px;
	}
	.go {
		background: var(--action);
		color: var(--on-action);
	}
</style>
