<script lang="ts">
	import { goto } from '$app/navigation';
	import { addSelection } from '#lib/identify/add.js';
	import IdentifyDialog from '#lib/identify/IdentifyDialog.svelte';
	import { toasts } from '@koblibs/ui';
	import NewTitleSheet from './NewTitleSheet.svelte';

	let { mode, onClose }: { mode: 'movie' | 'book'; onClose: () => void } = $props();
	let manual = $state(false);
	const book = $derived(mode === 'book');
</script>

{#if manual}
	<NewTitleSheet kind={mode} {onClose} />
{:else}
	<IdentifyDialog
		title="Add a {mode}"
		{onClose}
		domain={book ? 'books' : 'video'}
		kinds={book ? ['book', 'audiobook'] : ['movie']}
		useLabel={(s) => (s.libraryId ? 'Open it' : `Add this ${mode}`)}
		outcome={(s) =>
			s.libraryId
				? 'Already in your library. This opens it.'
				: book
					? `Adds ${s.primary.title} as wanted.`
					: `Adds ${s.primary.title} to your library.`}
		onmanual={() => (manual = true)}
		onuse={async (s) => {
			try {
				const href = await addSelection(s);
				if (!s.libraryId)
					toasts.show(book ? `Added ${s.primary.title} as wanted` : `Added ${s.primary.title}`);
				onClose();
				await goto(href);
			} catch (e) {
				toasts.error(`Could not add ${s.primary.title}`, e);
			}
		}}
	/>
{/if}
