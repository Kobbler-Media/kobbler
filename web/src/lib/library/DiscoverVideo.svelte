<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Bookmark from '@lucide/svelte/icons/bookmark';
	import Eye from '@lucide/svelte/icons/eye';
	import FolderCog from '@lucide/svelte/icons/folder-cog';
	import Plus from '@lucide/svelte/icons/plus';
	import Star from '@lucide/svelte/icons/star';
	import { toasts } from '@koblibs/ui';
	import FactGrid from '#lib/ui/FactGrid.svelte';
	import { facts, longDate } from '#lib/ui/facts.js';
	import MoreMenu from '#lib/ui/MoreMenu.svelte';
	import PeopleRail from '#lib/ui/PeopleRail.svelte';
	import Scores from '#lib/ui/Scores.svelte';
	import TitlePage from '#lib/ui/TitlePage.svelte';
	import { releaseLine, saysDate } from '#lib/media/release.js';
	import { formatRuntime } from '#lib/media/format.js';
	import { discoverPlay } from '#lib/player/stream/links.js';
	import { StreamOutlook } from '#lib/player/stream/outlook.svelte.js';
	import WatchButton from '#lib/player/stream/WatchButton.svelte';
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
		manageTitle,
		rateTitle,
		wantTitle,
		watchedTitle,
		watchlistTitle,
		type DiscoverTitle,
		type Listed
	} from './discoverDetail.js';
	import { canStream, streamingKnown } from './streaming.js';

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
	const outlook = new StreamOutlook(() => (play ? { href: play.href, title: t } : null));
	const nothingToWatch = $derived(streamingKnown() && (!play || outlook.state === 'none'));
	const release = $derived(tv ? null : releaseLine(t.releaseDates, t.releaseDate));
	let tab = $derived(kind === 'tv' ? 'episodes' : 'overview');
	const season = $derived.by(() => {
		const asked = page.url.searchParams.get('season');
		const listed = listedSeasons(t.seasons).map((s) => s.season_number);
		return asked !== null && listed.includes(Number(asked)) ? Number(asked) : (listed[0] ?? 1);
	});

	let busy = $state<'want' | 'list' | 'other' | null>(null);
	let rating = $state(false);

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

	async function run(what: (t: Listed) => Promise<string>, failed: string) {
		if (busy) return;
		busy = 'other';
		try {
			await goto(await what({ kind, provider, providerId, title: t }), {
				replace: true,
				reset: false
			});
		} catch (e) {
			toasts.error(failed, e);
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

{#snippet scores()}
	<Scores
		tmdb={t.rating}
		votes={t.ratingCount}
		scores={online.current?.scores}
		onrate={auth.canManage
			? (stars) => stars && run((x) => rateTitle(x, stars), 'Could not save your rating')
			: undefined}
		bind:rating
	/>
{/snippet}

<TitlePage
	hero={{
		title: t.title,
		backdrop: t.backdropUrl,
		poster: t.posterUrl,
		logo: t.logoUrl,
		back: { label: 'Home', href: link('/') },
		facts: [t.year?.toString(), { chip: t.contentRating }, { clock: formatRuntime(t.runtime) }],
		about: [t.network, t.genres.join(', '), release],
		overview: t.description
	}}
	scores={auth.canManage || t.rating || online.current?.scores ? scores : undefined}
	tabs={[
		...(tv ? [{ id: 'episodes', label: 'Episodes' }] : []),
		{ id: 'overview', label: 'Overview' },
		...(auth.canManage ? [{ id: 'manage', label: 'Manage' }] : [])
	]}
	bind:tab
	label={tv ? 'Show sections' : 'Movie sections'}
>
	{#snippet actions()}
		{#if play}
			<WatchButton href={play.href} label={play.label} file={false} title={t} {outlook} />
		{/if}
		{#if auth.canManage}
			<button
				class="btn {nothingToWatch ? 'btn-primary' : 'btn-ghost'}"
				disabled={busy !== null}
				onclick={() => add('want')}
			>
				<Bookmark size={18} />
				{busy === 'want' ? 'Adding…' : tv ? 'Want all' : 'Want'}
			</button>
		{/if}
		{#if auth.canManage}
			<button
				class="btn btn-ghost"
				disabled={busy !== null}
				onclick={() => add('list')}
				title="Keep it on your list to stream later, without downloading it"
			>
				<Plus size={18} />{busy === 'list' ? 'Adding…' : 'Watchlist'}
			</button>
		{/if}
		{#if online.current?.trailer}<TrailerButton trailer={online.current.trailer} />{/if}
		{#if auth.canManage}
			<MoreMenu>
				<button
					role="menuitem"
					onclick={() => run(watchedTitle, `Could not mark ${t.title} as watched`)}
				>
					<Eye size={18} /> Mark {tv ? 'all ' : ''}as watched
				</button>
				<button role="menuitem" onclick={() => (rating = true)}><Star size={18} /> Rate…</button>
				<hr />
				<button role="menuitem" onclick={() => (tab = 'manage')}>
					<FolderCog size={18} />
					{tv ? 'Manage wanting, seasons and art' : 'Manage files and access'}
				</button>
			</MoreMenu>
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
				ondo={run}
			/>
		</div>
	{:else if tab === 'manage' && auth.canManage}
		<div class="pad manage">
			<p class="muted">
				{tv ? 'Which episodes to want, artwork and' : 'Files, artwork and'} who can see it are set on
				its page in your library. Adding it there downloads nothing.
			</p>
			<button
				class="btn btn-quiet"
				disabled={busy !== null}
				onclick={() => run(manageTitle, `Could not add ${t.title}`)}
			>
				<FolderCog size={18} />{busy === 'other' ? 'Adding…' : 'Add to library and manage'}
			</button>
		</div>
	{:else}
		<div class="pad">
			<FactGrid
				text={t.description}
				facts={facts(
					[
						tv ? 'First aired' : 'Released',
						!saysDate(release, t.releaseDate) && longDate(t.releaseDate)
					],
					['Status', tv && t.status]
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

<style>
	.manage {
		display: grid;
		justify-items: start;
		gap: 16px;
		max-width: 60ch;
	}
</style>
