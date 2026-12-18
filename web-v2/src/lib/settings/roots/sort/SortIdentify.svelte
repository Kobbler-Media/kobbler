<script lang="ts">
	import type { MediaRoot } from '#lib/api/types.js';
	import type { IdentifyKind } from '#lib/api/identify.js';
	import IdentifyDialog from '#lib/identify/IdentifyDialog.svelte';
	import { manualCandidate } from '#lib/identify/pick.js';
	import { toasts } from '@koblibs/ui';
	import { isBookType, plural } from '../detail/labels.js';
	import { matchFiles } from './actions.js';

	let {
		root,
		fileIds,
		label,
		query = '',
		onclose,
		ondone
	}: {
		root: MediaRoot;
		fileIds: string[];
		label: string;
		query?: string;
		onclose: () => void;
		ondone: () => void;
	} = $props();

	const books = $derived(isBookType(root.media_type));
	const kinds = $derived<IdentifyKind[]>(
		root.media_type === 'tv'
			? ['tv']
			: root.media_type === 'movie'
				? ['movie']
				: root.media_type === 'audiobook'
					? ['audiobook', 'book']
					: ['book']
	);
</script>

<IdentifyDialog
	onClose={onclose}
	domain={books ? 'books' : 'video'}
	initialQuery={query}
	{kinds}
	forLine={fileIds.length === 1
		? `For ${label}`
		: `For ${plural(fileIds.length, 'file')} from ${label}`}
	outcome={(s) =>
		`${plural(fileIds.length, 'file')} become ${s.primary.title}${s.primary.narrator ? `, read by ${s.primary.narrator}` : ''}.`}
	onuse={async (s) => {
		try {
			toasts.show(await matchFiles(fileIds, manualCandidate(s)));
			ondone();
		} catch (e) {
			toasts.error('Could not match the files', e);
		}
	}}
/>
