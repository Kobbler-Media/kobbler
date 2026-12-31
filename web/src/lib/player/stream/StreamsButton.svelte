<script lang="ts">
	import ListVideo from '@lucide/svelte/icons/list-video';
	import type { DiscoverTitle } from '#lib/library/discoverDetail.js';
	import { portal } from '#lib/ui/portal.js';
	import { requestAt } from '../request.js';
	import type { StreamSource } from './source.svelte.js';

	/** Beside Play on a title that streams: pick the copy first. */
	let {
		href,
		title = null,
		source = null,
		of
	}: {
		/** Where Play goes. */
		href: string;
		/** For a title that is not in the library yet. */
		title?: DiscoverTitle | null;
		/** Streams the page has looked for already. */
		source?: StreamSource | null;
		/** In a row of a list, where only the icon fits: what the streams are of. */
		of?: string;
	} = $props();

	const req = $derived(requestAt(href));
	let open = $state(false);
</script>

<button
	class={of ? 'icon-btn' : 'btn btn-ghost'}
	aria-label={of && `Streams of ${of}`}
	title="Choose which stream to play"
	onclick={() => (open = true)}
>
	<ListVideo size={of ? 20 : 18} />{#if !of}
		Streams{/if}
</button>
{#if open && req}
	<div {@attach portal}>
		{#await import('./StreamChooser.svelte') then { default: StreamChooser }}
			<StreamChooser {req} {href} {title} {source} onclose={() => (open = false)} />
		{/await}
	</div>
{/if}

<style>
	.icon-btn {
		color: var(--text-lo);
	}
</style>
