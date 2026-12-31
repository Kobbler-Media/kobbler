<script lang="ts">
	import type { DiscoverTitle } from '#lib/library/discoverDetail.js';
	import { portal } from '#lib/ui/portal.js';
	import { requestAt } from '../request.js';
	import type { StreamSource } from './source.svelte.js';

	/** The list of streams over a title's page, fetched when it is first opened. */
	let {
		href,
		title = null,
		source = null,
		onclose
	}: {
		/** Where a stream of it plays. */
		href: string;
		/** For a title that is not in the library yet. */
		title?: DiscoverTitle | null;
		/** Streams the page has looked for already. */
		source?: StreamSource | null;
		onclose: () => void;
	} = $props();

	const req = $derived(requestAt(href));
</script>

{#if req}
	<div {@attach portal}>
		{#await import('./StreamChooser.svelte') then { default: StreamChooser }}
			<StreamChooser {req} {href} {title} {source} {onclose} />
		{/await}
	</div>
{/if}
