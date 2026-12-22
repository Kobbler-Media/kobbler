<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto, replaceState } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { LivetvChannel, LivetvRecording, LivetvSession } from '#lib/api/types.js';
	import { clock, minutesLabel } from '#lib/livetv/guide.js';
	import { watchChannelHref } from '#lib/livetv/links.js';
	import { canFullscreen, isFullscreen, toggleFullscreen } from '#lib/player/fullscreen.js';
	import { createIdle, type Idle } from '#lib/player/idle.js';
	import { keyAction } from '#lib/player/keys.js';
	import { prefs } from '#lib/player/prefs.svelte.js';
	import Scrubber from '#lib/player/Scrubber.svelte';
	import StatusOverlay from '#lib/player/StatusOverlay.svelte';
	import TopBar from '#lib/player/TopBar.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, on } from '#lib/state/events.svelte.js';
	import { toasts } from '@koblibs/ui';
	import ChannelPanel from './ChannelPanel.svelte';
	import { loadHls } from '#lib/player/loadHls.js';
	import { createLiveHls, type LiveHls } from './liveHls.js';
	import { playNative } from './nativeStream.js';
	import { loadLineup } from './loadTuner.js';
	import {
		behindLabel,
		channelLabel,
		clampSeek,
		LIVE_TOLERANCE_S,
		neighbour,
		programmeStartAt
	} from './timeshift.js';
	import TunerControls from './TunerControls.svelte';
	import { TunerSession } from './tunerSession.svelte.js';

	interface Props {
		channel: LivetvChannel;
		lineup: LivetvChannel[];
		backHref: string;
	}

	let { channel: first, lineup: firstLineup, backHref }: Props = $props();

	const tuner = new TunerSession({
		create: (id) =>
			api.createLivetvSession({ channel_id: id, capabilities: api.detectCapabilities() }),
		switchTo: api.switchLivetvSessionChannel,
		destroy: api.destroyLivetvSession,
		heartbeat: api.heartbeatLivetvSession,
		buffer: api.getLivetvSessionBuffer,
		record: api.recordLivetvSession,
		watchEvent: api.postLivetvWatchEvent,
		now: () => Date.now()
	});

	let channel = $state(untrack(() => first));
	let lineup = $state(untrack(() => firstLineup));
	let video = $state<HTMLVideoElement>();
	let hls: LiveHls | null = null;
	let stopNative: (() => void) | null = null;
	let picture = $state(false);
	let fatal = $state<string | null>(null);
	let playing = $state(false);
	let playhead = $state(0);
	let availableStart = $state(0);
	let liveEdge = $state(0);
	let panel = $state(false);
	let controls = $state(true);
	let fullscreen = $state(false);
	let fsSupported = $state(false);
	let now = $state(Date.now());
	let idle: Idle | null = null;

	const s = $derived(tuner.session);
	const programme = $derived(s?.now ?? null);
	const bufferStartMs = $derived(s ? Date.parse(s.buffer_start_time) : 0);
	const behind = $derived(Math.max(0, liveEdge - playhead));
	const atLive = $derived(behind < LIVE_TOLERANCE_S);
	const restartAt = $derived(
		programmeStartAt(programme?.start_time, bufferStartMs, availableStart)
	);
	const error = $derived(fatal ?? tuner.error);
	const span = $derived(Math.max(0, liveEdge - availableStart));
	const subtitle = $derived(
		programme
			? `${programme.title} · ${clock(programme.start_time)} to ${clock(programme.end_time)}`
			: null
	);
	const nextLine = $derived(
		s?.next ? `Next at ${clock(s.next.start_time)}: ${s.next.title}` : null
	);
	const leftLine = $derived(
		programme ? minutesLabel((Date.parse(programme.end_time) - now) / 60_000) + ' left' : null
	);

	async function attach(next: LivetvSession) {
		const el = video;
		if (!el) return;
		picture = false;
		fatal = null;
		stopNative?.();
		stopNative = null;
		playhead = availableStart = liveEdge = 0;
		if (next.playlist_url) {
			const Ctor = await loadHls();
			if (!video) return;
			if (Ctor.isSupported()) {
				hls ??= createLiveHls(Ctor, el, (m) => (fatal = m));
				hls.load(next.playlist_url);
				return;
			}
			if (el.canPlayType('application/vnd.apple.mpegurl')) {
				stopNative = playNative(el, next.playlist_url, (m) => (fatal = m));
				return;
			}
			fatal = 'This browser cannot play the tuner stream.';
		} else if (next.direct_url) {
			stopNative = playNative(el, next.direct_url, (m) => (fatal = m));
		} else {
			fatal = 'The tuner sent back no stream for this channel.';
		}
	}

	function sample() {
		const el = video;
		if (!el) return;
		const r = el.seekable;
		if (r.length > 0) {
			availableStart = r.start(0);
			liveEdge = Math.max(r.end(r.length - 1), availableStart);
		}
		playhead = el.currentTime;
	}

	function seekTo(t: number) {
		if (!video) return;
		const to = clampSeek(t, availableStart, liveEdge);
		video.currentTime = to;
		playhead = to;
		idle?.poke();
	}

	function goLive() {
		if (tuner.preempted) return;
		sample();
		seekTo(liveEdge);
		if (video?.paused) void video.play().catch(() => {});
	}

	function toggle() {
		if (!video) return;
		if (video.paused) void video.play().catch(() => {});
		else video.pause();
	}

	async function switchTo(target: LivetvChannel) {
		panel = false;
		try {
			const next = await tuner.switchTo(target.id);
			if (!next) return;
			channel = target;
			replaceState(watchChannelHref('tuner', target.id), {});
			await attach(next);
		} catch (e) {
			toasts.error(`Could not change to ${target.name}`, e);
		}
	}

	function step(delta: number) {
		const n = neighbour(lineup, channel.id, delta);
		if (n) void switchTo(n);
	}

	async function record() {
		try {
			const r = await tuner.record();
			toasts.show(
				`Recording ${r.title}. Everything since ${clock(s?.buffer_start_time ?? Date.now())} is already in it.`
			);
		} catch (e) {
			toasts.error('Could not start the recording', e);
		}
	}

	async function retry() {
		fatal = null;
		const next = await tuner.retune();
		if (next) await attach(next);
	}

	async function refreshLineup() {
		try {
			lineup = await loadLineup();
			const mine = lineup.find((c) => c.id === channel.id);
			if (mine?.now) tuner.setGuide(mine.now.now, mine.now.next);
		} catch {
			// The rail keeps the lineup it has.
		}
	}

	function onKey(e: KeyboardEvent) {
		idle?.poke();
		if (e.key === 'PageUp' || e.key === 'ChannelUp') return (e.preventDefault(), step(1));
		if (e.key === 'PageDown' || e.key === 'ChannelDown') return (e.preventDefault(), step(-1));
		if (e.key === 'g' && !e.ctrlKey && !e.metaKey && !e.altKey) return void (panel = !panel);
		const action = keyAction(e);
		if (!action) return;
		e.preventDefault();
		switch (action) {
			case 'toggle':
				return toggle();
			case 'back':
				return seekTo(playhead - 10);
			case 'forward':
				return seekTo(playhead + 10);
			case 'volumeUp':
				return prefs.setVolume(prefs.volume + 0.05);
			case 'volumeDown':
				return prefs.setVolume(prefs.volume - 0.05);
			case 'mute':
				prefs.muted = !prefs.muted;
				return;
			case 'fullscreen':
				return void toggleFs();
			case 'close':
				if (panel) panel = false;
				else void goto(backHref);
				return;
		}
	}

	async function toggleFs() {
		await toggleFullscreen(document, document.documentElement, (video ?? null) as never).catch(
			() => {}
		);
	}

	$effect(() => {
		if (!video) return;
		video.volume = prefs.volume;
		video.muted = prefs.muted;
	});

	$effect(() => {
		idle?.hold('paused', !playing);
		idle?.hold('panel', panel);
	});

	onMount(() => {
		idle = createIdle(3500, (v) => (controls = v));
		fsSupported = canFullscreen(document.documentElement, (video ?? null) as never);
		void tuner.open(channel.id).then((next) => next && attach(next));

		const tick = setInterval(() => {
			sample();
			now = Date.now();
			if (playing) tuner.played(0.5);
		}, 500);
		const beat = setInterval(() => void tuner.beat(playhead), 15_000);
		const poll = setInterval(() => void tuner.poll(), 10_000);
		const guide = setInterval(() => void refreshLineup(), 60_000);
		const onRecording = on('livetv_recording_updated', (d: unknown) => {
			const p = d as { recording_id?: string; status?: LivetvRecording['status'] } | null;
			if (p?.recording_id && p.status) tuner.recordingChanged(p.recording_id, p.status);
		});
		const onGuide = on('livetv_guide_synced', () => void refreshLineup());
		const bye = () => tuner.close();
		window.addEventListener('pagehide', bye);

		return () => {
			clearInterval(tick);
			clearInterval(beat);
			clearInterval(poll);
			clearInterval(guide);
			off('livetv_recording_updated', onRecording);
			off('livetv_guide_synced', onGuide);
			window.removeEventListener('pagehide', bye);
			idle?.stop();
			stopNative?.();
			hls?.destroy();
			hls = null;
			tuner.close();
		};
	});
</script>

<svelte:window onkeydown={onKey} />
<svelte:document
	onfullscreenchange={() => (fullscreen = isFullscreen(document, (video ?? null) as never))}
/>

<div
	class={['player', { idle: !controls, paneled: panel }]}
	onpointermove={() => idle?.poke()}
	role="application"
	aria-label="Live TV player"
>
	<!-- svelte-ignore a11y_autoplay -->
	<video
		bind:this={video}
		playsinline
		autoplay
		onplay={() => (playing = true)}
		onpause={() => (playing = false)}
		ontimeupdate={sample}
		onloadeddata={() => (picture = true)}
	></video>

	<!-- The picture itself; keyboard users have Space. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="surface"
		onpointerup={(e) => (e.pointerType === 'mouse' ? toggle() : idle?.poke())}
	></div>

	{#if tuner.preempted}
		<p class="notice" role="status">
			A recording is using this tuner. You can keep watching what is saved, but live is paused until
			a tuner frees up.
		</p>
	{/if}

	<div class={['chrome', { hidden: !controls }]}>
		<div class="scrim"></div>
		<TopBar
			title={channelLabel(channel)}
			{subtitle}
			{backHref}
			backLabel="Back to Live TV"
			onBack={() => {}}
			cast={null}
			onCast={() => {}}
			pip={false}
			onPip={null}
		/>

		<div
			class="bottom"
			onpointerenter={() => idle?.hold('hover', true)}
			onpointerleave={() => idle?.hold('hover', false)}
			role="group"
			aria-label="Playback controls"
		>
			<div class="programme">
				<p class="title">
					{programme?.title ?? channel.name}{#if leftLine}<span class="muted">
							{` · ${leftLine}`}
						</span>{/if}
				</p>
				{#if nextLine}<p class="muted">{nextLine}</p>{/if}
			</div>
			{#if span > 1}
				<Scrubber
					position={Math.max(0, playhead - availableStart)}
					duration={span}
					bufferedEnd={span}
					sections={[{ start: 0, end: span, left: 0, width: 100, title: null }]}
					segments={[]}
					thumbnailsUrl={s?.thumbnails_url ?? null}
					onSeek={(t) => seekTo(availableStart + t)}
					onActive={(a) => idle?.hold('scrub', a)}
				/>
			{/if}
			<TunerControls
				{playing}
				{atLive}
				behind={behindLabel(behind)}
				canGoLive={!tuner.preempted}
				canRestart={restartAt !== null && playhead - restartAt > LIVE_TOLERANCE_S}
				canSwitch={lineup.length > 1 && !tuner.switching}
				record={auth.canManage && s
					? { recording: !!tuner.recording, busy: tuner.recordBusy }
					: null}
				muted={prefs.muted}
				panelOpen={panel}
				{fullscreen}
				canFullscreen={fsSupported}
				onToggle={toggle}
				onSeekBy={(d) => seekTo(playhead + d)}
				onLive={goLive}
				onRestart={() => restartAt !== null && seekTo(restartAt)}
				onChannel={step}
				onRecord={record}
				onMute={() => (prefs.muted = !prefs.muted)}
				onPanel={() => (panel = !panel)}
				onFullscreen={toggleFs}
			/>
		</div>
	</div>

	<StatusOverlay
		art={null}
		starting={!picture}
		busy={(!picture || tuner.switching) && !error}
		note={tuner.switching ? 'Changing channel' : `Tuning ${channelLabel(channel)}`}
		{error}
		{backHref}
		onRetry={retry}
	/>

	{#if panel}
		<ChannelPanel
			channels={lineup}
			activeId={channel.id}
			{now}
			onPick={switchTo}
			onClose={() => (panel = false)}
		/>
	{/if}
</div>

<style>
	.player {
		position: fixed;
		inset: 0;
		background: black;
		color: var(--text-hi);
		overflow: hidden;
		user-select: none;
	}
	.player.idle {
		cursor: none;
	}
	video {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		background: black;
	}
	.surface {
		position: absolute;
		inset: 0;
	}
	.notice {
		position: absolute;
		top: 84px;
		left: 50%;
		transform: translateX(-50%);
		width: min(560px, calc(100% - 32px));
		padding: 12px 16px;
		border-radius: var(--r2);
		background: color-mix(in srgb, var(--bg) 85%, transparent);
		border: 1px solid var(--err);
		font-size: var(--fs-sm);
		z-index: 3;
	}
	.chrome {
		position: absolute;
		inset: 0;
		z-index: 2;
		pointer-events: none;
		transition: opacity 0.25s;
	}
	.chrome > :global(*) {
		pointer-events: auto;
	}
	.chrome.hidden {
		opacity: 0;
	}
	.chrome.hidden > :global(*) {
		pointer-events: none;
	}
	.chrome > .scrim {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: linear-gradient(
			180deg,
			rgba(0, 0, 0, 0.72) 0,
			transparent 22%,
			transparent 52%,
			rgba(0, 0, 0, 0.85) 100%
		);
	}
	.bottom {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		padding: 0 clamp(16px, 4vw, 48px) max(22px, env(safe-area-inset-bottom));
	}
	.programme {
		margin-bottom: 8px;
	}
	.title {
		font-size: var(--fs-lg);
		font-weight: 600;
	}
	.muted {
		color: var(--text-md);
		font-weight: 400;
		font-size: var(--fs-sm);
	}
	@media (min-width: 701px) {
		.paneled .bottom {
			right: min(380px, 100%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.chrome {
			transition: none;
		}
	}
</style>
