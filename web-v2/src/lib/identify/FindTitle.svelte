<script lang="ts">
	import { Modal, Segmented, toasts } from '@koblibs/ui';
	import { untrack } from 'svelte';
	import type { IdentifyDomain, IdentifyKind } from '#lib/api/identify.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import NewTitleSheet from '#lib/library/NewTitleSheet.svelte';
	import Identify from './Identify.svelte';
	import { withoutYear, type LibraryTitle } from './library.js';
	import LibrarySearch from './LibrarySearch.svelte';
	import type { Selection } from './pick.js';

	type RootType = MediaRoot['media_type'];

	let {
		title = 'Find the right title',
		type,
		query = '',
		forLine,
		useLabel,
		outcome,
		libraryLabel,
		only,
		fileNames,
		onuse,
		onlibrary,
		onClose
	}: {
		title?: string;
		/** The media folder's type: what its files can be. */
		type: RootType;
		query?: string;
		forLine: string;
		useLabel?: string;
		outcome?: (s: Selection) => string;
		libraryLabel: string;
		/** Offer one of the two places alone, where the files can't take the other. */
		only?: 'sources' | 'library';
		fileNames?: string[];
		onuse: (s: Selection) => Promise<void>;
		/** A title already in the library, or one just made by hand. Reports its own errors. */
		onlibrary: (t: LibraryTitle) => Promise<void>;
		onClose: () => void;
	} = $props();

	const KINDS: Record<RootType, IdentifyKind[]> = {
		tv: ['tv'],
		movie: ['movie'],
		sport: ['league'],
		book: ['book'],
		audiobook: ['audiobook', 'book']
	};
	const DOMAIN: Record<RootType, IdentifyDomain> = {
		tv: 'video',
		movie: 'video',
		sport: 'sports',
		book: 'books',
		audiobook: 'books'
	};
	const PLACES = [
		{ value: 'sources', label: 'All sources' },
		{ value: 'library', label: 'In your library' }
	];

	let place = $state<string>(untrack(() => only ?? 'sources'));
	let search = $state(untrack(() => withoutYear(query)));
	let manual = $state(false);

	const newKind = $derived(type === 'sport' ? null : type === 'audiobook' ? 'book' : type);
	const onmanual = $derived(newKind && only !== 'sources' ? () => (manual = true) : undefined);

	async function made(id: string, name: string) {
		toasts.show(`Added ${name}`);
		await onlibrary({ library_id: id, title: name, year: null, poster_url: null });
		// Still here means the files did not go in. The title exists now, so it is picked, not made again.
		search = name;
		place = 'library';
		manual = false;
	}
</script>

{#if manual && newKind}
	<NewTitleSheet
		kind={newKind}
		initialTitle={search}
		initialYear={/(?:19|20)\d{2}(?=\)?$)/.exec(query.slice(search.length).trim())?.[0]}
		oncreated={made}
		onClose={() => (manual = false)}
	/>
{:else}
	<Modal {title} {onClose} width="1120px" sheet>
		<div class="find">
			{#if !only}
				<Segmented options={PLACES} bind:value={place} label="Where to look" />
			{/if}
			{#if place === 'library'}
				<p class="muted">{forLine}</p>
				<LibrarySearch
					{type}
					initialQuery={search}
					{fileNames}
					useLabel={libraryLabel}
					onuse={onlibrary}
					{onmanual}
				/>
			{:else}
				<Identify
					domain={DOMAIN[type]}
					kinds={KINDS[type]}
					initialQuery={query}
					{forLine}
					{useLabel}
					{outcome}
					{onuse}
					{onmanual}
				/>
			{/if}
		</div>
	</Modal>
{/if}

<style>
	.find {
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 16px;
	}
	.find > :global(.seg-bar) {
		align-self: flex-start;
	}
	p {
		margin: 0;
		font-size: var(--fs-sm);
	}
</style>
