<script lang="ts">
	import { goto } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Check from '@lucide/svelte/icons/check';
	import FolderCog from '@lucide/svelte/icons/folder-cog';
	import ListPlus from '@lucide/svelte/icons/list-plus';
	import Star from '@lucide/svelte/icons/star';
	import { toasts } from '@koblibs/ui';
	import BookHero from '#lib/books/BookHero.svelte';
	import ShelfPicker from '#lib/books/ShelfPicker.svelte';
	import FactGrid from '#lib/ui/FactGrid.svelte';
	import { facts } from '#lib/ui/facts.js';
	import MoreMenu from '#lib/ui/MoreMenu.svelte';
	import Stars from '#lib/ui/Stars.svelte';
	import { joinMeta } from '#lib/media/format.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link } from '#lib/shell/link.js';
	import {
		finishedBook,
		manageTitle,
		rateTitle,
		shelvedBook,
		wantBookTitle,
		type DiscoverTitle,
		type Listed
	} from './discoverDetail.js';

	/** A book that isn't in the library yet, on the same page as one that is. */
	let {
		provider,
		providerId,
		title: t
	}: { provider: string; providerId: string; title: DiscoverTitle } = $props();

	onDestroy(shell.runArtUnderBar());

	const listed = $derived<Listed>({ kind: 'book', provider, providerId, title: t });
	let busy = $state<'want' | 'other' | null>(null);
	let rating = $state(false);
	let shelving = $state(false);
	let shelvedAt = '';

	const open = (href: string) => goto(href, { replace: true });

	async function run(
		what: (t: Listed) => Promise<string>,
		failed: string,
		as: 'want' | 'other' = 'other',
		done?: string
	) {
		if (busy) return;
		busy = as;
		try {
			const href = await what(listed);
			if (done) toasts.show(done);
			await open(href);
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = null;
		}
	}
</script>

<div class="detail">
	<BookHero
		title={t.title}
		cover={t.posterUrl}
		back={{ label: 'Home', href: link('/') }}
		facts={joinMeta(
			t.year,
			t.pageCount ? `${t.pageCount} pages` : null,
			t.genres.slice(0, 3).join(', ')
		)}
		overview={t.description}
	>
		{#snippet byline()}{#if t.authors.length}by {t.authors.join(', ')}{/if}{/snippet}
		{#snippet pills()}
			{#if t.rating != null || auth.canManage}
				<Stars
					community={t.rating}
					scale={5}
					count={t.ratingCount}
					onrate={auth.canManage
						? (stars) => stars && run((b) => rateTitle(b, stars), 'Could not save your rating')
						: undefined}
					bind:rating
				/>
			{/if}
		{/snippet}
		{#snippet actions()}
			{#if auth.canManage}
				<button
					class="btn btn-primary"
					disabled={busy !== null}
					onclick={() =>
						run(wantBookTitle, `Could not want ${t.title}`, 'want', `Wanted ${t.title}`)}
				>
					<Bookmark size={18} />
					{busy === 'want' ? 'Adding…' : 'Want'}
				</button>
				<button class="btn btn-ghost" disabled={busy !== null} onclick={() => (shelving = true)}>
					<ListPlus size={18} /> Add to shelf
				</button>
				<button
					class="btn btn-ghost"
					disabled={busy !== null}
					onclick={() => run(finishedBook, `Could not mark ${t.title} as finished`)}
				>
					<Check size={18} /> Mark as finished
				</button>
				<MoreMenu>
					<button role="menuitem" onclick={() => (rating = true)}><Star size={18} /> Rate…</button>
					<button role="menuitem" onclick={() => run(manageTitle, `Could not open ${t.title}`)}>
						<FolderCog size={18} /> Manage
					</button>
				</MoreMenu>
			{/if}
		{/snippet}
	</BookHero>
	<div class="pad">
		<FactGrid
			text={t.description}
			facts={facts(
				[t.authors.length > 1 ? 'Authors' : 'Author', t.authors.join(', ')],
				['Publisher', t.publisher],
				['Pages', t.pageCount?.toLocaleString()],
				['Genres', t.genres.join(', ')],
				['ISBN', t.isbn]
			)}
		/>
	</div>
</div>

{#if shelving}
	<ShelfPicker
		put={async (shelfId) => (shelvedAt = await shelvedBook(listed, shelfId))}
		onClose={() => (shelving = false)}
		onDone={() => void open(shelvedAt)}
	/>
{/if}

<style>
	.detail {
		--gutter: clamp(16px, 3vw, 48px);
		padding-bottom: 64px;
	}
	.pad {
		padding: 8px var(--gutter) 0;
	}
</style>
