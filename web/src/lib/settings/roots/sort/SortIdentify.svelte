<script lang="ts">
	import type { MediaRoot } from '#lib/api/types.js';
	import FindTitle from '#lib/identify/FindTitle.svelte';
	import type { LibraryTitle } from '#lib/identify/library.js';
	import { manualCandidate } from '#lib/identify/pick.js';
	import { toasts } from '@koblibs/ui';
	import { plural } from '../detail/labels.js';
	import { addAs } from './actions.js';
	import { linkFiles } from './link.js';

	let {
		root,
		fileIds,
		fileNames = [],
		label,
		query = '',
		added = false,
		onepisodes,
		onclose,
		ondone
	}: {
		root: MediaRoot;
		fileIds: string[];
		fileNames?: string[];
		label: string;
		query?: string;
		/** Some of the files belong to a title already. */
		added?: boolean;
		/** Shows and leagues: says which episode each file is before anything is linked. */
		onepisodes?: (show: LibraryTitle) => void;
		onclose: () => void;
		ondone: () => void;
	} = $props();

	const episodic = $derived(root.media_type === 'tv' || root.media_type === 'sport');

	async function run(fn: () => Promise<string>, failed: string) {
		try {
			toasts.show(await fn());
			ondone();
		} catch (e) {
			toasts.error(failed, e);
		}
	}
</script>

<FindTitle
	type={root.media_type}
	{query}
	{fileNames}
	forLine={fileIds.length === 1
		? `For ${label}`
		: `For ${plural(fileIds.length, 'file')} from ${label}`}
	outcome={(s) =>
		`${plural(fileIds.length, 'file')} become ${s.primary.title}${s.primary.narrator ? `, read by ${s.primary.narrator}` : ''}.`}
	libraryLabel={episodic ? 'Pick episodes' : 'Add here'}
	only={added && !episodic ? 'sources' : undefined}
	onClose={onclose}
	onuse={(s) =>
		run(() => addAs(fileIds, manualCandidate(s), root.auto_add), 'Could not match the files')}
	onlibrary={async (t) => {
		if (onepisodes) onepisodes(t);
		else await run(() => linkFiles(fileIds, root.media_type, t), 'Could not add the files');
	}}
/>
