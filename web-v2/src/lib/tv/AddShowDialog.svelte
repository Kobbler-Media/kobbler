<script lang="ts">
	import { goto } from '$app/navigation';
	import { addSelection } from '#lib/identify/add.js';
	import IdentifyDialog from '#lib/identify/IdentifyDialog.svelte';
	import NewTitleSheet from '#lib/library/NewTitleSheet.svelte';
	import { toasts } from '@koblibs/ui';

	let { onClose }: { onClose: () => void } = $props();
	let manual = $state(false);
</script>

{#if manual}
	<NewTitleSheet kind="tv" {onClose} />
{:else}
	<IdentifyDialog
		title="Add a show"
		{onClose}
		domain="video"
		kinds={['tv']}
		useLabel={(s) => (s.libraryId ? 'Open it' : 'Add this show')}
		outcome={(s) =>
			s.libraryId
				? 'Already in your library. This opens it.'
				: `Adds ${s.primary.title} to your library.`}
		onmanual={() => (manual = true)}
		onuse={async (s) => {
			try {
				const href = await addSelection(s);
				if (!s.libraryId) toasts.show(`Added ${s.primary.title}`);
				onClose();
				await goto(href);
			} catch (e) {
				toasts.error(`Could not add ${s.primary.title}`, e);
			}
		}}
	/>
{/if}
