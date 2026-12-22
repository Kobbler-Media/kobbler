<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto, afterNavigate, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { asset } from '$app/paths';
	import * as api from '#lib/api/index.js';
	import type {
		NextEpisodeInfo,
		PlaybackSubtitleTrack,
		SkipSegment,
		TvEpisode,
		WatchProgress
	} from '#lib/api/types.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { toasts } from '@koblibs/ui';
	import { off, on, offReconnect, onReconnect } from '#lib/state/events.svelte.js';
	import { castState } from '#lib/cast/state.svelte.js';
	import { route } from '#lib/shell/link.js';
	import { AudioLeveller } from './audioLevel.js';
	import { castTo, releaseCastToken } from './castBridge.js';
	import { cueLayout } from './cueLayout.js';
	import { DOUBLE_TAP_MS, isSeekTap, tapZone, type Tap, type TapZone } from './doubleTap.js';
	import { PlayerEngine } from './engine.svelte.js';
	import { canFullscreen, isFullscreen, toggleFullscreen } from './fullscreen.js';
	import { judgeHandoff, STAY_SECONDS } from './handoff.js';
	import { createIdle, type Idle } from './idle.js';
	import { keyAction } from './keys.js';
	import { activeTrackLoudness } from './loudness.js';
	import type { PlayMeta } from './meta.js';
	import { engineDeps } from './open.js';
	import {
		cropArea,
		cuePlacement,
		frameStyle,
		resolveFit,
		sessionPicture,
		videoFrameRect
	} from './pictureCrop.js';
	import { ASPECT_LABELS, prefs } from './prefs.svelte.js';
	import { createProgressReporter, type ProgressReporter } from './progress.js';
	import { qualityChip } from './quality.js';
	import {
		isLiveKind,
		progressTarget,
		resumeHref,
		startPosition,
		type PlayRequest
	} from './request.js';
	import { creditsSkipTarget, isVisibleSkipSegment, SEGMENT_LABELS } from './segments.js';
	import { SubtitleRenderer } from './subtitles.js';
	import { sections } from './timeline.js';
	import ControlBar from './ControlBar.svelte';
	import EpisodesPanel from './EpisodesPanel.svelte';
	import HandoffPrompt from './HandoffPrompt.svelte';
	import Scrubber from './Scrubber.svelte';
	import SettingsMenu from './SettingsMenu.svelte';
	import StatusOverlay from './StatusOverlay.svelte';
	import TopBar from './TopBar.svelte';
	import TrackPanel from './TrackPanel.svelte';
	import UpNext from './UpNext.svelte';
	import IptvRecord from '#lib/livetv/player/IptvRecord.svelte';
	import { bindStream } from './stream/bind.svelte.js';
	import { streamSource } from './stream/create.js';
	import StreamMenu from './stream/StreamMenu.svelte';
	import StreamStatus from './stream/StreamStatus.svelte';
	import { replaceTypes, skipTarget } from './skips/target.js';

	interface Props {
		req: PlayRequest;
		meta: PlayMeta;
		backHref: string;
		backLabel: string;
	}

	let { req, meta, backHref, backLabel }: Props = $props();

	// One engine per title: the page re-keys this component on navigation.
	const stream = untrack(() => streamSource(meta.stream));
	const engine = untrack(() => new PlayerEngine(engineDeps(req, stream)));
	const live = untrack(() => isLiveKind(req));
	const target = untrack(() => progressTarget(req));
	const start = untrack(() => startPosition(req, meta.saved));
	const UP_NEXT_LEAD_S = 40;
	const UP_NEXT_COUNTDOWN_S = 8;

	let video = $state<HTMLVideoElement>();
	let width = $state(0);
	let height = $state(0);
	let controls = $state(true);
	let panel = $state<'tracks' | 'episodes' | 'settings' | 'skips' | null>(null);
	let skipDraft = $state<SkipSegment[] | null>(null);
	let activeSub = $state<string | null>(null);
	let lastSub: string | null = null;
	let subDelay = $state(0);
	let fullscreen = $state(false);
	let pip = $state(false);
	let pipSupported = $state(false);
	let fsSupported = $state(true);
	let dismissedSkip = $state<SkipSegment | null>(null);
	let next = $state<NextEpisodeInfo | null>(null);
	let upNextHidden = $state(false);
	let countdown = $state<number | null>(null);
	let episodes = $state<TvEpisode[]>([]);
	let offer = $state<WatchProgress | null>(null);
	let stayCountdown = $state<number | null>(null);
	let casting = $state(false);
	let castToken: string | null = null;
	let cameFromApp = false;

	// Created on mount; reactive so the effects below re-run once they exist.
	let subs = $state.raw<SubtitleRenderer | null>(null);
	let progress = $state.raw<ProgressReporter | null>(null);
	let idle = $state.raw<Idle | null>(null);
	const leveller = new AudioLeveller();
	let handoffScope: string | null = null;
	let handoffSince = 0;
	let tickers = new Set<ReturnType<typeof setInterval>>();

	afterNavigate(({ from }) => {
		if (from) cameFromApp = true;
	});

	/** The library title; a Discover stream has none until its first resolve adds it. */
	const mediaId = $derived(stream ? stream.mediaId : req.id);
	const session = $derived(engine.session);
	const position = $derived(
		casting && castState.media ? castState.media.currentTime : engine.position
	);
	const duration = $derived(
		casting && castState.media?.duration ? castState.media.duration : engine.duration
	);
	const chapterSections = $derived(sections(session?.chapters, duration));
	const segments = $derived(session?.skip_segments ?? []);
	const activeSkip = $derived(
		live || casting
			? null
			: (segments.find(
					(s) =>
						s.segment_type !== 'post_credits_scene' &&
						position >= s.start_seconds &&
						position < s.end_seconds - 1
				) ?? null)
	);
	const showSkip = $derived(activeSkip !== null && activeSkip !== dismissedSkip);
	const quality = $derived(session ? qualityChip(session.method, engine.videoHeight, live) : null);
	// A stream carries on into episodes that have no file either.
	const nextPlayable = $derived(!!next && (!!next.file_id || !!stream));
	const nextHref = $derived(
		next && nextPlayable
			? route(
					'/play/[kind]/[id]',
					{ kind: req.kind, id: next.episode_id },
					next.file_id ? { from: 0 } : { from: 0, debrid: 1 }
				)
			: null
	);
	const showUpNext = $derived(
		nextPlayable &&
			!upNextHidden &&
			!casting &&
			duration > 0 &&
			(engine.ended || duration - position <= UP_NEXT_LEAD_S)
	);
	const skipEdit = $derived(
		session && auth.canManage && !stream && !live && !casting ? skipTarget(session, req, api) : null
	);
	const canSearchSubs = $derived(
		!!target && !!mediaId && !!session && engine.managed && !auth.isKids
	);
	const keep = stream
		? bindStream(stream, engine, {
				req: untrack(() => req),
				canKeep: auth.canManage,
				next: () => next,
				fraction: () => (duration > 0 ? position / duration : 0)
			})
		: null;
	const streamOpening = $derived(
		!!stream && (engine.phase === 'opening' || engine.phase === 'idle')
	);

	async function badCopy() {
		panel = null;
		try {
			if (await stream?.reportBad()) await engine.retry();
		} catch (e) {
			toasts.error('Could not report that copy', e);
		}
	}

	const crop = $derived(
		prefs.trimBars && session
			? cropArea(
					sessionPicture(session, null),
					session.subtitles.find((s) => s.track_id === activeSub)?.format
				)
			: null
	);
	const fit = $derived(
		resolveFit(
			prefs.aspect,
			engine.videoWidth * (crop?.width ?? 1),
			engine.videoHeight * (crop?.height ?? 1),
			width,
			height
		)
	);
	const frame = $derived(
		crop ? videoFrameRect(fit, engine.videoWidth, engine.videoHeight, width, height, crop) : null
	);
	const cues = $derived(
		cueLayout(
			frame ? cuePlacement(frame, width, height) : null,
			controls,
			panel === 'tracks' || panel === 'episodes'
		)
	);

	$effect(() => {
		const p = cues;
		subs?.setPlacement(p);
	});
	$effect(() => {
		const offset = engine.seekOffset;
		subs?.setStreamOffset(offset);
	});
	$effect(() => {
		const delay = subDelay;
		subs?.setDelay(delay);
	});
	$effect(() => engine.setRate(prefs.rate));
	$effect(() => {
		if (!video) return;
		video.volume = prefs.volume;
		video.muted = prefs.muted;
	});
	$effect(() => {
		const s = engine.session;
		if (s && video)
			leveller.apply(video, activeTrackLoudness(s.audio_tracks, engine.activeAudio), prefs.level);
	});
	$effect(() => {
		const held = !engine.playing || engine.phase !== 'ready' || !!engine.error;
		idle?.hold('paused', held);
	});
	$effect(() => {
		const open = panel !== null;
		idle?.hold('panel', open);
	});

	$effect(() => {
		const id = mediaId;
		if (target !== 'episode' || !id) return;
		untrack(
			() =>
				void api
					.getNextEpisode(id)
					.then((n) => (next = n))
					.catch(() => {})
		);
	});

	// Progress is saved from here on, so a reload or a sign-in round trip should resume, not reopen at ?from.
	$effect(() => {
		if (!engine.playing || !target) return;
		untrack(() => {
			const href = resumeHref(location.href);
			if (href) replaceState(href, page.state);
		});
	});

	// A rebuilt pipeline (new session, track switch, recovery) needs its subtitles again.
	$effect(() => {
		void engine.generation;
		const s = engine.session;
		untrack(() => {
			if (!s) return;
			const current = s.subtitles.find((t) => t.track_id === activeSub);
			if (activeSub === null && lastSub === null && !subsChosen) {
				activeSub =
					s.subtitles.find((t) => t.is_default && t.format !== 'burn_in')?.track_id ?? null;
			} else if (!current && activeSub !== null) {
				activeSub = null;
			}
			void showSub(s.subtitles.find((t) => t.track_id === activeSub) ?? null);
		});
	});
	let subsChosen = false;

	async function showSub(track: PlaybackSubtitleTrack | null) {
		try {
			await subs?.select(track && !track.requires_transcode ? track : null);
		} catch (e) {
			toasts.error('Could not load those subtitles', e);
		}
	}

	async function selectSub(id: string | null) {
		const s = engine.session;
		if (!s) return;
		subsChosen = true;
		const track = id ? (s.subtitles.find((t) => t.track_id === id) ?? null) : null;
		const current = s.subtitles.find((t) => t.track_id === activeSub);
		if (activeSub) lastSub = activeSub;
		activeSub = id;
		// Picture subtitles are burned in by the server: that is a transcode restart.
		if (track?.requires_transcode || current?.requires_transcode) {
			await engine.switchAudio(null, track?.requires_transcode ? track.stream_index : -1);
			return;
		}
		await showSub(track);
	}

	function toggleSubs() {
		const s = engine.session;
		if (!s) return;
		if (activeSub) void selectSub(null);
		else
			void selectSub(lastSub ?? s.subtitles.find((t) => t.format !== 'burn_in')?.track_id ?? null);
	}

	function onDownloaded(track: PlaybackSubtitleTrack) {
		const s = engine.session;
		if (!s) return;
		s.subtitles = [...s.subtitles, track];
		void selectSub(track.track_id);
	}

	function seekBy(d: number) {
		void engine.seek(Math.max(0, position + d));
	}

	function skip() {
		const seg = activeSkip;
		if (!seg) return;
		dismissedSkip = seg;
		if (seg.segment_type !== 'credits') {
			void engine.seek(seg.end_seconds);
			return;
		}
		const to = creditsSkipTarget(seg, segments, duration);
		if (to !== 'end') void engine.seek(to);
		else if (nextHref) void goto(nextHref, { replace: true });
		else leave();
	}

	function leave() {
		if (cameFromApp) history.back();
		else void goto(backHref, { replace: true });
	}

	function onBack(e: MouseEvent) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		leave();
	}

	function togglePanel(p: 'tracks' | 'episodes' | 'settings') {
		panel = panel === p ? null : p;
	}

	async function toggleFs() {
		try {
			await toggleFullscreen(document, document.documentElement, (video ?? null) as never);
		} catch (e) {
			toasts.error('Full screen is not available here', e);
		}
	}

	async function togglePip() {
		if (!video) return;
		try {
			if (document.pictureInPictureElement) await document.exitPictureInPicture();
			else await video.requestPictureInPicture();
		} catch (e) {
			toasts.error('Picture in picture is not available here', e);
		}
	}

	async function toggleCast() {
		if (castState.connected) castState.end();
		else await castState.request();
	}

	function ticker(fn: () => void) {
		const t = setInterval(fn, 1000);
		tickers.add(t);
		return () => {
			clearInterval(t);
			tickers.delete(t);
		};
	}

	// The last few seconds of a show roll straight into the next episode.
	let stopCountdown: (() => void) | null = null;
	$effect(() => {
		const ended = engine.ended;
		untrack(() => {
			if (!ended) return;
			if (nextHref && !upNextHidden) {
				countdown = UP_NEXT_COUNTDOWN_S;
				stopCountdown = ticker(() => {
					countdown = (countdown ?? 1) - 1;
					if (countdown <= 0) {
						stopCountdown?.();
						void goto(nextHref, { replace: true });
					}
				});
			} else if (!nextHref) {
				leave();
			}
		});
	});

	function hideUpNext() {
		upNextHidden = true;
		countdown = null;
		stopCountdown?.();
	}

	// Cross-device handoff (crates/app/src/watch_handoff.rs): paused here and carried on
	// elsewhere, offer to follow rather than save a stale position over it.
	function considerHandoff(p: WatchProgress) {
		if (casting || offer) return;
		const verdict = judgeHandoff(p, {
			scopeId: handoffScope,
			clientId: api.playbackClientId(),
			since: handoffSince,
			playing: engine.playing,
			mediaId: req.id,
			position
		});
		if (verdict === 'absorb') handoffSince = Date.parse(p.saved_at);
		if (verdict !== 'offer') return;
		offer = p;
		progress?.suspend(true);
	}

	async function syncHandoff(baseline: boolean) {
		if (!target) return;
		try {
			const r = await api.getPlaybackHandoff(target, req.id);
			handoffScope = r.scope_id;
			if (!r.latest) return;
			if (baseline) handoffSince = Math.max(handoffSince, Date.parse(r.latest.saved_at));
			else considerHandoff(r.latest);
		} catch {
			// Advisory: without it this player simply never offers.
		}
	}

	let stopStay: (() => void) | null = null;
	function closeOffer() {
		stopStay?.();
		stopStay = null;
		stayCountdown = null;
		if (offer) handoffSince = Math.max(handoffSince, Date.parse(offer.saved_at));
		offer = null;
		progress?.suspend(false);
	}

	function jump() {
		const p = offer;
		if (!p) return;
		closeOffer();
		if (p.media_id === req.id) {
			progress?.rebase(p.position_seconds);
			void engine.seek(p.position_seconds);
			engine.play();
			return;
		}
		if (p.media_type === 'episode') {
			void goto(
				route(
					'/play/[kind]/[id]',
					{ kind: 'episode', id: p.media_id },
					{ from: p.watched ? 0 : Math.floor(p.position_seconds) }
				),
				{ replace: true }
			);
		}
	}

	// Pressing play past an open offer is a soft "stay": it lingers long enough to change course.
	$effect(() => {
		if (!engine.playing || !offer) return;
		untrack(() => {
			if (stopStay) return;
			stayCountdown = STAY_SECONDS;
			stopStay = ticker(() => {
				stayCountdown = (stayCountdown ?? 1) - 1;
				if (stayCountdown <= 0) closeOffer();
			});
		});
	});

	$effect(() => {
		const connected = castState.connected;
		untrack(() => {
			if (connected && !casting && engine.phase === 'ready') void startCast();
			else if (!connected && casting) stopCast();
		});
	});

	async function startCast() {
		try {
			castToken = await castTo(engine, req, meta);
			casting = castToken !== null;
			if (casting) progress?.suspend(true);
		} catch (e) {
			toasts.error('Could not start casting', e);
		}
	}

	function stopCast() {
		const resume = castState.media?.currentTime ?? castState.lastTime ?? engine.position;
		casting = false;
		releaseCastToken(castToken);
		castToken = null;
		progress?.suspend(false);
		void engine.seek(resume);
		engine.play();
	}

	function onKey(e: KeyboardEvent) {
		const action = keyAction(e);
		if (!action) return;
		if (action === 'close' && panel) {
			e.preventDefault();
			panel = null;
			return;
		}
		e.preventDefault();
		idle?.poke();
		switch (action) {
			case 'toggle':
				engine.togglePlay();
				break;
			case 'back':
				if (!live) seekBy(-10);
				break;
			case 'forward':
				if (!live) seekBy(10);
				break;
			case 'volumeUp':
				prefs.setVolume(prefs.volume + 0.05);
				break;
			case 'volumeDown':
				prefs.setVolume(prefs.volume - 0.05);
				break;
			case 'fullscreen':
				void toggleFs();
				break;
			case 'mute':
				prefs.muted = !prefs.muted;
				break;
			case 'subtitles':
				toggleSubs();
				break;
			case 'close':
				leave();
				break;
		}
	}

	// A click on the picture toggles play. A tap first brings the controls back;
	// two quick taps on either side seek, waiting out the second tap before acting on one.
	let lastTap: Tap | null = null;
	let tapTimer: ReturnType<typeof setTimeout> | null = null;
	let seekHint = $state<{ zone: TapZone; seconds: number } | null>(null);
	let hintTimer: ReturnType<typeof setTimeout> | null = null;

	function onSurface(e: PointerEvent) {
		if (e.target !== e.currentTarget) return;
		// Fixing skip points means playing and pausing with the panel open.
		if (panel && panel !== 'skips') {
			panel = null;
			return;
		}
		if (e.pointerType !== 'touch') {
			engine.togglePlay();
			idle?.poke();
			return;
		}
		const tap: Tap = { zone: live ? 'center' : tapZone(e.offsetX, width), at: e.timeStamp };
		const seek = isSeekTap(lastTap, tap);
		lastTap = tap;
		if (tapTimer) clearTimeout(tapTimer);
		tapTimer = null;
		if (seek) {
			const d = tap.zone === 'back' ? -10 : 10;
			seekBy(d);
			seekHint = {
				zone: tap.zone,
				seconds: (seekHint?.zone === tap.zone ? seekHint.seconds : 0) + Math.abs(d)
			};
			if (hintTimer) clearTimeout(hintTimer);
			hintTimer = setTimeout(() => (seekHint = null), 700);
			return;
		}
		const single = () => {
			if (controls) engine.togglePlay();
			idle?.poke();
		};
		if (tap.zone === 'center') single();
		else tapTimer = setTimeout(single, DOUBLE_TAP_MS);
	}

	function mediaSession() {
		if (!('mediaSession' in navigator)) return;
		navigator.mediaSession.metadata = new MediaMetadata({
			title: meta.subtitle ? `${meta.title} · ${meta.subtitle}` : meta.title,
			artist: meta.subtitle ? meta.title : undefined,
			artwork: meta.poster ? [{ src: meta.poster }] : []
		});
		const set = (a: MediaSessionAction, h: MediaSessionActionHandler | null) => {
			try {
				navigator.mediaSession.setActionHandler(a, h);
			} catch {
				// not every browser knows every action
			}
		};
		set('play', () => engine.play());
		set('pause', () => engine.pause());
		set('seekbackward', live ? null : () => seekBy(-10));
		set('seekforward', live ? null : () => seekBy(10));
		set('seekto', live ? null : (d) => d.seekTime != null && void engine.seek(d.seekTime));
	}

	async function createAss(url: string, timeOffset: number) {
		const { default: JASSUB } = await import('jassub');
		const worker = asset('jassub/jassub-worker.js');
		const wasm = asset('jassub/jassub-worker.wasm');
		return new JASSUB({
			video: video!,
			subUrl: url,
			timeOffset,
			wasmUrl: wasm,
			modernWasmUrl: wasm,
			wasmWorkerUrl: worker,
			modernWasmWorkerUrl: worker,
			availableFonts: { 'liberation sans': asset('jassub/default.woff2') }
		});
	}

	onMount(() => {
		const v = video!;
		const detach = engine.attach(v);
		subs = new SubtitleRenderer({
			video: v,
			fetchText: async (url) => {
				const r = await fetch(url, { credentials: 'include' });
				if (!r.ok) throw new Error(`Subtitles failed to load (${r.status})`);
				return r.text();
			},
			createAss,
			Cue: VTTCue
		});
		idle = createIdle(3000, (visible) => (controls = visible));
		if (target) {
			// Read at save time: a Discover stream learns its library id from the first resolve.
			const withId = <T,>(fn: (id: string) => T, none: T): T => (mediaId ? fn(mediaId) : none);
			progress = createProgressReporter({
				save: (s) =>
					withId(
						(id) =>
							target === 'movie'
								? api.updateMoviePosition(id, s)
								: api.updateEpisodePosition(id, s),
						Promise.resolve<unknown>(undefined)
					),
				saveOnExit: (s) => withId((id) => api.savePositionKeepalive(target, id, s), undefined),
				markWatched: () => {
					const w = { watched: true, watched_at: new Date().toISOString() };
					return withId(
						(id) =>
							target === 'movie'
								? api.updateMovieWatchState(id, w)
								: api.updateEpisodeWatchState(id, w),
						Promise.resolve<unknown>(undefined)
					);
				},
				position: () => engine.position,
				duration: () => engine.duration,
				paused: () => !engine.playing,
				window,
				document,
				baseline: start
			});
			engine.onUserPause = () => void progress?.flush();
		}
		const onPlay = () => leveller.resume();
		v.addEventListener('play', onPlay);
		const syncFs = () => (fullscreen = isFullscreen(document, v as never));
		document.addEventListener('fullscreenchange', syncFs);
		v.addEventListener('webkitbeginfullscreen', syncFs);
		v.addEventListener('webkitendfullscreen', syncFs);
		const onPipIn = () => (pip = true);
		const onPipOut = () => (pip = false);
		v.addEventListener('enterpictureinpicture', onPipIn);
		v.addEventListener('leavepictureinpicture', onPipOut);
		pipSupported =
			!!document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function';
		fsSupported = canFullscreen(document.documentElement, v as never);
		window.addEventListener('keydown', onKey);

		const onSkips = (d: { file_id: string; segments: SkipSegment[] }) => {
			const s = engine.session;
			if (s && d.file_id === s.file_id && Array.isArray(d.segments)) {
				s.skip_segments = d.segments;
				dismissedSkip = null;
			}
		};
		const onProgress = (p: WatchProgress) => considerHandoff(p);
		const onBack = () => void syncHandoff(false);
		on('skip_segments_ready', onSkips);
		on('watch_progress', onProgress);
		onReconnect(onBack);

		void engine.open(start);
		void castState.init(auth.me?.cast_receiver_app_id);
		void syncHandoff(true);
		mediaSession();
		if (target === 'episode') {
			if (meta.seasonId)
				void api
					.getSeason(meta.seasonId)
					.then((s) => (episodes = s.episodes))
					.catch(() => {});
		}

		return () => {
			window.removeEventListener('keydown', onKey);
			document.removeEventListener('fullscreenchange', syncFs);
			v.removeEventListener('play', onPlay);
			v.removeEventListener('webkitbeginfullscreen', syncFs);
			v.removeEventListener('webkitendfullscreen', syncFs);
			v.removeEventListener('enterpictureinpicture', onPipIn);
			v.removeEventListener('leavepictureinpicture', onPipOut);
			off('skip_segments_ready', onSkips);
			off('watch_progress', onProgress);
			offReconnect(onBack);
			for (const t of tickers) clearInterval(t);
			if (tapTimer) clearTimeout(tapTimer);
			if (hintTimer) clearTimeout(hintTimer);
			tickers.clear();
			idle?.stop();
			if (progress) {
				void progress.flush();
				progress.stop();
			}
			if (castToken && !casting) releaseCastToken(castToken);
			subs?.destroy();
			if (!casting) engine.dispose();
			detach();
			leveller.dispose();
			if ('mediaSession' in navigator) navigator.mediaSession.metadata = null;
		};
	});
</script>

<div
	class={['player', { idle: !controls }]}
	data-theme="dark"
	bind:clientWidth={width}
	bind:clientHeight={height}
	onpointermove={(e) => e.pointerType === 'mouse' && idle?.poke()}
	onpointerdown={() => idle?.poke()}
	role="application"
	aria-label="{meta.title} player"
>
	<video
		bind:this={video}
		class={{ framed: !!frame }}
		style={frame ? frameStyle(frame) : undefined}
		style:object-fit={frame ? undefined : fit}
		playsinline
	></video>

	<!-- The picture itself; keyboard users have Space. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="surface" onpointerup={onSurface}></div>

	{#if casting}
		<div class="casting">
			<p>Playing on <strong>{castState.deviceName ?? 'your cast device'}</strong></p>
			<button class="btn btn-ghost" onclick={() => castState.end()}>Stop casting</button>
		</div>
	{/if}

	<div class={['chrome', { hidden: !controls }]}>
		<div class="scrim"></div>
		<TopBar
			title={meta.title}
			subtitle={meta.subtitle}
			{backHref}
			{backLabel}
			{onBack}
			cast={castState.available
				? { connected: castState.connected, device: castState.deviceName }
				: null}
			onCast={toggleCast}
			{pip}
			onPip={pipSupported ? togglePip : null}
		/>

		<div
			class="bottom"
			onfocusin={(e) => idle?.hold('focus', (e.target as Element).matches(':focus-visible'))}
			onfocusout={() => idle?.hold('focus', false)}
			onpointerenter={() => idle?.hold('hover', true)}
			onpointerleave={() => idle?.hold('hover', false)}
			role="group"
			aria-label="Playback controls"
		>
			{#if !live}
				<Scrubber
					{position}
					{duration}
					bufferedEnd={engine.seekOffset + engine.bufferedEnd}
					sections={chapterSections}
					segments={skipDraft ?? segments.filter(isVisibleSkipSegment)}
					editing={skipDraft !== null}
					thumbnailsUrl={session?.thumbnails_url ?? null}
					onSeek={(t) => void engine.seek(t)}
					onActive={(a) => idle?.hold('scrub', a)}
				/>
			{/if}
			<ControlBar
				playing={engine.playing}
				{live}
				volume={prefs.volume}
				muted={prefs.muted}
				{quality}
				{panel}
				aspectLabel={ASPECT_LABELS[prefs.aspect]}
				{fullscreen}
				canFullscreen={fsSupported}
				hasNext={!!nextHref}
				hasEpisodes={episodes.length > 1}
				onToggle={() => engine.togglePlay()}
				onBack={() => seekBy(-10)}
				onForward={() => seekBy(10)}
				onNext={() => nextHref && goto(nextHref, { replace: true })}
				onMute={() => (prefs.muted = !prefs.muted)}
				onVolume={(v) => prefs.setVolume(v)}
				onPanel={togglePanel}
				onAspect={() => prefs.cycleAspect()}
				onFullscreen={toggleFs}
			>
				{#snippet extra()}
					{#if live && req.source === 'iptv' && auth.canManage}<IptvRecord
							channelId={req.id}
						/>{/if}
				{/snippet}
				{#snippet settings()}
					<SettingsMenu
						rate={prefs.rate}
						level={prefs.level}
						trimBars={session?.picture ? prefs.trimBars : null}
						onRate={(r) => prefs.setRate(r)}
						onLevel={(on) => prefs.setLevel(on)}
						onTrimBars={(on) => prefs.setTrimBars(on)}
						onFixSkips={skipEdit ? () => (panel = 'skips') : null}
					>
						{#if stream}<StreamMenu
								{stream}
								{keep}
								showRelease={auth.canManage}
								onBadCopy={badCopy}
							/>{/if}
					</SettingsMenu>
				{/snippet}
			</ControlBar>
		</div>
	</div>

	<StatusOverlay
		art={meta.art}
		starting={engine.phase !== 'ready' ||
			(engine.waiting && engine.mediaTime === 0 && !engine.playing)}
		busy={!streamOpening && (engine.phase === 'opening' || (engine.waiting && !engine.startHeld))}
		note={stream?.note ?? engine.startNote}
		error={engine.error}
		{backHref}
		onRetry={() => engine.retry()}
	/>

	{#if stream && streamOpening && !engine.error}
		<StreamStatus {stream} onCancel={leave} />
	{/if}

	{#if seekHint}
		<div class="seek-hint {seekHint.zone}" aria-hidden="true">
			{seekHint.zone === 'back' ? '−' : '+'}{seekHint.seconds} s
		</div>
	{/if}

	{#if showSkip && activeSkip}
		<button class={['skip btn', { lifted: controls }]} onclick={skip}>
			Skip {(SEGMENT_LABELS[activeSkip.segment_type] ?? 'segment').toLowerCase()}
		</button>
	{/if}

	{#if showUpNext && next && nextHref}
		<UpNext {next} href={nextHref} {countdown} onDismiss={hideUpNext} />
	{/if}

	{#if offer}
		<HandoffPrompt {offer} countdown={stayCountdown} onJump={jump} onStay={closeOffer} />
	{/if}

	{#if panel === 'tracks' && session}
		<TrackPanel
			audio={session.audio_tracks}
			activeAudio={engine.activeAudio}
			subtitles={session.subtitles}
			activeSubtitle={activeSub}
			delay={subDelay}
			search={canSearchSubs && target && mediaId && session
				? { mediaType: target, mediaId, sessionId: session.session_id }
				: null}
			onAudio={(i) => void engine.switchAudio(i)}
			onSubtitle={(id) => void selectSub(id)}
			onDelay={(d) => (subDelay = d)}
			{onDownloaded}
			onClose={() => (panel = null)}
		/>
	{:else if panel === 'skips' && skipEdit && session}
		{#await import('./skips/SkipEditor.svelte') then { default: SkipEditor }}
			<SkipEditor
				target={skipEdit}
				{segments}
				{position}
				{duration}
				onSeek={(t) => void engine.seek(t)}
				onDraft={(d) => (skipDraft = d)}
				onSaved={(saved) => {
					session.skip_segments = replaceTypes(segments, skipEdit.types, saved);
					dismissedSkip = null;
					toasts.show('Skip points saved');
				}}
				onClose={() => (panel = null)}
			/>
		{/await}
	{:else if panel === 'episodes'}
		<EpisodesPanel
			{episodes}
			currentId={req.id}
			hrefFor={(ep) =>
				route(
					'/play/[kind]/[id]',
					{ kind: req.kind, id: ep.id },
					stream && !ep.is_in_library ? { debrid: 1 } : undefined
				)}
			onClose={() => (panel = null)}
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
	video.framed {
		inset: auto;
		max-width: none;
	}
	video::cue {
		font-family: var(--font);
		font-size: clamp(18px, 2.2vw, 32px);
		background: transparent;
		text-shadow:
			0 2px 6px rgba(0, 0, 0, 0.9),
			0 0 2px black;
	}
	.surface {
		position: absolute;
		inset: 0;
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
			transparent 58%,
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
	.skip {
		position: absolute;
		left: clamp(20px, 4vw, 48px);
		bottom: 48px;
		background: var(--text-hi);
		color: var(--bg);
		z-index: 3;
		transition: bottom 0.25s;
	}
	.skip.lifted {
		bottom: 132px;
	}
	.seek-hint {
		position: absolute;
		top: 50%;
		transform: translateY(-50%);
		z-index: 3;
		padding: 10px 16px;
		border-radius: var(--r3);
		background: color-mix(in srgb, var(--bg) 70%, transparent);
		font-size: var(--fs-lg);
		font-weight: 600;
		pointer-events: none;
	}
	.seek-hint.back {
		left: 12%;
	}
	.seek-hint.forward {
		right: 12%;
	}
	.casting {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 16px;
		background: color-mix(in srgb, var(--bg) 85%, transparent);
		font-size: var(--fs-lg);
	}
	@media (prefers-reduced-motion: reduce) {
		.chrome,
		.skip {
			transition: none;
		}
	}
</style>
