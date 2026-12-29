<script lang="ts">
	import { genreLinks } from '#lib/media/genres.js';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, untrack } from 'svelte';
	import Play from '@lucide/svelte/icons/play';
	import Pause from '@lucide/svelte/icons/pause';
	import Headphones from '@lucide/svelte/icons/headphones';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { Tabs, Menu, Confirm, toasts } from '@koblibs/ui';
	import ChapterList from '#lib/audiobook/ChapterList.svelte';
	import BookmarkList from '#lib/audiobook/BookmarkList.svelte';
	import ReadAlong from '#lib/audiobook/ReadAlong.svelte';
	import AudiobookManage from '#lib/audiobook/AudiobookManage.svelte';
	import SyncOffer from '#lib/audiobook/SyncOffer.svelte';
	import { linkedMoment, playerBook, playerFiles, resumeState } from '#lib/audiobook/start.js';
	import {
		chapterSources,
		chaptersFrom,
		fileOffsets,
		formatClock
	} from '#lib/audiobook/timeline.js';
	import { audio } from '#lib/state/audio.svelte.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link, route } from '#lib/shell/link.js';
	import { formatRuntime, joinMeta } from '#lib/media/format.js';

	let { data } = $props();
	const book = $derived(data.book);

	onDestroy(shell.runArtUnderBar());

	let tab = $state('chapters');
	let menuOpen = $state(false);
	let confirmDelete = $state(false);
	let sources = $state<string[]>([]);
	let position = $derived(data.position);

	// A primitive, so a reload of the same book (invalidateAll) doesn't reset the tab.
	const bookId = $derived(data.book.id);
	// A transcript search hit links to its moment; the page offers to play from there.
	let linked = $state<{ fileId: string; seconds: number } | null>(null);
	$effect(() => {
		void bookId;
		const params = page.url.searchParams;
		untrack(() => {
			linked = linkedMoment(params, files);
			tab = params.get('tab') ?? (linked && data.status.has_audio_transcript ? 'text' : 'chapters');
			menuOpen = confirmDelete = false;
		});
	});

	const files = $derived(playerFiles(data.files));
	const mine = $derived(audio.book?.id === book.id);
	const resume = $derived(resumeState(position, files));
	const total = $derived(files.reduce((a, f) => a + f.duration, 0) || book.duration_seconds || 0);
	const progress = $derived(
		mine ? (audio.total ? (audio.globalTime / audio.total) * 100 : null) : (resume?.percent ?? null)
	);
	const hasEbook = $derived((book.formats?.length ?? 0) > 0);
	const here = $derived(mine && audio.file ? { fileId: audio.file.id, seconds: audio.time } : null);
	const globalFor = (fileId: string | null, s: number) => {
		const i = fileId ? files.findIndex((f) => f.id === fileId) : -1;
		return i < 0 ? s : (fileOffsets(files.map((f) => f.duration))[i] ?? 0) + s;
	};

	const readChapters = $derived(
		mine
			? audio.visibleChapters
			: chaptersFrom(
					data.chapters,
					sources.length ? sources : chapterSources(data.chapters).slice(0, 1)
				)
	);

	// The player keeps the chapters it loaded with; edits and detection jobs
	// arrive here through invalidateAll.
	$effect(() => {
		const list = data.chapters;
		if (audio.book?.id === book.id) audio.setChapters(list);
	});

	// A save while this page is open moves the Resume point.
	$effect(() => {
		if (!audio.savedAt || audio.book?.id !== book.id) return;
		api.getAudioPosition(book.id).then(
			(p) => (position = p),
			() => {}
		);
	});

	const tabs = $derived([
		{ id: 'chapters', label: 'Chapters' },
		{ id: 'bookmarks', label: 'Bookmarks' },
		...(data.status.has_audio_transcript ? [{ id: 'text', label: 'Read along' }] : []),
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	async function listen(at?: { fileId: string; seconds: number }, open = true) {
		if (files.length === 0) return toasts.error('This audiobook has no playable files');
		// load() sets the book before its first await, so the player can open
		// while the stream is still buffering.
		const started = audio.load(playerBook(book), files, { at });
		if (open) audio.expanded = true;
		await started;
		if (audio.error) toasts.error(audio.error);
	}

	function playAt(fileId: string, seconds: number) {
		if (mine) audio.seekFile(fileId, seconds);
		else void listen({ fileId, seconds }, false);
	}

	function jumpTo(fileId: string, seconds: number) {
		linked = null;
		playAt(fileId, seconds);
	}

	const fullCast = $derived(
		auth.isAdmin && hasEbook && data.status.full_cast_available && data.status.has_ebook_segments
	);
</script>

<svelte:head><title>{book.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title={book.title}
		poster={book.cover_url}
		back={{ label: 'Audiobooks', href: link('/audiobooks') }}
		facts={[
			joinMeta(
				book.authors.map((a) => a.name).join(', '),
				book.narrator && `Read by ${book.narrator}`,
				total ? formatRuntime(Math.round(total / 60)) : null,
				book.series_name &&
					`${book.series_name}${book.series_index != null ? ` #${book.series_index}` : ''}`
			),
			genreLinks('/audiobooks', book.genres?.slice(0, 3))
		]}
		overview={book.description}
		{progress}
	>
		{#snippet pills()}
			{#if book.is_abridged}<span class="pill">Abridged</span>{/if}
			{#if mine && audio.chapter?.title}<span class="pill">
					{audio.playing ? 'Playing' : 'Paused'} · {audio.chapter.title}
				</span>{/if}
		{/snippet}
		{#snippet actions()}
			{#if linked}
				<button class="btn btn-primary big" onclick={() => jumpTo(linked!.fileId, linked!.seconds)}>
					<Play size={18} fill="currentColor" /> Play from {formatClock(
						globalFor(linked.fileId, linked.seconds)
					)}
				</button>
			{:else if mine}
				<button class="btn btn-primary big" onclick={() => audio.toggle()}>
					{#if audio.playing}<Pause size={18} fill="currentColor" /> Pause{:else}<Play
							size={18}
							fill="currentColor"
						/> Play{/if}
				</button>
				<button class="btn btn-ghost big" onclick={() => (audio.expanded = true)}>
					<Headphones size={18} /> Open player
				</button>
			{:else if files.length}
				<button class="btn btn-primary big" onclick={() => listen()}>
					<Play size={18} fill="currentColor" />
					{resume ? `Resume · ${resume.left}` : 'Listen'}
				</button>
			{/if}
			<div class="more">
				<button
					class="icon-btn ringed big-icon"
					aria-label="More actions"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					onclick={() => (menuOpen = !menuOpen)}
				>
					<Ellipsis size={22} />
				</button>
				<Menu open={menuOpen} onClose={() => (menuOpen = false)} label="More actions" align="start">
					{#if files.length && (resume || mine)}
						<button
							role="menuitem"
							onclick={() =>
								mine ? audio.seekGlobal(0) : listen({ fileId: files[0].id, seconds: 0 })}
						>
							Listen from the beginning
						</button>
					{/if}
					<button role="menuitem" onclick={() => (tab = 'bookmarks')}>Bookmarks</button>
					{#if fullCast}
						<a role="menuitem" href={route('/audiobooks/[id]/cast', { id: book.id })}>
							Full-cast version
						</a>
					{/if}
					{#if auth.canManage}
						<hr />
						<button role="menuitem" onclick={() => (tab = 'manage')}>
							Manage files and chapters
						</button>
						{#if auth.isAdmin}
							<hr />
							<button role="menuitem" class="danger" onclick={() => (confirmDelete = true)}>
								Delete from library…
							</button>
						{/if}
					{/if}
				</Menu>
			</div>
		{/snippet}
	</DetailHero>

	{#if hasEbook}<SyncOffer
			bookId={book.id}
			{globalFor}
			current={mine ? audio.globalTime : (resume?.global ?? 0)}
			onlisten={(at) => listen(at)}
		/>{/if}

	<Tabs {tabs} bind:value={tab} label="Audiobook sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'chapters'}
			<div class="pad">
				{#if mine}
					<ChapterList
						chapters={data.chapters}
						bind:sources={audio.sources}
						currentId={audio.chapter?.id ?? null}
						onjump={(c) => playAt(c.file_id, c.start_seconds)}
					/>
				{:else}
					<ChapterList
						chapters={data.chapters}
						bind:sources
						onjump={(c) => playAt(c.file_id, c.start_seconds)}
					/>
				{/if}
			</div>
		{:else if tab === 'bookmarks'}
			<div class="pad">
				<BookmarkList
					bookId={book.id}
					{here}
					{globalFor}
					onjump={(b) =>
						b.audiobook_file_id
							? playAt(b.audiobook_file_id, b.position_seconds)
							: mine
								? audio.seekGlobal(b.position_seconds)
								: listen(undefined, false)}
				/>
			</div>
		{:else if tab === 'text'}
			<div class="pad reading">
				<ReadAlong
					bookId={book.id}
					fileId={mine && !linked ? (audio.file?.id ?? null) : (linked?.fileId ?? null)}
					time={mine && !linked ? audio.time : (linked?.seconds ?? 0)}
					chapters={readChapters}
					{globalFor}
					onjump={jumpTo}
				/>
			</div>
		{:else if tab === 'manage' && auth.canManage}
			<div class="pad">
				<AudiobookManage
					{book}
					files={data.files}
					chapters={data.chapters}
					status={data.status}
					{here}
					onplay={playAt}
				/>
			</div>
		{/if}
	</div>
</div>

{#if confirmDelete}
	<Confirm
		title="Delete {book.title}?"
		message="This removes the book and its files from disk, with its bookmarks and listening progress. This can't be undone."
		confirmLabel="Delete audiobook"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deleteBook(book.id);
			if (audio.book?.id === book.id) audio.stop();
			toasts.show(`Deleted ${book.title}`);
			await goto(link('/audiobooks'));
			await invalidateAll();
		}}
	/>
{/if}

<style>
	.detail {
		padding-bottom: 48px;
	}
	.big {
		min-height: 48px;
		padding: 0 24px;
		font-size: var(--fs-lg);
	}
	.big-icon {
		width: 48px;
		height: 48px;
	}
	.more {
		position: relative;
	}
	.panel {
		padding-top: 24px;
	}
	.pad {
		padding-inline: var(--gutter);
	}
	.reading {
		max-width: 860px;
	}
</style>
