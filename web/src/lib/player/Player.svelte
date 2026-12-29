<script lang="ts">
	import Captions from '@lucide/svelte/icons/captions';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import GalleryHorizontal from '@lucide/svelte/icons/gallery-horizontal';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import { toasts } from '@koblibs/ui';
	import { onMount, untrack } from 'svelte';
	import { goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import * as api from '#lib/api/index.js';
	import type { NextEpisodeInfo, SkipSegment, TvEpisode, TvSeason } from '#lib/api/types.js';
	import { clock } from '#lib/livetv/guide.js';
	import { route } from '#lib/shell/link.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, on } from '#lib/state/events.svelte.js';
	import { Caster } from './caster.svelte.js';
	import { chapterAt, chapterCards } from './chapters.js';
	import ChapterStrip from './ChapterStrip.svelte';
	import { cueLayout } from './cueLayout.js';
	import { PlayerEngine } from './engine.svelte.js';
	import EpisodeList from './EpisodeList.svelte';
	import { episodeBefore } from './episodes.js';
	import FindSubtitles from './FindSubtitles.svelte';
	import { HandoffOffer } from './handoffOffer.svelte.js';
	import { createIdle, type Idle } from './idle.js';
	import { keyAction, type KeyAction } from './keys.js';
	import { wayOut } from './leave.js';
	import { mediaKeys } from './mediaKeys.js';
	import MoreMenu, { type MoreItem } from './menus/MoreMenu.svelte';
	import PictureMenu from './menus/PictureMenu.svelte';
	import SoundMenu from './menus/SoundMenu.svelte';
	import type { PlayMeta } from './meta.js';
	import { engineDeps } from './open.js';
	import type { CuePlacement } from './pictureCrop.js';
	import { prefs } from './prefs.svelte.js';
	import { createProgressReporter, type ProgressReporter } from './progress.js';
	import { autoSkip, BUTTON_ADS, lengthLabel, offerAt, type Moment } from './prompt.js';
	import OfferButton from './prompt/OfferButton.svelte';
	import Prompts from './Prompts.svelte';
	import { PromptState } from './promptState.svelte.js';
	import { qualityChip } from './quality.js';
	import { progressTarget, resumeHref, startPosition, type PlayRequest } from './request.js';
	import { ResumeOffer } from './resumeOffer.svelte.js';
	import { isVisibleSkipSegment, SEGMENT_LABELS } from './segments.js';
	import { replaceTypes, skipTarget } from './skips/target.js';
	import { bindStream } from './stream/bind.svelte.js';
	import { chosenStream } from './stream/chosen.js';
	import { streamSource } from './stream/create.js';
	import { describeStream } from './stream/describe.js';
	import type { StreamOption } from '#lib/api/stream.js';
	import StreamPanel from './stream/StreamPanel.svelte';
	import { Thumbs } from './thumbs.svelte.js';
	import { formatClock } from './timeline.js';
	import TitleScreens from './TitleScreens.svelte';
	import { Tracks } from './tracks.svelte.js';
	import type { RowButton } from './ui/buttons.js';
	import Bar from './ui/Bar.svelte';
	import Controls from './ui/Controls.svelte';
	import Frame, { type Scene } from './ui/Frame.svelte';
	import { provideLayout } from './ui/layout.svelte.js';
	import { shapePicture } from './ui/picture.svelte.js';
	import PlayButton from './ui/PlayButton.svelte';
	import SideDisc from './ui/SideDisc.svelte';
	import Spinner from './ui/Spinner.svelte';
	import Surface from './ui/Surface.svelte';
	import Tools from './ui/Tools.svelte';
	import Top from './ui/Top.svelte';
	import { PlayerWindow } from './window.svelte.js';

	interface Props {
		req: PlayRequest;
		meta: PlayMeta;
		video: HTMLVideoElement;
		backHref: string;
		backLabel: string;
		/** Another page is open and this plays on in the small window. */
		away?: boolean;
		/** A Discover title is in the library now, under this id. */
		onadded?: (id: string) => void;
		/** The small window was closed. */
		onclosed?: () => void;
		/** The small window was sent back to the page. */
		onreturn?: () => void;
		/** The one after this is to play in the small window. */
		onnext?: (href: string) => void;
	}

	let {
		req,
		meta,
		video,
		backHref,
		backLabel,
		away = false,
		onadded,
		onclosed,
		onreturn,
		onnext
	}: Props = $props();

	// One engine per title: the page re-keys this component on navigation.
	const stream =
		untrack(() => meta.stream && (chosenStream.take(req) ?? streamSource(meta.stream))) ?? null;
	const engine = untrack(() => new PlayerEngine(engineDeps(req, stream)));
	const target = untrack(() => progressTarget(req));
	const start = untrack(() => startPosition(req, meta.saved));

	const layout = provideLayout();
	const screen = new PlayerWindow();
	const { leave: exit, back } = wayOut(
		() => backHref,
		() => backLabel
	);
	const leave = () => (away ? onclosed?.() : exit());
	/** A browser that closes the small window pauses first; one that sends it back does not. */
	const SETTLE_MS = 300;

	let controls = $state(true);
	let idle = $state.raw<Idle | null>(null);
	let menu = $state<'sound' | 'picture' | 'more' | 'chapters' | null>(null);
	let panel = $state<'episodes' | 'streams' | 'find' | 'skips' | null>(null);
	let editor = $state<{ key: (e: KeyboardEvent) => boolean }>();
	let lit = $state<number | null>(null);
	let brightness = $state(1);
	let cues = $state.raw<CuePlacement | null>(null);
	let next = $state.raw<NextEpisodeInfo | null>(null);
	let progress = $state.raw<ProgressReporter | null>(null);
	/** "Watch credits" was chosen, so the next one starts at the end without asking again. */
	let sawCredits = false;
	const jumped = new Set<string>();

	/** The library title; a Discover stream has none until its first resolve adds it. */
	const mediaId = $derived(stream ? stream.mediaId : req.id);
	const session = $derived(engine.session);
	const position = $derived(engine.position);
	const duration = $derived(engine.duration);
	const segments = $derived(session?.skip_segments ?? []);
	const chapters = $derived(chapterCards(session?.chapters, duration));
	const thumbs = new Thumbs(() => session?.thumbnails_url);
	// A stream carries on into episodes that have no file either.
	const nextHref = $derived(
		next && (next.file_id || stream)
			? route(
					'/play/[kind]/[id]',
					{ kind: req.kind, id: next.episode_id },
					next.file_id ? { from: 0 } : { from: 0, debrid: 1 }
				)
			: null
	);
	const starting = $derived(
		engine.phase !== 'ready' ||
			(engine.waiting && engine.mediaTime === 0 && !engine.playing && !engine.startHeld)
	);
	const scene = $derived.by((): Scene => {
		if (panel && panel !== 'skips') return 'list';
		if (engine.error) return 'failed';
		if (starting && panel !== 'skips') return 'starting';
		if (panel === 'skips') return 'controls';
		if (!controls) return 'picture';
		return menu && menu !== 'chapters' && layout.phone ? 'menu' : 'controls';
	});
	const showing = $derived((scene === 'controls' && panel === null) || scene === 'menu');

	const tracks = new Tracks(engine, () =>
		cueLayout(cues, showing || panel === 'skips', scene === 'list')
	);
	shapePicture(
		untrack(() => video),
		layout,
		() => ({
			width: engine.videoWidth,
			height: engine.videoHeight,
			area: session?.picture,
			subtitles: tracks.format,
			brightness
		}),
		(at) => (cues = at)
	);
	const handoff = new HandoffOffer({
		target,
		id: untrack(() => req.id),
		playing: () => engine.playing,
		position: () => engine.position,
		suspend: (s) => progress?.suspend(s)
	});
	const resume = untrack(() =>
		target && req.from === null && start === 0
			? new ResumeOffer({
					saved: meta.saved,
					playing: () => engine.playing,
					segments: () => segments,
					duration: () => duration,
					go: (t) => void engine.seek(t)
				})
			: null
	);
	const caster = new Caster(
		engine,
		() => {
			const here = new URL(resumeHref(location.href) ?? location.href);
			return { req, meta, playHref: here.pathname + here.search, backHref };
		},
		leave
	);
	const keep = stream
		? bindStream(stream, engine, {
				req: untrack(() => req),
				canKeep: auth.canManage,
				next: () => next,
				fraction: () => (duration > 0 ? position / duration : 0)
			})
		: null;

	const prompt = new PromptState(playNext);
	const asking = $derived(!!handoff.offer || (resume?.at ?? null) !== null);
	const moment = $derived<Moment>({
		position,
		duration,
		ended: engine.ended,
		segments,
		hasNext: nextHref !== null,
		film: req.kind === 'movie',
		ads: meta.ads ?? BUTTON_ADS
	});
	$effect(() => {
		const quiet = away || asking || panel || starting || engine.error;
		const offer = quiet ? null : offerAt(moment);
		const at = { controls: showing, playing: engine.playing };
		untrack(() => prompt.update(offer, at));
	});
	$effect(() => {
		const ad = panel || asking ? null : autoSkip(moment);
		if (!ad) return;
		untrack(() => {
			const id = `ad_break:${ad.start_seconds}`;
			// Once each: someone who went back into one wants to see it.
			if (jumped.has(id)) return;
			jumped.add(id);
			prompt.settle(id);
			void engine.seek(ad.end_seconds);
			prompt.say(
				`Skipped ${lengthLabel(ad.end_seconds - ad.start_seconds)} of ads`,
				ad.start_seconds
			);
		});
	});
	$effect(() => {
		if (!engine.ended) return;
		const unseen = away;
		untrack(() => {
			if (!nextHref) leave();
			else if (unseen || sawCredits) playNext();
			else idle?.hide();
		});
	});

	function playNext() {
		if (!nextHref) return;
		if (prompt.offer?.kind === 'next') void progress?.finish();
		if (away) onnext?.(nextHref);
		else void goto(nextHref, { replace: true });
	}
	function take() {
		const o = prompt.offer;
		if (!o) return;
		if (o.kind === 'next') return playNext();
		if (o.kind === 'finish') {
			void progress?.finish();
			return leave();
		}
		prompt.settle(o.id);
		void engine.seek(o.to);
	}
	function dismiss() {
		if (prompt.offer?.kind === 'next' && !prompt.offer.atEnd) sawCredits = true;
		prompt.dismiss();
	}
	function goBack(t: number) {
		prompt.clearNote();
		void engine.seek(t);
	}

	let seasons: Promise<TvSeason[]> | null = null;
	function loadSeasons(): Promise<TvSeason[]> {
		const id = meta.showId;
		seasons ??= id
			? api
					.getTvShow(id)
					.then((show) =>
						Promise.all(
							(show.seasons ?? []).map((s) => (s.episodes?.length ? s : api.getSeason(s.id)))
						)
					)
			: Promise.resolve([]);
		seasons.catch(() => (seasons = null));
		return seasons;
	}
	const episodeHref = (e: TvEpisode) =>
		route(
			'/play/[kind]/[id]',
			{ kind: req.kind, id: e.id },
			stream && !e.is_in_library ? { debrid: 1 } : undefined
		);
	async function playPrevious() {
		if (!mediaId || !meta.showId) return;
		try {
			const e = episodeBefore(await loadSeasons(), mediaId, !!stream);
			if (e) void goto(episodeHref(e), { replace: true });
			else toasts.show('This is the first episode');
		} catch (e) {
			toasts.error('Could not find the episode before', e);
		}
	}

	function jump() {
		const p = handoff.offer;
		if (!p) return;
		handoff.close();
		if (p.media_id === req.id) {
			progress?.rebase(p.position_seconds);
			void engine.seek(p.position_seconds);
			return engine.play();
		}
		if (p.media_type !== 'episode') return;
		const from = p.watched ? 0 : Math.floor(p.position_seconds);
		void goto(route('/play/[kind]/[id]', { kind: 'episode', id: p.media_id }, { from }), {
			replace: true
		});
	}

	function switchTo(o: StreamOption) {
		panel = null;
		stream?.pick(o);
		void engine.reopen(position);
	}
	async function mark(options: StreamOption[]) {
		try {
			const playing = await stream?.mark(options);
			const what = options.length === 1 ? '1 stream' : `${options.length} streams`;
			toasts.show(`${what} marked bad`);
			if (playing) await engine.reopen(position);
		} catch (e) {
			toasts.error('Could not report that stream', e);
		}
	}

	$effect(() => engine.setRate(prefs.rate));
	$effect(() => {
		// At the end of the file the prompt has the screen.
		const paused = !engine.playing && !engine.ended;
		idle?.hold('paused', paused || engine.phase !== 'ready' || !!engine.error);
		idle?.hold('open', menu !== null || panel === 'skips');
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
		if (away || !engine.playing || !target) return;
		untrack(() => {
			const href = resumeHref(location.href);
			if (href) replaceState(href, page.state);
		});
	});
	$effect(() =>
		mediaKeys(
			{
				title: meta.subtitle ? `${meta.title} · ${meta.subtitle}` : meta.title,
				artist: meta.subtitle ? meta.title : null,
				art: meta.poster
			},
			{
				play: () => engine.play(),
				pause: () => engine.pause(),
				seekbackward: () => seekBy(-10),
				seekforward: () => seekBy(10),
				seekto: (d) => d.seekTime != null && void engine.seek(d.seekTime),
				nexttrack: nextHref ? playNext : null,
				previoustrack: meta.showId && !away ? () => void playPrevious() : null
			}
		)
	);

	function seekBy(seconds: number) {
		void engine.seek(Math.max(0, position + seconds));
	}
	function close() {
		menu = null;
		lit = null;
		if (panel !== 'skips') panel = null;
	}
	function toggleMenu(m: NonNullable<typeof menu>) {
		lit = null;
		menu = menu === m ? null : m;
	}
	function open(p: NonNullable<typeof panel>) {
		menu = null;
		panel = p;
	}

	function onKey(e: KeyboardEvent) {
		if (away || e.defaultPrevented) return;
		if (panel === 'skips') {
			if (editor?.key(e)) e.preventDefault();
			return;
		}
		const action = keyAction(e, { open: panel !== null || menu !== null });
		if (!action) return;
		e.preventDefault();
		act(action);
	}
	function act(action: KeyAction) {
		if (action === 'close') {
			if (panel || menu) return close();
			if (handoff.offer) return handoff.close();
			if (resume && resume.at !== null) return resume.close();
			if (prompt.offer && !prompt.faded && !showing) return dismiss();
			return leave();
		}
		if (action === 'skip') return take();
		idle?.poke();
		switch (action) {
			case 'toggle':
				return engine.togglePlay();
			case 'back':
				return seekBy(-10);
			case 'forward':
				return seekBy(10);
			case 'backMinute':
				return seekBy(-60);
			case 'forwardMinute':
				return seekBy(60);
			case 'start':
				return void engine.seek(0);
			case 'end':
				return void engine.seek(Math.max(0, duration - 5));
			case 'volumeUp':
				return prefs.setVolume(prefs.volume + 0.05);
			case 'volumeDown':
				return prefs.setVolume(prefs.volume - 0.05);
			case 'mute':
				prefs.muted = !prefs.muted;
				return;
			case 'subtitles':
				return void tracks.toggle();
			case 'fullscreen':
				return void screen.toggleFullscreen();
			case 'next':
				return playNext();
			case 'previous':
				return void playPrevious();
			case 'episodes':
				if (meta.showId) open('episodes');
		}
	}

	// Changing between the app's pages and the player's drops every listener there is.
	$effect(() => {
		if (away) return;
		const onSkips = (d: { file_id: string; segments: SkipSegment[] }) => {
			const s = engine.session;
			if (s && d.file_id === s.file_id && Array.isArray(d.segments)) s.skip_segments = d.segments;
		};
		on('skip_segments_ready', onSkips);
		const stopHandoff = untrack(() => handoff.listen());
		return () => {
			off('skip_segments_ready', onSkips);
			stopHandoff();
		};
	});
	$effect(() => {
		if (!away) return;
		// Nobody can see a question from here.
		untrack(() => {
			handoff.close();
			resume?.close();
			menu = panel = null;
		});
	});
	$effect(() => {
		if (!away || screen.pip) return;
		const settled = setTimeout(() => (video.paused ? onclosed?.() : onreturn?.()), SETTLE_MS);
		return () => clearTimeout(settled);
	});
	$effect(() => {
		const id = stream?.mediaId;
		if (id && req.debrid?.discover) untrack(() => onadded?.(id));
	});

	onMount(() => {
		const detach = engine.attach(video);
		const stopScreen = screen.attach(video);
		const stopTracks = tracks.attach(video);
		idle = createIdle(3000, (visible) => (controls = visible));
		if (target) progress = reporter(target);
		engine.onUserPause = () => void progress?.flush();
		void engine.open(start);

		return () => {
			resume?.close();
			prompt.stop();
			idle?.stop();
			if (progress) {
				void progress.flush();
				progress.stop();
			}
			stopTracks();
			stopScreen();
			if (!caster.kept) engine.dispose();
			detach();
		};
	});

	function reporter(type: 'movie' | 'episode'): ProgressReporter {
		// Read at save time: a Discover stream learns its library id from the first resolve.
		const withId = <T,>(fn: (id: string) => T, none: T): T => (mediaId ? fn(mediaId) : none);
		const nothing: Promise<unknown> = Promise.resolve();
		return createProgressReporter({
			save: (s) =>
				withId(
					(id) =>
						type === 'movie' ? api.updateMoviePosition(id, s) : api.updateEpisodePosition(id, s),
					nothing
				),
			saveOnExit: (s) => withId((id) => api.savePositionKeepalive(type, id, s), undefined),
			markWatched: () => {
				const w = { watched: true, watched_at: new Date().toISOString() };
				return withId(
					(id) =>
						type === 'movie'
							? api.updateMovieWatchState(id, w)
							: api.updateEpisodeWatchState(id, w),
					nothing
				);
			},
			position: () => engine.position,
			duration: () => engine.duration,
			paused: () => !engine.playing,
			window,
			document,
			baseline: start
		});
	}

	const canFind = $derived(!!target && !!mediaId && !!session && engine.managed && !auth.isKids);
	const skipEdit = $derived(
		session && auth.canManage && !stream ? skipTarget(session, req, api) : null
	);
	const adBreaks = $derived(req.kind === 'recording');
	const parts = $derived([...new Set(segments.map((s) => SEGMENT_LABELS[s.segment_type]))]);
	const sentence = (words: string[]) => words.map((w, i) => (i ? w.toLowerCase() : w)).join(', ');
	const KEPT = { idle: 'Not kept', saving: 'Saving', saved: 'Saved' };
	const more = $derived.by((): MoreItem[] => {
		const now = stream?.option && describeStream(stream.option, null);
		const ready = (stream?.options ?? []).filter((o) => describeStream(o, null).state === 'ready');
		const others = ready.length - (now ? 1 : 0);
		return [
			...(stream
				? [
						{
							label: 'Switch stream',
							detail: [now?.quality, others > 0 && `${others} more ready`]
								.filter(Boolean)
								.join(', '),
							onclick: () => open('streams')
						}
					]
				: []),
			...(keep && stream?.sessionId
				? [
						{
							label: 'Keep in library',
							detail:
								keep.error ??
								(keep.progress > 0 && keep.phase === 'saving'
									? `Saving, ${Math.round(keep.progress * 100)}%`
									: KEPT[keep.phase]),
							disabled: keep.phase !== 'idle',
							onclick: () => void keep.keep(stream!.sessionId!)
						}
					]
				: []),
			...(skipEdit
				? [
						{
							label: adBreaks ? 'Edit ad breaks' : 'Edit skip points',
							detail: adBreaks ? `${segments.length} found` : sentence(parts) || 'None yet',
							onclick: () => open('skips')
						}
					]
				: [])
		];
	});
	const chip = $derived(session ? qualityChip(session.method, engine.videoHeight, false) : null);

	const chaptersButton = $derived<RowButton>({
		id: 'chapters',
		label: 'Chapters',
		icon: GalleryHorizontal,
		menu: true,
		onclick: () => toggleMenu('chapters')
	});
	const pills = $derived<RowButton[]>([
		// While it is on offer beside the title it is not also in the row.
		...(nextHref && prompt.offer?.kind !== 'next'
			? [{ id: 'next', label: 'Next episode', icon: SkipForward, onclick: playNext }]
			: []),
		...(meta.showId
			? [{ id: 'episodes', label: 'Episodes', icon: ListVideo, onclick: () => open('episodes') }]
			: []),
		...(chapters.length && !layout.phone ? [chaptersButton] : [])
	]);
	const icons = $derived<RowButton[]>([
		...(chapters.length && layout.phone ? [chaptersButton] : []),
		{
			id: 'sound',
			label: 'Subtitles and sound',
			icon: Captions,
			menu: true,
			onclick: () => toggleMenu('sound')
		},
		{
			id: 'picture',
			label: 'Speed and picture',
			icon: SlidersHorizontal,
			menu: true,
			onclick: () => toggleMenu('picture')
		},
		{ id: 'more', label: 'More', icon: Ellipsis, menu: true, onclick: () => toggleMenu('more') }
	]);
	const about = $derived(meta.subtitle ?? meta.facts ?? '');
	const ends = $derived(
		duration > 0 ? `Ends at ${clock(Date.now() + ((duration - position) / prefs.rate) * 1000)}` : ''
	);
	const litChapter = $derived(
		menu === 'chapters' ? chapters[lit ?? chapterAt(chapters, position)] : null
	);
</script>

<svelte:window onkeydown={onKey} />

{#snippet picture()}
	{#if meta.art && (starting || (engine.error && engine.mediaTime === 0))}
		<img class="art" src={meta.art} alt="" />
	{/if}
{/snippet}
{#snippet tools()}<Tools {screen} cast />{/snippet}
{#snippet brief()}{[about, ends].filter(Boolean).join(' · ')}{/snippet}
{#snippet offerPill()}
	{#if prompt.offer}<OfferButton offer={prompt.offer} onclick={take} />{/if}
{/snippet}
{#snippet back10()}
	<button class="ic" aria-label="Back 10 seconds" onclick={() => seekBy(-10)}>
		<RotateCcw size={22} />
	</button>
{/snippet}
{#snippet forward10()}
	<button class="ic" aria-label="Forward 10 seconds" onclick={() => seekBy(10)}>
		<RotateCw size={22} />
	</button>
{/snippet}
{#snippet begin()}
	<PlayButton playing={engine.playing} onclick={() => engine.togglePlay()} />
	{#if !layout.phone}{@render back10()}{@render forward10()}{/if}
{/snippet}
{#snippet sides()}
	<SideDisc edge="left">{@render back10()}</SideDisc>
	<SideDisc edge="right">{@render forward10()}</SideDisc>
{/snippet}
{#snippet strip()}
	<ChapterStrip
		{chapters}
		thumbs={thumbs.entries}
		{position}
		bind:lit
		onpick={(c) => void engine.seek(c.start)}
	/>
{/snippet}
{#snippet timeline()}
	<Bar
		start={0}
		end={duration}
		value={position}
		from={0}
		ready={engine.seekOffset + engine.bufferedEnd}
		ticks={chapters.slice(1).map((c) => c.start)}
		marks={segments.filter(isVisibleSkipSegment).map((s) => ({
			start: s.start_seconds,
			end: s.end_seconds,
			kind: s.segment_type === 'ad_break' ? 'ad' : 'skip'
		}))}
		lit={litChapter}
		left={formatClock(position)}
		right="{formatClock(Math.max(0, duration - position))} left"
		say={(t) => `${formatClock(t)} of ${formatClock(duration)}`}
		tip={(t) => ({
			text: [formatClock(t), chapters.length && chapters[chapterAt(chapters, t)].name]
				.filter(Boolean)
				.join(' '),
			thumb: thumbs.at(t)
		})}
		onseek={(t) => void engine.seek(t)}
		onactive={(a) => idle?.hold('scrub', a)}
		onpoint={(t) => {
			if (menu === 'chapters') lit = t === null ? null : chapterAt(chapters, t);
		}}
	/>
{/snippet}

<Frame {layout} label="{meta.title} player" {away} {scene} {picture} onstir={() => idle?.poke()}>
	<Surface
		playing={engine.playing || starting}
		controls={showing}
		canSeek
		slide={{ position, duration, thumbAt: (t) => thumbs.at(t), seek: (t) => void engine.seek(t) }}
		bind:brightness
		oncontrols={(show) => (show ? idle?.poke() : idle?.hide())}
		ontoggle={() => {
			engine.togglePlay();
			idle?.poke();
		}}
		onseekby={seekBy}
		onchannel={null}
		onpress={() => {
			// Fixing skip points means playing and pausing with the editor open.
			const open = menu !== null || (panel !== null && panel !== 'skips');
			close();
			return open;
		}}
	/>
	{#if engine.waiting && !starting && !engine.error}<Spinner />{/if}

	{#if scene === 'failed' || scene === 'starting'}
		<Top {back} {tools} />
		<TitleScreens
			{meta}
			{engine}
			{stream}
			wanted={stream && target && mediaId ? { type: target, id: mediaId } : null}
			onstreams={() => open('streams')}
			onswitch={switchTo}
			onleave={leave}
		/>
	{:else if scene === 'list'}
		<Top {back} />
	{/if}

	{#if !starting && !engine.error}
		<Controls
			title={meta.title}
			{about}
			after={ends}
			{brief}
			{back}
			{tools}
			offer={prompt.offer ? offerPill : undefined}
			over={menu === 'chapters' ? strip : undefined}
			bar={timeline}
			{sides}
			start={begin}
			{pills}
			{icons}
			open={menu}
			fullscreen={screen.canFullscreen
				? { on: screen.fullscreen, toggle: () => void screen.toggleFullscreen() }
				: null}
			hidden={!showing}
			onhold={(why, held) => idle?.hold(why, held)}
		/>
		{#if menu === 'picture'}
			<PictureMenu live={false} canTrim={!!session?.picture} />
		{:else if menu === 'more'}
			<MoreMenu items={more} playing={chip?.label ?? ''} />
		{:else if menu === 'sound' && session}
			<SoundMenu
				audio={session.audio_tracks}
				activeAudio={engine.activeAudio}
				subtitles={session.subtitles}
				activeSubtitle={tracks.active}
				delay={tracks.delay}
				level={prefs.level}
				onaudio={(i) => void engine.switchAudio(i)}
				onsubtitle={(id) => void tracks.select(id)}
				ondelay={(d) => (tracks.delay = d)}
				onlevel={(l) => prefs.setLevel(l)}
				onfind={canFind ? () => open('find') : null}
			/>
		{/if}
		{#if panel === null}
			<Prompts
				{meta}
				{next}
				{prompt}
				{handoff}
				{resume}
				controls={showing}
				onjump={jump}
				ontake={take}
				ondismiss={dismiss}
				onback={goBack}
			/>
		{/if}
	{/if}

	{#if panel === 'episodes'}
		<EpisodeList
			show={meta.title}
			seasons={loadSeasons()}
			currentId={mediaId ?? req.id}
			streams={!!stream}
			onpick={(e) => void goto(episodeHref(e), { replace: true })}
			onclose={close}
		/>
	{:else if panel === 'streams' && stream}
		<StreamPanel {stream} onpick={switchTo} onmarked={(o) => void mark(o)} onclose={close} />
	{:else if panel === 'find' && target && mediaId && session}
		<FindSubtitles
			mediaType={target}
			{mediaId}
			sessionId={session.session_id}
			onadded={(t) => {
				tracks.add(t);
				close();
			}}
			onclose={close}
		/>
	{:else if panel === 'skips' && skipEdit && session}
		{#await import('./skips/SkipEditor.svelte') then { default: SkipEditor }}
			<SkipEditor
				bind:this={editor}
				title={adBreaks ? 'Edit ad breaks' : 'Edit skip points'}
				target={skipEdit}
				{segments}
				{position}
				{duration}
				playing={engine.playing}
				thumbs={thumbs.entries}
				onseek={(t) => void engine.seek(t)}
				onplay={(p) => (p ? engine.play() : engine.pause())}
				onsaved={(saved) => (session.skip_segments = replaceTypes(segments, skipEdit.types, saved))}
				onclose={() => (panel = null)}
			/>
		{/await}
	{/if}
</Frame>

<style>
	.art {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
