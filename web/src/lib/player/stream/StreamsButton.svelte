<script lang="ts">
	import ListVideo from '@lucide/svelte/icons/list-video';
	import type { DiscoverTitle } from '#lib/library/discoverDetail.js';
	import { portal } from '#lib/ui/portal.js';
	import { requestAt } from '../request.js';

	/** Beside Play on a title that streams: pick the copy first. */
	let {
		href,
		title = null
	}: {
		/** Where Play goes. */
		href: string;
		/** For a title that is not in the library yet. */
		title?: DiscoverTitle | null;
	} = $props();

	const req = $derived(requestAt(href));
	let open = $state(false);
</script>

<button class="btn btn-ghost" title="Choose which stream to play" onclick={() => (open = true)}>
	<ListVideo size={18} /> Streams
</button>
{#if open && req}
	<div {@attach portal}>
		{#await import('./StreamChooser.svelte') then { default: StreamChooser }}
			<StreamChooser {req} {href} {title} onclose={() => (open = false)} />
		{/await}
	</div>
{/if}
