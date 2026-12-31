<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Plus from '@lucide/svelte/icons/plus';
	import Play from '@lucide/svelte/icons/play';
	import { toasts } from '@koblibs/ui';
	import FactGrid from '#lib/ui/FactGrid.svelte';
	import { facts, longDate } from '#lib/ui/facts.js';
	import PeopleRail from '#lib/ui/PeopleRail.svelte';
	import Scores from '#lib/ui/Scores.svelte';
	import Stars from '#lib/ui/Stars.svelte';
	import TitlePage from '#lib/ui/TitlePage.svelte';
	import { formatRuntime, joinMeta } from '#lib/media/format.js';
	import { discoverPlay } from '#lib/player/stream/links.js';
	import StreamsButton from '#lib/player/stream/StreamsButton.svelte';
	import type { TitleExtras } from '#lib/api/discover.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { kept } from '#lib/state/kept.svelte.js';
	import { link } from '#lib/shell/link.js';
	import DiscoverSeasons from './DiscoverSeasons.svelte';
	import ExtraRails from './ExtraRails.svelte';
	import TrailerButton from './TrailerButton.svelte';
	import {
		castHref,
		listedSeasons,
		wantTitle,
		watchlistTitle,
		type DiscoverTitle
	} from './discoverDetail.js';
	import { canStream } from './streaming.js';

	/** A movie or show that isn't in the library yet, on the same page as one that is. */
	let {
		kind,
		provider,
		providerId,
		title: t,
		online: found
	}: {
		kind: 'movie' | 'tv';
		provider: string;
		providerId: string;
		title: DiscoverTitle;
		online: Promise<TitleExtras | null>;
	} = $props();

	const online = kept(
		() => `${kind}:${provider}:${providerId}`,
		() => found
	);

	const tv = $derived(kind === 'tv');
	// The first play adds the title to the library.
	const play = $derived(canStream() ? discoverPlay(kind, provider, providerId, t) : null);
	let tab = $derived(kind === 'tv' ? 'episodes' : 'overview');
	const season = $derived.by(() => {
		const asked = page.url.searchParams.get('season');
		const listed = listedSeasons(t.seasons).map((s) => s.season_number);
		return asked !== null && listed.includes(Number(asked)) ? Number(asked) : (listed[0] ?? 1);
	});

	let busy = $state<'want' | 'list' | null>(null);

	async function add(which: 'want' | 'list') {
		busy = which;
		try {
			const href =
				which === 'want'
					? await wantTitle(kind, t)
					: await watchlistTitle(kind, provider, providerId, t);
			toasts.show(which === 'want' ? `Wanted ${t.title}` : `Added ${t.title} to your watchlist`);
			await goto(href, { replace: true });
		} catch (e) {
			toasts.error(
				which === 'want' ? `Could not want ${t.title}` : 'Could not add to your watchlist',
				e
			);
		} finally {
			busy = null;
		}
	}

	function pickSeason(n: number) {
		const url = new URL(page.url.href);
		url.searchParams.set('season', String(n));
		void goto(url, { replace: true, reset: false });
	}
</script>

{#snippet rating()}
	<Stars inline community={t.rating} scale={10} count={t.ratingCount} />
	<Scores scores={online.current?.scores} />
{/snippet}

<TitlePage
	hero={{
		title: t.title,
		backdrop: t.backdropUrl,
		poster: t.posterUrl,
		logo: t.logoUrl,
		back: { label: 'Home', href: link('/') },
		facts: joinMeta(
			t.year,
			t.status,
			t.contentRating,
			t.network,
			tv ? null : formatRuntime(t.runtime),
			t.genres.slice(0, 3).join(', ')
		),
		overview: t.description
	}}
	rating={t.rating != null || online.current?.scores ? rating : undefined}
	tabs={tv
		? [
				{ id: 'episodes', label: 'Episodes' },
				{ id: 'overview', label: 'Overview' }
			]
		: [{ id: 'overview', label: 'Overview' }]}
	bind:tab
	label={tv ? 'Show sections' : 'Movie sections'}
>
	{#snippet actions()}
		{#if play}
			<a class="btn btn-primary" href={play.href}>
				<Play size={18} fill="currentColor" />
				{play.label}
			</a>
			<StreamsButton href={play.href} title={t} />
		{/if}
		{#if online.current?.trailer}<TrailerButton trailer={online.current.trailer} />{/if}
		{#if auth.canManage}
			<button
				class="btn {play ? 'btn-ghost' : 'btn-primary'}"
				disabled={busy !== null}
				onclick={() => add('want')}
			>
				<Bookmark size={18} />
				{busy === 'want' ? 'Adding…' : tv ? 'Want all episodes' : 'Want'}
			</button>
			<button
				class="btn btn-ghost"
				disabled={busy !== null}
				onclick={() => add('list')}
				title="Keep it on your list to stream later, without downloading it"
			>
				<Plus size={18} />{busy === 'list' ? 'Adding…' : 'Watchlist'}
			</button>
		{/if}
	{/snippet}

	{#if tab === 'episodes'}
		<div class="pad">
			<DiscoverSeasons
				{provider}
				{providerId}
				title={t}
				{season}
				streaming={canStream()}
				canWant={auth.canManage}
				onseason={pickSeason}
			/>
		</div>
	{:else}
		<div class="pad">
			<FactGrid
				text={t.description}
				facts={facts(
					['Network', t.network],
					[tv ? 'First aired' : 'Released', longDate(t.releaseDate)],
					['Status', t.status],
					[tv ? 'Episode length' : 'Length', formatRuntime(t.runtime)],
					['Genres', t.genres.join(', ')]
				)}
			/>
		</div>
		<PeopleRail
			people={t.cast.map((c) => ({
				href: castHref(provider, c),
				name: c.name,
				role: c.character,
				image: c.profile_url
			}))}
		/>
	{/if}
	<ExtraRails extras={online.current} />
</TitlePage>
