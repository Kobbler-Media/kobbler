<script lang="ts">
	import { goto } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import { toasts } from '@koblibs/ui';
	import BookHero from '#lib/books/BookHero.svelte';
	import FactGrid from '#lib/ui/FactGrid.svelte';
	import { facts } from '#lib/ui/facts.js';
	import Stars from '#lib/ui/Stars.svelte';
	import { joinMeta } from '#lib/media/format.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link } from '#lib/shell/link.js';
	import { wantTitle, type DiscoverTitle } from './discoverDetail.js';

	/** A book that isn't in the library yet, on the same page as one that is. */
	let { title: t }: { title: DiscoverTitle } = $props();

	shell.overArt = true;
	onDestroy(() => shell.reset());

	let busy = $state(false);

	async function want() {
		busy = true;
		try {
			const href = await wantTitle('book', t);
			toasts.show(`Wanted ${t.title}`);
			await goto(href, { replace: true });
		} catch (e) {
			toasts.error(`Could not want ${t.title}`, e);
		} finally {
			busy = false;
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
			{#if t.rating != null}<Stars community={t.rating} scale={5} count={t.ratingCount} />{/if}
		{/snippet}
		{#snippet actions()}
			{#if auth.canManage}
				<button class="btn btn-primary" disabled={busy} onclick={want}>
					{busy ? 'Adding…' : 'Add to Wanted'}
				</button>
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

<style>
	.detail {
		--gutter: clamp(16px, 3vw, 48px);
		padding-bottom: 64px;
	}
	.pad {
		padding: 8px var(--gutter) 0;
	}
	.btn-primary {
		min-height: 48px;
		padding: 0 24px;
		font-size: var(--fs-lg);
	}
</style>
