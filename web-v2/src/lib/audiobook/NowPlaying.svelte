<script lang="ts">
	import { onDestroy } from 'svelte';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import SkipBack from '@lucide/svelte/icons/skip-back';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import { registerOverlay, unregisterOverlay, uid, Tabs } from '@koblibs/ui';
	import Art from '#lib/ui/Art.svelte';
	import { bookCast } from '#lib/cast/bookCast.js';
	import { audio } from '#lib/state/audio.svelte.js';
	import { hasTranscript } from '#lib/api/audiobooks.js';
	import { route } from '#lib/shell/link.js';
	import Scrubber from './Scrubber.svelte';
	import SkipButton from './SkipButton.svelte';
	import SpeedMenu from './SpeedMenu.svelte';
	import SleepMenu from './SleepMenu.svelte';
	import SoundOptions from './SoundOptions.svelte';
	import CastButton from './CastButton.svelte';
	import CastPanel from './CastPanel.svelte';
	import ChapterList from './ChapterList.svelte';
	import BookmarkList from './BookmarkList.svelte';
	import ReadAlong from './ReadAlong.svelte';
	import { jumpChapter } from './mediaSession.js';

	const book = $derived(audio.book!);
	const id = `now-playing-${uid()}`;
	let tab = $state('chapters');
	let transcript = $state(false);
	let panel = $state<HTMLElement>();

	$effect(() => {
		registerOverlay(id, () => (audio.expanded = false));
		queueMicrotask(() => panel?.querySelector<HTMLElement>('.collapse')?.focus());
		return () => unregisterOverlay(id);
	});

	$effect(() => {
		const bookId = book.id;
		transcript = false;
		hasTranscript(bookId).then(
			(s) => {
				if (audio.book?.id === bookId) transcript = s.has_audio_transcript;
			},
			() => {}
		);
	});

	const tabs = $derived([
		{ id: 'chapters', label: 'Chapters' },
		{ id: 'bookmarks', label: 'Bookmarks' },
		...(transcript ? [{ id: 'text', label: 'Text' }] : []),
		{ id: 'sound', label: 'Sound' }
	]);

	const marks = $derived(
		audio.visibleChapters.map((c) => audio.globalFor(c.file_id, c.start_seconds))
	);
	const intro = $derived(audio.file?.intro_end_seconds ?? null);
	const outro = $derived(audio.file?.outro_start_seconds ?? null);
	const lastFile = $derived(audio.index >= audio.files.length - 1);

	// Keep the screen on while the expanded player is in front.
	let lock: WakeLockSentinel | null = null;
	$effect(() => {
		if (!audio.playing || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
		navigator.wakeLock.request('screen').then(
			(l) => (lock = l),
			() => {}
		);
		return () => {
			void lock?.release().catch(() => {});
			lock = null;
		};
	});
	onDestroy(() => void lock?.release().catch(() => {}));

	function onKeydown(e: KeyboardEvent) {
		audio.touch();
		const t = e.target as HTMLElement;
		if (t.closest('input, textarea, select, [role="menu"]') || e.ctrlKey || e.metaKey || e.altKey)
			return;
		if (e.key === ' ' && !t.closest('button, a')) {
			e.preventDefault();
			audio.toggle();
		} else if (e.key === 'ArrowLeft' && !t.closest('[role="tablist"]')) {
			e.preventDefault();
			audio.skip(-15);
		} else if (e.key === 'ArrowRight' && !t.closest('[role="tablist"]')) {
			e.preventDefault();
			audio.skip(30);
		} else if (e.key === '[') audio.setRate(audio.rate - 0.25);
		else if (e.key === ']') audio.setRate(audio.rate + 0.25);
	}
</script>

<div
	class="np"
	role="dialog"
	tabindex="-1"
	aria-modal="true"
	aria-label="Now playing: {book.title}"
	bind:this={panel}
	onkeydown={onKeydown}
	onpointerdown={() => audio.touch()}
>
	<header>
		<button
			class="icon-btn collapse"
			aria-label="Collapse the player"
			onclick={() => (audio.expanded = false)}
		>
			<ChevronDown size={24} />
		</button>
		<span class="muted">Now playing</span>
		<CastButton size={22} />
		<a
			class="btn btn-quiet btn-sm"
			href={route('/audiobooks/[id]', { id: book.id })}
			onclick={() => (audio.expanded = false)}
		>
			Book details
		</a>
	</header>

	<div class="body">
		<section class="stage">
			<div class="cover"><Art src={book.cover} alt="" ratio="1 / 1" eager seed={book.title} /></div>
			<div class="titles">
				<h2>{book.title}</h2>
				<p class="muted">
					{[book.author, book.narrator && `Read by ${book.narrator}`].filter(Boolean).join(' · ')}
				</p>
				{#if audio.chapter?.title}<p class="chapter">{audio.chapter.title}</p>{/if}
			</div>
			{#if audio.error}<p class="err" role="alert">{audio.error}</p>{/if}
			<Scrubber
				value={audio.globalTime}
				max={audio.total}
				{marks}
				rate={audio.rate}
				onseek={(s) => audio.seekGlobal(s)}
			/>
			{#if intro != null && audio.time < intro}
				<button
					class="btn btn-ghost btn-sm skipper"
					onclick={() => audio.seekFile(audio.file!.id, intro!)}
				>
					Skip intro
				</button>
			{:else if outro != null && audio.time >= outro && !lastFile}
				<button
					class="btn btn-ghost btn-sm skipper"
					onclick={() => audio.seekGlobal(audio.globalFor(audio.files[audio.index + 1].id, 0))}
				>
					Skip credits
				</button>
			{/if}
			<div class="transport">
				<button
					class="icon-btn"
					aria-label="Previous chapter"
					onclick={() => jumpChapter(audio, -1)}
				>
					<SkipBack size={22} />
				</button>
				<SkipButton seconds={-15} size={30} onclick={() => audio.skip(-15)} />
				<button
					class="icon-btn play"
					aria-label={audio.playing ? 'Pause' : 'Play'}
					onclick={() => audio.toggle()}
				>
					{#if audio.playing}<Pause size={30} fill="currentColor" />{:else}<Play
							size={30}
							fill="currentColor"
						/>{/if}
				</button>
				<SkipButton seconds={30} size={30} onclick={() => audio.skip(30)} />
				<button class="icon-btn" aria-label="Next chapter" onclick={() => jumpChapter(audio, 1)}>
					<SkipForward size={22} />
				</button>
			</div>
			<div class="extras">
				<SpeedMenu />
				<SleepMenu />
			</div>
			{#if bookCast.active}<CastPanel />{/if}
		</section>

		<section class="side">
			<Tabs {tabs} bind:value={tab} label="Player sections" />
			<div class="pane" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
				{#if tab === 'chapters'}
					<ChapterList
						chapters={audio.chapters}
						bind:sources={audio.sources}
						currentId={audio.chapter?.id ?? null}
						onjump={(c) => audio.seekFile(c.file_id, c.start_seconds)}
					/>
				{:else if tab === 'bookmarks'}
					<BookmarkList
						bookId={book.id}
						here={audio.file ? { fileId: audio.file.id, seconds: audio.time } : null}
						globalFor={(f, s) => audio.globalFor(f, s)}
						onjump={(b) =>
							b.audiobook_file_id
								? audio.seekFile(b.audiobook_file_id, b.position_seconds)
								: audio.seekGlobal(b.position_seconds)}
					/>
				{:else if tab === 'text'}
					<ReadAlong
						bookId={book.id}
						fileId={audio.file?.id ?? null}
						time={audio.time}
						chapters={audio.visibleChapters}
						globalFor={(f, s) => audio.globalFor(f, s)}
						onjump={(f, s) => audio.seekFile(f, s)}
					/>
				{:else}
					<SoundOptions />
				{/if}
			</div>
		</section>
	</div>
</div>

<style>
	.np {
		position: fixed;
		inset: 0;
		z-index: var(--z-modal);
		background: var(--bg);
		display: flex;
		flex-direction: column;
		overflow-y: auto;
		animation: rise 0.2s var(--ease);
	}
	@keyframes rise {
		from {
			transform: translateY(24px);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.np {
			animation: none;
		}
	}
	header {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px clamp(12px, 3vw, 40px);
	}
	header .muted {
		flex: 1;
		font-weight: 600;
	}
	.body {
		flex: 1;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 24px;
		padding: 8px clamp(16px, 3vw, 48px) 40px;
		max-width: 1400px;
		width: 100%;
		margin: 0 auto;
	}
	@media (min-width: 1000px) {
		.body {
			grid-template-columns: minmax(340px, 480px) minmax(0, 1fr);
			gap: clamp(32px, 4vw, 72px);
			align-items: start;
		}
		.side {
			position: sticky;
			top: 0;
		}
	}
	.stage {
		display: flex;
		flex-direction: column;
		gap: 18px;
		min-width: 0;
	}
	.cover {
		width: min(100%, 380px, 44vh);
		align-self: center;
		border-radius: var(--r3);
		overflow: hidden;
		box-shadow: var(--shadow-lift);
	}
	.titles {
		display: flex;
		flex-direction: column;
		gap: 4px;
		text-align: center;
	}
	h2 {
		font-size: var(--fs-xl);
		font-family: var(--font-display);
	}
	.chapter {
		color: var(--action);
		font-weight: 600;
	}
	.err {
		color: var(--err);
		text-align: center;
	}
	.skipper {
		align-self: flex-start;
	}
	.transport {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(4px, 2vw, 16px);
	}
	.play {
		width: 68px;
		height: 68px;
		background: var(--text-hi);
		color: var(--bg);
	}
	.play:hover:not(:disabled) {
		background: var(--text-md);
	}
	.extras {
		display: flex;
		justify-content: center;
		gap: 10px;
	}
	.side {
		min-width: 0;
		--gutter: 0px;
	}
	.pane {
		padding-top: 16px;
	}
</style>
