<script lang="ts">
	import { goto } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import BookmarkPlus from '@lucide/svelte/icons/bookmark-plus';
	import Plus from '@lucide/svelte/icons/plus';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Play from '@lucide/svelte/icons/play';
	import DetailHero from '#lib/ui/DetailHero.svelte';
	import { StatusPill, toasts } from '@koblibs/ui';
	import Stars from '#lib/ui/Stars.svelte';
	import DiscoverSeasons from '#lib/library/DiscoverSeasons.svelte';
	import CastStrip from '#lib/library/CastStrip.svelte';
	import {
		libraryHref,
		parseDiscoverDetail,
		seasonLabel,
		seasonWantMessage,
		wantEpisode,
		wantSeason,
		wantTitle,
		watchlistTitle,
		type DiscoverSeason
	} from '#lib/library/discoverDetail.js';
	import { formatRuntime, joinMeta } from '#lib/media/format.js';
	import { statusPill } from '#lib/media/status.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
	import { discoverPlay } from '#lib/player/stream/links.js';
	import { shell } from '#lib/state/shell.svelte.js';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	const t = $derived(parseDiscoverDetail(data.detail));
	const kind = $derived(data.mediaType);
	const video = $derived(kind === 'movie' || kind === 'tv');
	const libHref = $derived(
		data.detail.library_id ? libraryHref(kind, data.detail.library_id) : null
	);
	const pill = $derived(
		data.detail.library_id ? statusPill(!!data.detail.is_in_library, data.detail.want_status) : null
	);
	// Streams through kobload; the first play adds the title to the library.
	const play = $derived(
		video && !libHref && !auth.isKids && status.stats?.kobload_configured
			? discoverPlay(kind, data.provider, data.providerId, t)
			: null
	);

	shell.overArt = true;
	shell.solidAfter = 120;
	onDestroy(() => shell.reset());

	let busy = $state<'want' | 'list' | null>(null);
	let tint = $state<string>();

	async function act(which: 'want' | 'list') {
		busy = which;
		try {
			const href =
				which === 'want'
					? await wantTitle(kind, t)
					: await watchlistTitle(kind as 'movie' | 'tv', data.provider, data.providerId, t);
			toasts.show(which === 'want' ? `Wanted ${t.title}` : `Added ${t.title} to your watchlist`);
			await goto(href);
		} catch (e) {
			toasts.error(
				which === 'want' ? `Could not want ${t.title}` : 'Could not add to your watchlist',
				e
			);
		} finally {
			busy = null;
		}
	}

	async function onWantEpisode(season: number, episode: number) {
		try {
			const href = await wantEpisode(data.provider, data.providerId, t, season, episode);
			toasts.show(`Wanted S${season} E${episode}`, {
				action: { label: 'Open show', run: () => void goto(href) }
			});
		} catch (e) {
			toasts.error('Could not want that episode', e);
		}
	}

	async function onWantSeason(s: DiscoverSeason) {
		try {
			const { href, result } = await wantSeason(data.provider, data.providerId, t, s.season_number);
			toasts.show(seasonWantMessage(seasonLabel(s), result), {
				action: { label: 'Open show', run: () => void goto(href) }
			});
		} catch (e) {
			toasts.error(`Could not want ${seasonLabel(s)}`, e);
		}
	}

	const facts = $derived(
		kind === 'book'
			? joinMeta(t.authors.join(', '), t.year, t.pageCount ? `${t.pageCount} pages` : null)
			: joinMeta(
					t.year,
					t.network,
					t.contentRating,
					formatRuntime(t.runtime),
					t.genres.slice(0, 3).join(', ')
				)
	);
	const wantLabel = $derived(kind === 'tv' ? 'Want all episodes' : 'Want');
</script>

<svelte:head><title>{t.title} · kobbler</title></svelte:head>

<div class="detail" style:--gutter="clamp(16px, 3vw, 48px)">
	<DetailHero
		title={t.title}
		backdrop={t.backdropUrl}
		poster={t.posterUrl}
		logo={t.logoUrl}
		back={{ label: 'Discover', href: link('/') }}
		{facts}
		overview={t.description}
		bind:tint
	>
		{#snippet pills()}
			{#if pill}<StatusPill {...pill} />{/if}
			{#if t.status}<span class="pill">{t.status}</span>{/if}
		{/snippet}
		{#snippet actions()}
			{#if libHref}
				<a class="btn btn-primary big" href={libHref}>
					Open in your library <ArrowRight size={18} />
				</a>
			{:else}
				{#if play}
					<a class="btn btn-primary big" href={play.href}>
						<Play size={18} fill="currentColor" />
						{play.label}
					</a>
				{/if}
				{#if auth.canManage}
					<button
						class="btn big"
						class:btn-primary={!play}
						class:btn-ghost={!!play}
						disabled={busy !== null}
						onclick={() => act('want')}
					>
						<Plus size={18} />{busy === 'want' ? 'Adding…' : wantLabel}
					</button>
					{#if video}
						<button
							class="btn btn-ghost big"
							disabled={busy !== null}
							onclick={() => act('list')}
							title="Keep it on your list to stream later, without downloading it"
						>
							<BookmarkPlus size={18} />{busy === 'list' ? 'Adding…' : 'Watchlist'}
						</button>
					{/if}
				{/if}
			{/if}
		{/snippet}
	</DetailHero>

	<div class="body">
		{#if t.rating != null}
			<div class="facts">
				<Stars community={t.rating} scale={kind === 'book' ? 5 : 10} count={t.ratingCount} />
				{#if kind === 'book'}
					<dl>
						{#if t.publisher}<dt>Publisher</dt>
							<dd>{t.publisher}</dd>{/if}
						{#if t.isbn}<dt>ISBN</dt>
							<dd>{t.isbn}</dd>{/if}
					</dl>
				{:else if t.releaseDate}
					<dl>
						<dt>Released</dt>
						<dd>
							{new Date(t.releaseDate).toLocaleDateString('en-GB', {
								day: 'numeric',
								month: 'long',
								year: 'numeric'
							})}
						</dd>
					</dl>
				{/if}
			</div>
		{/if}
		{#if kind === 'tv'}
			<DiscoverSeasons
				provider={data.provider}
				providerId={data.providerId}
				seasons={t.seasons}
				canWant={auth.canManage}
				{onWantEpisode}
				{onWantSeason}
			/>
		{/if}
	</div>
	<CastStrip cast={t.cast} />
</div>

<style>
	.detail {
		padding-bottom: 64px;
	}
	.body {
		padding: 28px var(--gutter) 0;
		display: flex;
		flex-direction: column;
		gap: 28px;
	}
	:global(.big) {
		min-height: 48px;
		padding: 0 24px;
		font-size: var(--fs-lg);
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 24px;
		margin: 16px 0 0;
	}
	dt {
		color: var(--text-lo);
	}
	dd {
		margin: 0;
	}
</style>
