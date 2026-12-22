<script lang="ts">
	import { onDestroy, onMount, untrack } from 'svelte';
	import type { FoliateTocItem } from 'foliate-js/view.js';
	import X from '@lucide/svelte/icons/x';
	import ListTree from '@lucide/svelte/icons/list-tree';
	import BookmarkIcon from '@lucide/svelte/icons/bookmark';
	import BookmarkCheck from '@lucide/svelte/icons/bookmark-check';
	import ALargeSmall from '@lucide/svelte/icons/a-large-small';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Headphones from '@lucide/svelte/icons/headphones';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import * as api from '#lib/api/index.js';
	import BookReader from '#lib/books/reader/BookReader.svelte';
	import ReaderPanel from '#lib/books/reader/ReaderPanel.svelte';
	import ReaderType from '#lib/books/reader/ReaderType.svelte';
	import {
		loadSettings,
		PAPER,
		saveSettings,
		type ReaderSettings
	} from '#lib/books/reader/settings.js';
	import { ProgressTracker, setTracking } from '#lib/books/reader/progress.js';
	import {
		loadBookmarks,
		saveBookmarks,
		toggleBookmark,
		type Bookmark
	} from '#lib/books/reader/bookmarks.js';
	import { holdWakeLock } from '#lib/books/reader/wakelock.js';
	import { readableFormats } from '#lib/books/tiles.js';
	import { route } from '#lib/shell/link.js';
	import { toasts, Menu } from '@koblibs/ui';
	import { roving } from '#lib/books/roving.js';
	import SpeedMenu from '#lib/audiobook/SpeedMenu.svelte';
	import { audio } from '#lib/state/audio.svelte.js';
	import ListenBar from '#lib/books/reader/listen/ListenBar.svelte';
	import VoiceMenu from '#lib/books/reader/listen/VoiceMenu.svelte';
	import { ReadAloud, READ_SPEEDS } from '#lib/books/reader/listen/readAloud.svelte.js';
	import { FollowAudio } from '#lib/books/reader/listen/followAudio.svelte.js';

	let { data } = $props();
	// The reader is one book per mount; a new id remounts the route.
	const book = untrack(() => data.book);
	const bookHref = route('/books/[id]', { id: book.id });
	const readable = readableFormats(book.formats).length > 0;

	let reader = $state<BookReader>();
	let settings = $state<ReaderSettings>(
		loadSettings(
			localStorage,
			document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
		)
	);
	let tracking = $state(untrack(() => data.tracking));
	let toc = $state<FoliateTocItem[]>([]);
	let loading = $state(true);
	let error = $state(readable ? '' : 'This book has no ebook file to read.');
	let percent = $state(0);
	let cfi = $state('');
	let chapter = $state('');
	let chapterHref = $state<string>();
	let panel = $state(false);
	let typeOpen = $state(false);
	let marks = $state<Bookmark[]>(loadBookmarks(book.id, localStorage));
	// Asked once per visit, and not at all for a book already marked finished.
	let endPrompt = $state<'idle' | 'open' | 'saved' | 'dismissed'>(
		untrack(() => (data.finished ? 'dismissed' : 'idle'))
	);
	let saving = $state(false);

	let tracker: ProgressTracker | null = null;
	const startTracker = () => {
		tracker = new ProgressTracker(
			(p) => api.saveReaderProgress(book.id, p),
			(e) => toasts.error('Could not save your reading position', e)
		);
		tracker.start();
	};
	if (untrack(() => data.tracking)) startTracker();

	const marked = $derived(marks.some((m) => m.cfi === cfi));

	// The reader component is bound after mount, so the listeners reach it lazily.
	const page = {
		pageStart: () => reader?.pageStart() ?? null,
		read: (from: Range, max: number) => reader!.read(from, max),
		nextSectionStart: async () => (await reader?.nextSectionStart()) ?? null,
		mark: (r: Range | null) => reader?.mark(r),
		reveal: (r: Range) => reader?.reveal(r),
		markSpan: (c: string, next: string | undefined) => void reader?.markSpan(c, next),
		clear: () => reader?.clearMarks()
	};
	const aloud = new ReadAloud(page, book.id, (m) => toasts.error(m));
	const follow = new FollowAudio(page, book);
	let canReadAloud = $state(false);
	const canFollow = !!book.has_audiobook;
	let listenOpen = $state(false);
	const listening = $derived(aloud.active || follow.on);

	async function startAloud() {
		listenOpen = false;
		follow.stop();
		await aloud.start();
	}

	async function startFollow() {
		listenOpen = false;
		aloud.stop();
		const problem = await follow.start(cfi);
		if (problem) toasts.error(problem);
	}
	const fileUrl = api.getBookFileUrl(
		book.id,
		untrack(() => data.format)
	);

	function onRelocate(d: { percent: number; cfi: string; chapter?: string; chapterHref?: string }) {
		percent = d.percent;
		cfi = d.cfi;
		if (d.chapter) chapter = d.chapter.trim();
		chapterHref = d.chapterHref;
		tracker?.update(d.percent, d.cfi);
		if (d.percent >= 99 && endPrompt === 'idle') endPrompt = 'open';
	}

	function changeSettings(patch: Partial<ReaderSettings>) {
		settings = { ...settings, ...patch };
		saveSettings(localStorage, settings);
	}

	async function changeTracking(on: boolean) {
		tracking = on;
		setTracking(book.id, on);
		if (on) {
			startTracker();
			if (cfi) tracker?.update(percent, cfi);
		} else {
			await tracker?.stop();
			tracker = null;
		}
	}

	function toggleMark() {
		if (!cfi) return;
		marks = toggleBookmark(marks, {
			cfi,
			label: chapter || book.title,
			percent,
			created: new Date().toISOString()
		});
		saveBookmarks(book.id, marks, localStorage);
		toasts.show(marked ? 'Bookmark added' : 'Bookmark removed');
	}

	async function markFinished() {
		saving = true;
		try {
			await tracker?.flush();
			await api.updateReadingData(book.id, { status: 'finished' });
			endPrompt = 'saved';
			toasts.show(`Marked ${book.title} as finished`);
		} catch (e) {
			toasts.error('Could not mark the book as finished', e);
		} finally {
			saving = false;
		}
	}

	function go(target: string) {
		panel = false;
		void reader?.goTo(target);
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && typeOpen) {
			typeOpen = false;
			e.stopPropagation();
		}
	}

	let release = () => {};
	onMount(() => {
		release = holdWakeLock();
		api.getTtsStatus().then(
			(s) => (canReadAloud = s.enabled),
			() => {}
		);
	});
	onDestroy(() => {
		release();
		aloud.dispose();
		follow.dispose();
		void tracker?.stop();
	});
</script>

<svelte:head><title>{chapter ? `${chapter} · ` : ''}{book.title} · kobbler</title></svelte:head>
<svelte:window onkeydown={onKeydown} onpagehide={() => void tracker?.flush(true)} />

<div
	class="reader"
	style:--paper={PAPER[settings.theme].bg}
	style:--ink={PAPER[settings.theme].fg}
	data-paper={settings.theme}
>
	<header
		class="bar"
		{@attach roving({
			selector: '.bar > .side > button, .bar > .side > a',
			orientation: 'horizontal'
		})}
	>
		<div class="side">
			<a class="tb" href={bookHref} aria-label="Close reader"><X size={22} /></a>
			<button
				class="tb"
				aria-label="Contents and bookmarks"
				aria-expanded={panel}
				disabled={!!error}
				onclick={() => (panel = true)}
			>
				<ListTree size={22} />
			</button>
		</div>
		<div class="title">
			<span class="book">{book.title}</span>
			{#if chapter}<span class="chapter">{chapter}</span>{/if}
		</div>
		<div class="side end">
			{#if canReadAloud || canFollow}
				<div class="listen-anchor">
					<button
						class="tb"
						aria-label="Listen"
						aria-haspopup={canReadAloud && canFollow ? 'menu' : undefined}
						aria-expanded={canReadAloud && canFollow ? listenOpen : undefined}
						aria-pressed={listening}
						disabled={!!error || loading || follow.starting}
						onclick={() =>
							canReadAloud && canFollow
								? (listenOpen = !listenOpen)
								: canFollow
									? startFollow()
									: startAloud()}
					>
						<Headphones size={22} />
					</button>
					<Menu open={listenOpen} onClose={() => (listenOpen = false)} label="Listen" width="260px">
						<button role="menuitem" onclick={startFollow}>Play the audiobook along</button>
						<button role="menuitem" onclick={startAloud}>Read aloud with a voice</button>
					</Menu>
				</div>
			{/if}
			<button
				class="tb"
				aria-label={marked ? 'Remove bookmark' : 'Bookmark this page'}
				aria-pressed={marked}
				disabled={!cfi}
				onclick={toggleMark}
			>
				{#if marked}<BookmarkCheck size={22} />{:else}<BookmarkIcon size={22} />{/if}
			</button>
			<button
				class="tb"
				aria-label="Reading settings"
				aria-expanded={typeOpen}
				aria-haspopup="dialog"
				onclick={() => (typeOpen = !typeOpen)}
			>
				<ALargeSmall size={22} />
			</button>
		</div>
		{#if typeOpen}
			<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
			<div class="pop-backdrop" onclick={() => (typeOpen = false)}></div>
			<div class="pop">
				<ReaderType {settings} {tracking} onChange={changeSettings} onTracking={changeTracking} />
			</div>
		{/if}
	</header>

	<div class="stage">
		{#if !error}
			<button class="turn prev" aria-label="Previous page" onclick={() => reader?.prev()}>
				<ChevronLeft size={28} />
			</button>
			<div class="page">
				<BookReader
					bind:this={reader}
					{fileUrl}
					initialCfi={data.startCfi}
					{settings}
					{onRelocate}
					onLoaded={(t) => {
						toc = t;
						loading = false;
					}}
					onError={(m) => {
						error = m;
						loading = false;
					}}
				/>
			</div>
			<button class="turn next" aria-label="Next page" onclick={() => reader?.next()}>
				<ChevronRight size={28} />
			</button>
		{/if}
		{#if loading && !error}
			<p class="state" role="status">Opening the book…</p>
		{:else if error}
			<div class="state" role="alert">
				<p>{error}</p>
				<a class="btn btn-quiet" href={bookHref}>Back to the book</a>
			</div>
		{/if}
	</div>

	{#if aloud.active}
		<ListenBar
			label="Reading aloud"
			playing={aloud.state === 'playing'}
			starting={aloud.state === 'starting'}
			note={aloud.error}
			onToggle={() => aloud.toggle()}
			onStop={() => aloud.stop()}
		>
			<SpeedMenu rate={aloud.speed} speeds={READ_SPEEDS} onPick={(r) => aloud.setSpeed(r)} />
			<VoiceMenu onChanged={() => aloud.restart()} />
		</ListenBar>
	{:else if follow.on}
		<ListenBar
			label="Playing the audiobook"
			playing={audio.playing}
			starting={audio.loading}
			note={audio.chapter?.title ?? ''}
			onToggle={() => audio.toggle()}
			onStop={() => follow.stop()}
		>
			<button class="tb" aria-label="Back 15 seconds" onclick={() => audio.skip(-15)}>
				<RotateCcw size={20} />
			</button>
			<SpeedMenu />
		</ListenBar>
	{:else if !error}
		<footer class="foot">
			<input
				type="range"
				min="0"
				max="100"
				step="0.1"
				value={percent}
				aria-label="Position in book"
				aria-valuetext="{Math.round(percent)} percent"
				disabled={loading}
				onchange={(e) => reader?.goToFraction(Number(e.currentTarget.value) / 100)}
			/>
			<span class="pct">{Math.round(percent)}%</span>
		</footer>
	{/if}

	{#if endPrompt === 'open' || endPrompt === 'saved'}
		<div class="end-bar" role="status">
			{#if endPrompt === 'open'}
				<span>You reached the end. Mark it as finished?</span>
				<button class="btn btn-primary btn-sm" disabled={saving} onclick={markFinished}>
					{saving ? 'Saving…' : 'Mark as finished'}
				</button>
				<button class="btn btn-quiet btn-sm" onclick={() => (endPrompt = 'dismissed')}>
					Keep reading
				</button>
			{:else}
				<span>Marked as finished.</span>
				<a class="btn btn-quiet btn-sm" href={bookHref}>Back to the book</a>
				<button class="btn btn-quiet btn-sm" onclick={() => (endPrompt = 'dismissed')}>
					Close
				</button>
			{/if}
		</div>
	{/if}

	{#if panel}
		<ReaderPanel
			{toc}
			currentHref={chapterHref}
			bookmarks={marks}
			onGo={go}
			onRemove={(b) => {
				marks = marks.filter((m) => m.cfi !== b.cfi);
				saveBookmarks(book.id, marks, localStorage);
			}}
			onClose={() => (panel = false)}
		/>
	{/if}
</div>

<style>
	.reader {
		position: fixed;
		inset: 0;
		z-index: var(--z-modal);
		display: flex;
		flex-direction: column;
		background: var(--paper);
		color: var(--ink);
		padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
			env(safe-area-inset-left);
	}
	.bar {
		position: relative;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 56px;
		padding: 4px 8px;
		border-bottom: 1px solid color-mix(in srgb, var(--ink) 12%, transparent);
	}
	.side {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	.side.end {
		margin-left: auto;
	}
	.listen-anchor {
		position: relative;
	}
	.tb {
		display: grid;
		place-items: center;
		width: var(--hit);
		height: var(--hit);
		border-radius: var(--pill);
		color: inherit;
		opacity: 0.8;
	}
	.tb:hover:not(:disabled),
	.tb[aria-pressed='true'],
	.tb[aria-expanded='true'] {
		opacity: 1;
		background: color-mix(in srgb, var(--ink) 10%, transparent);
	}
	.tb:disabled {
		opacity: 0.3;
	}
	.title {
		min-width: 0;
		display: flex;
		flex-direction: column;
		line-height: 1.25;
	}
	.book {
		font-weight: 650;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.chapter {
		font-size: var(--fs-sm);
		opacity: 0.7;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.pop-backdrop {
		position: fixed;
		inset: 0;
		z-index: 2;
	}
	.pop {
		position: absolute;
		top: calc(100% + 6px);
		right: 8px;
		z-index: 3;
	}
	.stage {
		position: relative;
		flex: 1;
		min-height: 0;
		display: flex;
		align-items: stretch;
	}
	.page {
		flex: 1;
		min-width: 0;
	}
	.turn {
		width: 56px;
		flex: none;
		display: grid;
		place-items: center;
		color: inherit;
		opacity: 0.35;
	}
	.turn:hover,
	.turn:focus-visible {
		opacity: 0.9;
		background: color-mix(in srgb, var(--ink) 5%, transparent);
	}
	.state {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 16px;
		text-align: center;
		padding: 24px;
		opacity: 0.85;
	}
	.foot {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 6px 16px 10px;
	}
	.foot input {
		flex: 1;
		accent-color: var(--action);
		min-height: 32px;
	}
	.pct {
		font-size: var(--fs-sm);
		opacity: 0.75;
		min-width: 4ch;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.end-bar {
		position: absolute;
		left: 50%;
		bottom: 64px;
		transform: translateX(-50%);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 10px;
		width: max-content;
		max-width: calc(100vw - 24px);
		padding: 10px 12px 10px 18px;
		border-radius: var(--r4);
		background: var(--elev1);
		color: var(--text-hi);
		box-shadow: var(--shadow-lift);
		z-index: 2;
	}
	@media (max-width: 700px) {
		.turn {
			display: none;
		}
		.chapter {
			display: none;
		}
	}
</style>
