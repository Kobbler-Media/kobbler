<script lang="ts">
	import type { MediaRoot } from '#lib/api/types.js';
	import type { IdentifyDomain, IdentifyKind } from '#lib/api/identify.js';
	import IdentifyDialog from '#lib/identify/IdentifyDialog.svelte';
	import { manualCandidate } from '#lib/identify/pick.js';
	import { toasts } from '@koblibs/ui';
	import { isBookType, plural } from '../detail/labels.js';
	import { addAs } from './actions.js';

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

	const KINDS: Record<string, IdentifyKind[]> = {
		tv: ['tv'],
		movie: ['movie'],
		sport: ['league'],
		audiobook: ['audiobook', 'book']
	};
	const kinds = $derived(KINDS[root.media_type] ?? ['book']);
	const domain = $derived<IdentifyDomain>(
		isBookType(root.media_type) ? 'books' : root.media_type === 'sport' ? 'sports' : 'video'
	);
</script>

<IdentifyDialog
	onClose={onclose}
	{domain}
	initialQuery={query}
	{kinds}
	forLine={fileIds.length === 1
		? `For ${label}`
		: `For ${plural(fileIds.length, 'file')} from ${label}`}
	outcome={(s) =>
		`${plural(fileIds.length, 'file')} become ${s.primary.title}${s.primary.narrator ? `, read by ${s.primary.narrator}` : ''}.`}
	onuse={async (s) => {
		try {
			toasts.show(await addAs(fileIds, manualCandidate(s), root.auto_add));
			ondone();
		} catch (e) {
			toasts.error('Could not match the files', e);
		}
	}}
/>
