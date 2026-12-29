<script lang="ts">
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import Captions from '@lucide/svelte/icons/captions';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronUp from '@lucide/svelte/icons/chevron-up';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import RotateCw from '@lucide/svelte/icons/rotate-cw';
	import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
	import StepBack from '@lucide/svelte/icons/step-back';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { toasts } from '@koblibs/ui';
	import { onMount, untrack } from 'svelte';
	import { goto, replaceState } from '$app/navigation';
	import { Caster } from '#lib/player/caster.svelte.js';
	import { createIdle, type Idle } from '#lib/player/idle.js';
	import { keyAction } from '#lib/player/keys.js';
	import { wayOut } from '#lib/player/leave.js';
	import { mediaKeys } from '#lib/player/mediaKeys.js';
	import PictureMenu from '#lib/player/menus/PictureMenu.svelte';
	import SoundMenu from '#lib/player/menus/SoundMenu.svelte';
	import { prefs } from '#lib/player/prefs.svelte.js';
	import type { PlayRequest } from '#lib/player/request.js';
	import { Thumbs } from '#lib/player/thumbs.svelte.js';
	import { Tracks } from '#lib/player/tracks.svelte.js';
	import { cueLayout } from '#lib/player/cueLayout.js';
	import type { RowButton } from '#lib/player/ui/buttons.js';
	import Bar from '#lib/player/ui/Bar.svelte';
	import Controls from '#lib/player/ui/Controls.svelte';
	import Frame, { type Scene } from '#lib/player/ui/Frame.svelte';
	import { provideLayout } from '#lib/player/ui/layout.svelte.js';
	import { shapePicture } from '#lib/player/ui/picture.svelte.js';
	import Screen from '#lib/player/ui/Screen.svelte';
	import { createVideo } from '#lib/player/ui/video.js';
	import PlayButton from '#lib/player/ui/PlayButton.svelte';
	import SideDisc from '#lib/player/ui/SideDisc.svelte';
	import Spinner from '#lib/player/ui/Spinner.svelte';
	import Surface from '#lib/player/ui/Surface.svelte';
	import Tools from '#lib/player/ui/Tools.svelte';
	import Top from '#lib/player/ui/Top.svelte';
	import { PlayerWindow } from '#lib/player/window.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { off, on } from '#lib/state/events.svelte.js';
	import ChannelMark from '../ChannelMark.svelte';
	import { follows } from '../follows.svelte.js';
	import { clock, duration, type Source } from '../guide.js';
	import { watchChannelHref } from '../links.js';
	import { shownName } from '../mark.js';
	import ChannelList from './ChannelList.svelte';
	import FreezeFrame from './FreezeFrame.svelte';
	import { IptvFeed } from './iptvFeed.svelte.js';
	import IptvStreams from './IptvStreams.svelte';
	import { lastChannel, noteChannel } from './lastChannel.js';
	import { liveBar, showsAt } from './liveBar.js';
	import { LiveGuide } from './liveGuide.svelte.js';
	import { nextLine, type LiveRow } from './liveRows.js';
	import LiveScreens from './LiveScreens.svelte';
	import LiveState from './LiveState.svelte';
	import PreviewCard from './PreviewCard.svelte';
	import { Recorder } from './recorder.svelte.js';
	import { Surf } from './surf.svelte.js';
	import { LIVE_TOLERANCE_S } from './timeshift.js';
	import { TunerFeed } from './tunerFeed.svelte.js';

	interface Props {
		req: PlayRequest;
		source: Source;
		channel: LiveRow;
		rows: LiveRow[];
		backHref: string;
		backLabel: string;
	}
	let { req, source, channel, rows, backHref, backLabel }: Props = $props();

	const IDLE_MS = 3500;
	const LEAP_S = 60;

	const layout = provideLayout();
	const screen = new PlayerWindow();
	const { leave, back } = wayOut(
		() => backHref,
		() => backLabel
	);
	// One feed for the life of the player: changing channel goes through it.
	const feed = untrack(() => (source === 'tuner' ? new TunerFeed() : new IptvFeed(req)));
	const guide = untrack(() => new LiveGuide(source, rows));
	const iptv = feed instanceof IptvFeed ? feed : null;
	const tuner = feed instanceof TunerFeed ? feed : null;

	const video = createVideo();
	let size = $state.raw({ width: 0, height: 0 });
	let freeze = $state<FreezeFrame>();
	let now = $state(Date.now());
	let controls = $state(true);
	let idle = $state.raw<Idle | null>(null);
	let menu = $state<'sound' | 'picture' | null>(null);
	let panel = $state<'channels' | 'streams' | null>(null);
	let tab = $state<'channels' | 'favs'>('channels');
	let shownOnce = $state(false);
	let brightness = $state(1);
	let leap = $state<number | null>(null);
	let previous = $state<string | null>(null);

	const recorder = new Recorder(feed, guide, () => now);
	const row = $derived(guide.row(feed.id, now) ?? channel);
	const last = $derived(previous ? guide.row(previous, now) : null);
	const at = $derived(feed.at);
	const shown = $derived(at?.shown ?? now);
	const behind = $derived(at ? Math.max(0, (at.live - at.shown) / 1000) : 0);
	const programmes = $derived(guide.programmes(row.id));
	const airing = $derived(showsAt(programmes, shown));
	const bar = $derived(
		liveBar({ programmes, at: shown, now: at?.live ?? now, from: at?.from ?? null })
	);
	const name = $derived(shownName(row.channel));
	const title = $derived(airing.show?.title ?? name);
	const about = $derived(
		airing.show
			? airing.show.subtitle || airing.show.genres.join(', ') || airing.show.synopsis || ''
			: 'No listings'
	);
	const left = $derived(
		behind >= LIVE_TOLERANCE_S
			? `Watching from ${clock(shown)}`
			: airing.show
				? `${duration(airing.show.end - now)} left`
				: ''
	);
	const recording = $derived(
		recorder.on && `Recording${recorder.on.until ? ` until ${clock(recorder.on.until)}` : ''}`
	);
	const canStartOver = $derived(
		airing.show
			? iptv
				? row.channel.catchupDays !== null
				: !!at &&
					airing.show.start >= at.from - 2000 &&
					at.shown - airing.show.start > LIVE_TOLERANCE_S * 1000
			: false
	);

	const surf = new Surf<LiveRow>({
		list: () => guide.rows,
		current: () => row.id,
		tune: (r) => tune(r),
		unknown: (typed) => toasts.show(`There is no channel ${typed}`)
	});
	const thumbs = new Thumbs(() => tuner?.tuner.session?.thumbnails_url);
	const tracks = iptv
		? new Tracks(iptv.engine, () => cueLayout(null, controls, panel !== null))
		: null;
	const caster = iptv
		? new Caster(
				iptv.engine,
				() => ({
					req: iptv.request,
					meta: {
						title,
						subtitle: name === title ? null : name,
						art: airing.show?.image ?? null,
						poster: row.channel.logo,
						saved: null,
						seasonId: null,
						showId: null
					},
					playHref: watchChannelHref('iptv', row.id),
					backHref
				}),
				leave
			)
		: null;
	const heard = $derived(iptv?.engine.session ?? null);
	const canChooseSound = $derived(
		!!heard && (heard.audio_tracks.length > 1 || heard.subtitles.length > 0)
	);

	const ready = $derived(feed.picture && !feed.error);
	const scene = $derived.by((): Scene => {
		if (panel) return 'list';
		if (surf.target || surf.typed) return 'peek';
		if (feed.error) return 'failed';
		if (!feed.picture) return shownOnce ? 'changing' : 'starting';
		if (!controls) return 'picture';
		return menu && layout.phone ? 'menu' : 'controls';
	});

	function tune(r: LiveRow) {
		close();
		surf.stay();
		if (r.id === feed.id && !feed.error) return;
		guide.know(r);
		void feed.tune(r.id);
		moved(r.id);
	}
	function moved(id: string) {
		previous = lastChannel(source, id);
		replaceState(watchChannelHref(source, id), {});
		void guide.loadHours(id).catch(() => {});
	}
	function backToLast() {
		const still = feed.stay();
		if (still) moved(still);
		else if (last) tune(last);
	}
	function close() {
		panel = null;
		menu = null;
	}
	function openChannels(which: typeof tab = 'channels') {
		menu = null;
		surf.stay();
		tab = which;
		panel = 'channels';
		void guide.refresh(row.id);
		void recorder.load();
		void guide.loadTuners();
	}
	const toggleMenu = (m: NonNullable<typeof menu>) => (menu = menu === m ? null : m);

	function step(delta: number) {
		close();
		idle?.hide();
		surf.step(delta);
	}
	function seek(t: number) {
		if (Math.abs(t - shown) > LEAP_S * 1000) leap = t;
		feed.seek(t);
		idle?.poke();
	}
	const seekBy = (seconds: number) => seek(shown + seconds * 1000);
	function startOver() {
		if (!airing.show) return;
		if (iptv)
			void goto(
				watchChannelHref('iptv', row.id, {
					catchup: airing.show.id,
					stream: iptv.streamId ?? undefined
				})
			);
		else seek(airing.show.start);
	}

	$effect(() => {
		if (leap === null) return;
		const t = setTimeout(() => (leap = null), feed.stalled ? 4000 : 1200);
		return () => clearTimeout(t);
	});
	// A channel only passed over is not one to go back to.
	$effect(() => {
		if (!feed.picture) return;
		const id = feed.id;
		untrack(() => {
			shownOnce = true;
			noteChannel(source, id);
			previous = lastChannel(source, id);
			size = { width: video.videoWidth, height: video.videoHeight };
		});
	});
	$effect(() => {
		idle?.hold('paused', ready && !feed.playing);
		idle?.hold('open', menu !== null);
	});
	$effect(() =>
		mediaKeys(
			{ title, artist: name, art: airing.show?.image ?? row.channel.logo },
			{
				play: () => feed.playing || feed.toggle(),
				pause: () => feed.playing && feed.toggle(),
				nexttrack: () => step(1),
				previoustrack: () => step(-1)
			}
		)
	);

	const DIGIT = /^\d$/;
	function onKey(e: KeyboardEvent) {
		if (e.defaultPrevented) return;
		const action = keyAction(e, { live: true, open: panel !== null || menu !== null });
		const plain = !e.ctrlKey && !e.metaKey && !e.altKey;
		if (surf.target && e.key === 'Enter' && plain) {
			e.preventDefault();
			return surf.watchNow();
		}
		if (DIGIT.test(e.key) && plain && source === 'tuner' && !panel) {
			e.preventDefault();
			menu = null;
			idle?.hide();
			return surf.digit(e.key);
		}
		if (panel === 'channels' && tab === 'channels' && e.key === 'ArrowLeft') return close();
		if (!action) return;
		e.preventDefault();
		act(action);
	}
	function act(action: NonNullable<ReturnType<typeof keyAction>>) {
		switch (action) {
			case 'channelUp':
				return step(1);
			case 'channelDown':
				return step(-1);
			case 'lastChannel':
				return last && tune(last);
			case 'channels':
				return panel === 'channels' ? close() : openChannels();
			case 'close':
				if (surf.target || surf.typed) return surf.stay();
				return panel || menu ? close() : leave();
		}
		idle?.poke();
		switch (action) {
			case 'toggle':
				return feed.toggle();
			case 'back':
			case 'backMinute':
				return at && seekBy(action === 'back' ? -10 : -60);
			case 'forward':
			case 'forwardMinute':
				if (behind < LIVE_TOLERANCE_S) return openChannels();
				return seekBy(action === 'forward' ? 10 : 60);
			case 'volumeUp':
				return prefs.setVolume(prefs.volume + 0.05);
			case 'volumeDown':
				return prefs.setVolume(prefs.volume - 0.05);
			case 'mute':
				prefs.muted = !prefs.muted;
				return;
			case 'subtitles':
				return void tracks?.toggle();
			case 'fullscreen':
				return void screen.toggleFullscreen();
			case 'record':
				return auth.canManage && void recorder.toggle();
		}
	}

	shapePicture(video, layout, () => ({ ...size, brightness }));
	onMount(() => {
		idle = createIdle(IDLE_MS, (visible) => (controls = visible));
		feed.onleaving = () => freeze?.hold();
		if (iptv) iptv.onopened = (id, s) => guide.opened(id, s);
		const detach = feed.attach(video);
		const stopScreen = screen.attach(video);
		const stopTracks = tracks?.attach(video);
		previous = lastChannel(source, channel.id);
		void feed.tune(channel.id);
		void guide.loadHours(channel.id).catch(() => {});
		void recorder.load();
		void follows.load();
		const tick = setInterval(() => (now = Date.now()), 1000);
		const again = () => {
			void guide.refresh(row.id);
			void recorder.load();
		};
		const refresh = setInterval(again, 60_000);
		const synced = on('livetv_guide_synced', again);
		return () => {
			clearInterval(tick);
			clearInterval(refresh);
			off('livetv_guide_synced', synced);
			surf.stay();
			idle?.stop();
			stopTracks?.();
			stopScreen();
			detach();
			if (!caster?.kept) iptv?.engine.dispose();
		};
	});

	const over: RowButton = { id: 'over', label: 'Start over', icon: StepBack, onclick: startOver };
	const pills = $derived<RowButton[]>([
		...(auth.canManage
			? [
					{
						id: 'record',
						label: recorder.on ? 'Stop recording' : 'Record',
						icon: 'record' as const,
						disabled: recorder.busy,
						onclick: () => void recorder.toggle()
					}
				]
			: []),
		...(canStartOver && !layout.phone ? [over] : []),
		...(last
			? [
					{
						id: 'last',
						label: `Back to ${shownName(last.channel)}`,
						short: shownName(last.channel),
						icon: Undo2,
						logo: source === 'tuner' ? last.channel.logo : null,
						onclick: () => tune(last)
					}
				]
			: []),
		{
			id: 'channels',
			label: 'Channels',
			icon: ListVideo,
			onclick: () => openChannels()
		}
	]);
	const icons = $derived<RowButton[]>([
		...(canStartOver && layout.phone ? [over] : []),
		...(canChooseSound
			? [
					{
						id: 'sound',
						label: 'Subtitles and sound',
						icon: Captions,
						menu: true,
						onclick: () => toggleMenu('sound')
					}
				]
			: []),
		{
			id: 'picture',
			label: 'Picture',
			icon: SlidersHorizontal,
			menu: true,
			onclick: () => toggleMenu('picture')
		},
		...(iptv && iptv.streamCount !== 1
			? [
					{
						id: 'streams',
						label: 'Switch stream',
						icon: ArrowLeftRight,
						onclick: () => {
							menu = null;
							panel = 'streams' as const;
						}
					}
				]
			: [])
	]);
</script>

<svelte:window onkeydown={onKey} />

{#snippet picture()}
	<Screen {video} />
	<FreezeFrame bind:this={freeze} {video} showing={!feed.picture} />
{/snippet}
{#snippet tools()}<Tools {screen} cast={iptv !== null} />{/snippet}
{#snippet badge()}{#if recording}<span class="rec"><i></i>{recording}</span>{/if}{/snippet}
{#snippet who()}
	<ChannelMark channel={row.channel} />
	{#if left}<span>{left}</span>{/if}
	{@render badge()}
{/snippet}
{#snippet brief()}
	{#if recording}<span class="rec"><i></i>Recording</span>{/if}
	{[airing.show && name, left || about, nextLine(airing.next)]
		.filter(Boolean)
		.map((s, i) => (i || recording ? ` · ${s}` : s))
		.join('')}
{/snippet}
{#snippet back10()}
	<button
		class="ic"
		aria-label="Back 10 seconds"
		disabled={!at || at.shown - at.from < 1000}
		onclick={() => seekBy(-10)}
	>
		<RotateCcw size={22} />
	</button>
{/snippet}
{#snippet up()}
	<button
		class="ic"
		aria-label="Channel above"
		title="Channel above (Page down)"
		onclick={() => step(-1)}
	>
		<ChevronUp size={22} />
	</button>
{/snippet}
{#snippet down()}
	<button
		class="ic"
		aria-label="Channel below"
		title="Channel below (Page up)"
		onclick={() => step(1)}
	>
		<ChevronDown size={22} />
	</button>
{/snippet}
{#snippet stepper()}<span class="step">{@render up()}{@render down()}</span>{/snippet}
{#snippet start()}
	<PlayButton playing={feed.playing} onclick={() => feed.toggle()} />
	{#if at && !layout.phone}
		{@render back10()}
		<button
			class="ic"
			aria-label="Forward 10 seconds"
			disabled={behind < LIVE_TOLERANCE_S}
			onclick={() => seekBy(10)}
		>
			<RotateCw size={22} />
		</button>
	{/if}
	<LiveState {behind} held={feed.held} onlive={() => feed.goLive()} />
{/snippet}
{#snippet sides()}
	{#if at}<SideDisc edge="left">{@render back10()}</SideDisc>{/if}
	<SideDisc edge="right">{@render up()}{@render down()}</SideDisc>
{/snippet}
{#snippet timeline()}
	<Bar
		live
		start={bar.start}
		end={bar.end}
		value={shown}
		from={bar.from}
		ready={at?.live ?? now}
		edge={at?.live ?? now}
		ticks={bar.ticks}
		left={clock(bar.start)}
		right={bar.listed ? clock(bar.end) : 'Now'}
		second={1000}
		say={clock}
		tip={(t) => ({
			text: [clock(t), bar.ticks.length && showsAt(programmes, t).show?.title]
				.filter(Boolean)
				.join(' '),
			thumb: tuner && thumbs.at(tuner.second(t)),
			art: bar.ticks.length ? showsAt(programmes, t).show?.image : null
		})}
		onseek={seek}
		onactive={(a) => idle?.hold('scrub', a)}
	/>
{/snippet}

<Frame {layout} label="Live TV player" {scene} {picture} onstir={() => idle?.poke()}>
	<Surface
		playing={feed.playing || !ready}
		{controls}
		canSeek={at !== null}
		slide={null}
		bind:brightness
		oncontrols={(show) => (show ? idle?.poke() : idle?.hide())}
		ontoggle={() => ready && feed.toggle()}
		onseekby={seekBy}
		onchannel={step}
		onpress={() => {
			const open = panel !== null || menu !== null || surf.target !== null;
			close();
			surf.stay();
			return open;
		}}
	/>
	{#if ready && feed.stalled}<Spinner />{/if}

	{#if scene === 'peek'}
		<PreviewCard {surf} current={row.id} {now} />
	{:else if scene === 'failed' || scene === 'starting' || scene === 'changing'}
		<Top {back} {tools} />
		<LiveScreens
			{feed}
			{guide}
			{row}
			{last}
			{now}
			first={!shownOnce}
			onpick={tune}
			onlast={backToLast}
			onchannels={() => openChannels()}
		/>
	{:else if scene === 'list'}
		<Top {back} />
	{/if}

	{#if ready}
		<Controls
			{title}
			{who}
			{about}
			after={nextLine(airing.next)}
			{brief}
			{back}
			{tools}
			notice={feed.held
				? `A recording is using this tuner. ${layout.phone ? 'Live comes back when one is free.' : 'You can watch what is saved; live comes back when a tuner is free.'}`
				: null}
			bar={timeline}
			{sides}
			{start}
			{pills}
			step={guide.rows.length > 1 ? stepper : undefined}
			{icons}
			open={menu}
			fullscreen={screen.canFullscreen
				? { on: screen.fullscreen, toggle: () => void screen.toggleFullscreen() }
				: null}
			hidden={scene !== 'controls' && scene !== 'menu'}
			onhold={(why, held) => idle?.hold(why, held)}
		/>
		{#if menu === 'picture'}<PictureMenu live canTrim={false} />{/if}
		{#if menu === 'sound' && iptv && heard && tracks}
			<SoundMenu
				audio={heard.audio_tracks}
				activeAudio={iptv.engine.activeAudio}
				subtitles={heard.subtitles}
				activeSubtitle={tracks.active}
				delay={null}
				level={prefs.level}
				onaudio={(i) => void iptv.engine.switchAudio(i)}
				onsubtitle={(id) => void tracks.select(id)}
				ondelay={() => {}}
				onlevel={(l) => prefs.setLevel(l)}
				onfind={null}
			/>
		{/if}
	{/if}

	{#if leap !== null && ready}
		<p class="leap" role="status">
			{leap < shown || feed.stalled ? 'Going back to' : 'Playing from'}
			{clock(leap)}
		</p>
	{/if}
	{#if panel === 'channels'}
		<ChannelList
			{guide}
			current={row.id}
			{last}
			{now}
			bind:tab
			isRecording={(r) => recorder.of(r) !== null}
			canRecord={auth.canManage}
			onpick={(r) => tune(r)}
			onrecord={(r) => void (r.on && r.id === row.id ? recorder.toggle() : recorder.toggleRow(r))}
			onclose={close}
		/>
	{:else if panel === 'streams' && iptv}
		<IptvStreams feed={iptv} onclose={close} />
	{/if}
</Frame>

<style>
	.rec {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--text-hi);
	}
	.rec i {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--err);
	}
	.step {
		display: inline-flex;
		border-radius: var(--pill);
		background: rgb(255 255 255 / 0.14);
	}
	.leap {
		position: absolute;
		top: 40%;
		left: 50%;
		z-index: 4;
		padding: 10px 18px;
		transform: translateX(-50%);
		border-radius: var(--pill);
		background: rgb(27 24 18 / 0.9);
		font-weight: 600;
		pointer-events: none;
	}
</style>
