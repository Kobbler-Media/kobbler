<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, untrack } from 'svelte';
	import BookOpen from '@lucide/svelte/icons/book-open';
	import ListPlus from '@lucide/svelte/icons/list-plus';
	import Headphones from '@lucide/svelte/icons/headphones';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import BookHero from '#lib/books/BookHero.svelte';
	import ReadingCard from '#lib/books/ReadingCard.svelte';
	import ShelfPicker from '#lib/books/ShelfPicker.svelte';
	import DevicePicker from '#lib/books/DevicePicker.svelte';
	import BookManage from '#lib/books/manage/BookManage.svelte';
	import TitleEditor from '#lib/library/editor/TitleEditor.svelte';
	import { bookAdapter } from '#lib/library/editor/bookAdapter.js';
	import {
		authorNames,
		bookCover,
		bookTile,
		bySeriesIndex,
		readableFormats,
		seriesIndex
	} from '#lib/books/tiles.js';
	import { membershipsOf } from '#lib/books/memberships.js';
	import ProviderLinks from '#lib/books/ProviderLinks.svelte';
	import { readingLabel, readLabel } from '#lib/books/reading.js';
	import { Tabs, Menu, Confirm, StatusPill, toasts } from '@koblibs/ui';
	import { genreLinks } from '#lib/media/genres.js';
	import FactGrid from '#lib/ui/FactGrid.svelte';
	import { facts, longDate } from '#lib/ui/facts.js';
	import Rail from '#lib/ui/Rail.svelte';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import EndTile from '#lib/ui/EndTile.svelte';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link, route } from '#lib/shell/link.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import { isActivelyWanted, statusPill } from '#lib/media/status.js';

	let { data } = $props();
	const b = $derived(data.book);

	onDestroy(shell.runArtUnderBar());

	// A primitive, so a reload of the same book (invalidateAll) doesn't reset the tab.
	const bookId = $derived(b.id);
	let tab = $state('overview');
	let menuOpen = $state(false);
	let dialog = $state<'' | 'delete' | 'releases' | 'shelf' | 'devices' | 'edit' | 'match'>('');

	$effect(() => {
		void bookId;
		untrack(() => {
			tab = page.url.searchParams.get('tab') ?? 'overview';
			menuOpen = false;
			dialog = '';
		});
	});

	const inLibrary = $derived(b.is_in_library !== false);
	const readable = $derived(inLibrary && readableFormats(b.formats).length > 0);
	const wanted = $derived(isActivelyWanted(b.want_status));
	const pill = $derived(inLibrary ? null : statusPill(false, b.want_status));
	const canReleases = $derived(auth.canManage && !!status.stats?.kobload_configured);
	const progress = $derived(
		data.reading?.status !== 'finished' ? data.reading?.progress_percent : null
	);
	const readHref = $derived(route('/books/[id]/read', { id: b.id }));
	const year = $derived(b.pubdate ? new Date(b.pubdate).getFullYear() : null);
	const seriesBooks = $derived([...data.series].sort(bySeriesIndex));
	const memberships = $derived(membershipsOf(b));

	const about = $derived(
		facts(
			[
				b.authors.length > 1 ? 'Authors' : 'Author',
				b.authors.every((a) => a.id)
					? b.authors.map((a) => ({
							text: a.name,
							href: route('/authors/[id]', { id: a.id! })
						}))
					: authorNames(b)
			],
			[
				'Series',
				memberships.map((m) => ({
					text: `${m.series_name}${m.series_index != null ? ` #${seriesIndex(m.series_index)}` : ''}`,
					href: route('/series/[id]', { id: m.series_id })
				}))
			],
			['Publisher', b.publisher],
			['Published', longDate(b.pubdate)],
			['Pages', b.page_count?.toLocaleString()],
			['Language', b.language],
			['Genres', genreLinks('/books', b.genres)],
			[
				'Formats',
				b.formats.length > 0 && joinMeta(b.formats.join(', '), formatBytes(b.size_bytes))
			],
			['Added', longDate(b.created_at)]
		)
	);

	const tabs = $derived([
		{ id: 'overview', label: 'Overview' },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	async function setStatus(s: string, done: string) {
		try {
			await api.updateReadingData(b.id, { status: s });
			toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not update your reading status', e);
		}
	}

	async function want() {
		try {
			await api.wantBook(b.id);
			toasts.show('Added to Wanted');
			await invalidateAll();
		} catch (e) {
			toasts.error('Could not add to Wanted', e);
		}
	}
</script>

<svelte:head><title>{b.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<BookHero
		title={b.title}
		cover={bookCover(b)}
		back={{ label: 'Books', href: link('/books') }}
		facts={[
			joinMeta(
				year,
				b.page_count ? `${b.page_count} pages` : null,
				readableFormats(b.formats).join(', ')
			),
			genreLinks('/books', b.genres?.slice(0, 3))
		]}
		overview={b.description}
		{progress}
	>
		{#snippet byline()}
			{#if b.authors.length}
				by {#each b.authors as a, i (a.id ?? a.name)}{#if i},
					{/if}{#if a.id}<a href={route('/authors/[id]', { id: a.id })}>
							{a.name}
						</a>{:else}{a.name}{/if}{/each}
			{/if}
			{#if b.series_id && b.series_name}
				<span class="series">
					{b.series_index != null ? `Book ${seriesIndex(b.series_index)} of ` : ''}<a
						href={route('/series/[id]', { id: b.series_id })}
					>
						{b.series_name}
					</a>
				</span>
			{/if}
		{/snippet}
		{#snippet pills()}
			{#if pill}<StatusPill {...pill} />{:else if data.reading?.status}<StatusPill
					label={readingLabel(data.reading.status)}
					tone={data.reading.status === 'finished' ? 'ok' : 'quiet'}
				/>{/if}
		{/snippet}
		{#snippet actions()}
			{#if readable}
				<a class="btn btn-primary big" href={readHref}>
					<BookOpen size={18} />
					{readLabel(data.reading)}
				</a>
			{:else if b.has_audiobook}
				<a class="btn btn-primary big" href={route('/audiobooks/[id]', { id: b.id })}>
					<Headphones size={18} /> Listen
				</a>
			{:else if auth.canManage && !inLibrary && !wanted}
				<button class="btn btn-primary big" onclick={want}>Add to Wanted</button>
			{:else if canReleases && !inLibrary}
				<button class="btn btn-primary big" onclick={() => (dialog = 'releases')}>
					Search releases
				</button>
			{/if}
			{#if readable && b.has_audiobook}
				<a class="btn btn-ghost big" href={route('/audiobooks/[id]', { id: b.id })}>
					<Headphones size={18} /> Listen
				</a>
			{/if}
			{#if inLibrary}
				<button class="btn btn-ghost big" onclick={() => (dialog = 'shelf')}>
					<ListPlus size={18} /> Add to shelf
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
					{#if data.reading?.status === 'finished'}
						<button role="menuitem" onclick={() => setStatus('', 'Marked as not read')}>
							Mark as not read
						</button>
					{:else}
						<button role="menuitem" onclick={() => setStatus('finished', 'Marked as finished')}>
							Mark as finished
						</button>
					{/if}
					{#if readable}
						<a role="menuitem" href={api.getBookFileUrl(b.id)} download>Download the book</a>
					{/if}
					{#if inLibrary}<button role="menuitem" onclick={() => (dialog = 'devices')}>
							Send to devices…
						</button>{/if}
					{#if auth.canManage}
						<hr />
						{#if canReleases}<button role="menuitem" onclick={() => (dialog = 'releases')}>
								Search releases…
							</button>{/if}
						<button role="menuitem" onclick={() => (dialog = 'edit')}>Edit details…</button>
						<button role="menuitem" onclick={() => (dialog = 'match')}>Fix match…</button>
						<button role="menuitem" onclick={() => (tab = 'manage')}>
							Manage files and devices
						</button>
						{#if auth.isAdmin}
							<hr />
							<button role="menuitem" class="danger" onclick={() => (dialog = 'delete')}>
								Delete from library…
							</button>
						{/if}
					{/if}
				</Menu>
			</div>
		{/snippet}
	</BookHero>

	<Tabs {tabs} bind:value={tab} label="Book sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'manage' && auth.canManage}
			<div class="pad">
				<BookManage
					book={b}
					canSearchReleases={canReleases}
					onReleases={() => (dialog = 'releases')}
					onEdit={() => (dialog = 'edit')}
					onMatch={() => (dialog = 'match')}
				/>
			</div>
		{:else}
			<div class="overview pad">
				<ReadingCard
					bookId={b.id}
					reading={data.reading}
					community={b.rating}
					communityCount={b.rating_count}
				/>
				<div class="about">
					<FactGrid facts={about} />
					<ProviderLinks identifiers={b.identifiers} kind="book" />
				</div>
			</div>
			{#if b.series_id && seriesBooks.length > 1}
				<div class="rail">
					<Rail title="More in {b.series_name}">
						{#each seriesBooks as s (s.id)}
							<PosterCard tile={bookTile(s, 'series')} badge="none" />
						{/each}
						<EndTile href={route('/series/[id]', { id: b.series_id })} label="Whole series" />
					</Rail>
				</div>
			{/if}
		{/if}
	</div>
</div>

{#if dialog === 'shelf'}
	<ShelfPicker bookIds={[b.id]} onClose={() => (dialog = '')} />
{:else if dialog === 'devices'}
	<DevicePicker bookIds={[b.id]} onClose={() => (dialog = '')} />
{:else if dialog === 'edit' || dialog === 'match'}
	<TitleEditor
		adapter={bookAdapter(b, false)}
		start={dialog === 'match' ? 'sources' : 'details'}
		onClose={() => (dialog = '')}
	/>
{:else if dialog === 'releases'}
	<ReleaseDialog
		entityTitle={b.title + (b.authors.length ? ` by ${authorNames(b)}` : '')}
		scopeLabel="book"
		searchFn={(q, scope) => api.searchBookReleases(b.id, q, scope)}
		smartSearchFn={() => api.searchBookReleases(b.id)}
		queueFn={async (r, source) => {
			await api.queueBookRelease(b.id, r, source);
			await invalidateAll();
		}}
		wantFn={inLibrary || wanted
			? undefined
			: async () => {
					await api.wantBook(b.id);
					await invalidateAll();
				}}
		onClose={() => (dialog = '')}
	/>
{:else if dialog === 'delete'}
	<Confirm
		title="Delete {b.title}?"
		message="This removes the book, its files and its place on shelves and devices. Reading history is lost too. This can't be undone."
		confirmLabel="Delete book"
		onCancel={() => (dialog = '')}
		onConfirm={async () => {
			await api.deleteBook(b.id);
			toasts.show(`Deleted ${b.title}`);
			await goto(link('/books'));
		}}
	/>
{/if}

<style>
	.detail {
		padding-bottom: 64px;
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
	.series {
		display: block;
		font-size: var(--fs-md);
		margin-top: 2px;
	}
	.panel {
		padding-top: 28px;
	}
	.pad {
		padding-inline: var(--gutter);
	}
	.overview {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 32px 48px;
		align-items: start;
	}
	.about {
		display: grid;
		gap: 16px;
		min-width: 0;
	}
	.rail {
		margin-top: 40px;
		padding-left: var(--gutter);
	}
	@media (max-width: 700px) {
		.big {
			padding: 0 18px;
		}
	}
	@media (max-width: 900px) {
		.overview {
			grid-template-columns: 1fr;
		}
	}
</style>
