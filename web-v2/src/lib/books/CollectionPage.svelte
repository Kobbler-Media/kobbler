<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { onDestroy, type Snippet } from 'svelte';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import * as api from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import BookHero from './BookHero.svelte';
	import BookGrid from './BookGrid.svelte';
	import ProviderLinks from './ProviderLinks.svelte';
	import CollectionManage from './CollectionManage.svelte';
	import { Tabs, Menu, Confirm, StatusPill, toasts } from '@koblibs/ui';
	import ReleaseDialog from '#lib/acquire/ReleaseDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { chasing, inLibrary, missing } from './want.js';
	import { isWanting } from '#lib/media/status.js';
	import { OPS, plural, type Kind } from './collection.js';
	import type { CollectionEntity } from './collectionEdit.js';

	let {
		kind,
		entity,
		books,
		cover,
		facts,
		overview,
		meta = 'author',
		byline,
		list
	}: {
		kind: Kind;
		entity: CollectionEntity & { auto_want_mode?: string; identifiers?: Record<string, string> };
		books: Book[];
		cover?: string | null;
		facts?: string;
		overview?: string | null;
		meta?: 'author' | 'series';
		byline?: Snippet;
		/** In place of the plain grids. */
		list?: Snippet;
	} = $props();

	onDestroy(shell.runArtUnderBar());

	let tab = $state('books');
	let menuOpen = $state(false);
	let dialog = $state<'' | 'delete' | 'releases'>('');

	$effect(() => {
		void entity.id;
		tab = page.url.searchParams.get('tab') ?? 'books';
		menuOpen = false;
		dialog = '';
	});

	const ops = $derived(OPS[kind]);
	const owned = $derived(books.filter(inLibrary));
	const others = $derived(books.filter((b) => !inLibrary(b)));
	const nMissing = $derived(missing(books).length);
	const nChasing = $derived(chasing(books).length);
	const wanting = $derived(
		isWanting(entity.auto_want_mode)
			? ops.modes.find((m) => m.id === entity.auto_want_mode)?.label
			: undefined
	);
	const canReleases = $derived(auth.canManage && !!status.stats?.kobload_configured);
	const tabs = $derived([
		{ id: 'books', label: 'Books' },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]);

	async function act(fn: () => Promise<unknown>, done: string | ((r: unknown) => string)) {
		try {
			const r = await fn();
			toasts.show(typeof done === 'string' ? done : done(r));
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		}
	}
</script>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<BookHero
		title={entity.name}
		{cover}
		round={kind === 'author'}
		eyebrow={kind === 'author' ? 'Author' : 'Series'}
		back={kind === 'author'
			? { label: 'Authors', href: link('/authors') }
			: { label: 'Series', href: link('/series') }}
		{facts}
		{overview}
		{byline}
	>
		{#snippet links()}
			<ProviderLinks identifiers={entity.identifiers} {kind} />
		{/snippet}
		{#snippet pills()}
			{#if auth.canManage && wanting}<StatusPill label="Wanting: {wanting}" tone="want" />{/if}
		{/snippet}
		{#snippet actions()}
			{#if auth.canManage}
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
					<Menu
						open={menuOpen}
						onClose={() => (menuOpen = false)}
						label="More actions"
						align="start"
					>
						<button
							role="menuitem"
							disabled={nMissing === 0}
							onclick={() =>
								act(
									() => ops.wantAll(entity.id),
									(n) => `Wanted ${plural(n as number, 'book')}`
								)}
						>
							Want all missing books
						</button>
						{#if nChasing}<button role="menuitem" onclick={() => (tab = 'manage')}>
								Stop wanting all…
							</button>{/if}
						{#if canReleases}<button role="menuitem" onclick={() => (dialog = 'releases')}>
								Search releases…
							</button>{/if}
						{#if entity.identifiers?.hardcover}
							<button
								role="menuitem"
								onclick={() =>
									act(
										() => ops.refresh(entity.id),
										(r) => (r as { message?: string })?.message || 'Refreshing metadata'
									)}
							>
								Refresh metadata
							</button>
						{/if}
						<button role="menuitem" onclick={() => (tab = 'manage')}>Want, edit and match</button>
						{#if auth.isAdmin}
							<hr />
							<button role="menuitem" class="danger" onclick={() => (dialog = 'delete')}>
								Delete {ops.noun}…
							</button>
						{/if}
					</Menu>
				</div>
			{/if}
		{/snippet}
	</BookHero>

	<Tabs {tabs} bind:value={tab} label="{kind === 'author' ? 'Author' : 'Series'} sections" />

	<div class="panel" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'manage' && auth.canManage}
			<CollectionManage
				{kind}
				{entity}
				{books}
				{canReleases}
				onReleases={() => (dialog = 'releases')}
			/>
		{:else}
			{#if books.length === 0}
				<p class="empty">No books yet.</p>
			{:else if list}
				{@render list()}
			{:else if owned.length}
				<section>
					<h2>In your library <span class="muted">{owned.length}</span></h2>
					<BookGrid books={owned} {meta} badge="none" />
				</section>
			{/if}
			{#if !list && others.length}
				<section>
					<h2>Not in your library <span class="muted">{others.length}</span></h2>
					<BookGrid books={others} {meta} wanting />
				</section>
			{/if}
		{/if}
	</div>
</div>

{#if dialog === 'releases'}
	<ReleaseDialog
		entityTitle={entity.name}
		scopeLabel="book"
		searchFn={(q, scope) => api.searchLibraryReleases({ q, scope })}
		queueFn={async (release) => {
			await api.downloadToLibrary({ release });
			await invalidateAll();
		}}
		onClose={() => (dialog = '')}
	/>
{:else if dialog === 'delete'}
	<Confirm
		title="Delete {entity.name}?"
		message={kind === 'author'
			? `The author is removed. Books stay in the library without this author.`
			: `The series is removed. Its books stay in the library.`}
		confirmLabel="Delete {ops.noun}"
		onCancel={() => (dialog = '')}
		onConfirm={async () => {
			await ops.remove(entity.id);
			toasts.show(`Deleted ${entity.name}`);
			await goto(kind === 'author' ? link('/authors') : link('/series'));
		}}
	/>
{/if}

<style>
	.detail {
		padding-bottom: 64px;
	}
	.big-icon {
		width: 48px;
		height: 48px;
	}
	.more {
		position: relative;
	}
	.panel {
		padding: 28px var(--gutter) 0;
		display: flex;
		flex-direction: column;
		gap: 40px;
	}
	h2 {
		font-size: var(--fs-xl);
		margin-bottom: 16px;
	}
	h2 .muted {
		font-weight: 500;
		margin-left: 6px;
	}
</style>
