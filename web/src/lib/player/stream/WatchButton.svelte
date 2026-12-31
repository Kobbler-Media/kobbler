<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import ListVideo from '@lucide/svelte/icons/list-video';
	import type { DiscoverTitle } from '#lib/library/discoverDetail.js';
	import ChooseStream from './ChooseStream.svelte';
	import type { StreamOutlook } from './outlook.svelte.js';

	/** The one thing to press on a title's page. With no file it waits for a stream to be found, and
	 *  its edge opens the list of them. */
	let {
		href,
		label,
		file,
		title = null,
		outlook
	}: {
		href: string;
		label: string;
		/** There is a file to play. */
		file: boolean;
		/** For a title that is not in the library yet. */
		title?: DiscoverTitle | null;
		outlook: StreamOutlook;
	} = $props();

	const WAITING: Record<string, string> = {
		finding: 'Finding streams…',
		none: 'No streams yet'
	};
	const waiting = $derived(file ? undefined : WAITING[outlook.state]);
	const split = $derived(!file && outlook.listed);
	let choosing = $state(false);
</script>

<div class={['lead', { split }]} aria-live="polite">
	{#if waiting}
		<button class="btn btn-quiet main" aria-disabled="true">{waiting}</button>
	{:else}
		<a class="btn btn-primary main" {href} onclick={() => !file && outlook.take()}>
			<Play size={18} fill="currentColor" />
			{label}
		</a>
	{/if}
	{#if split}
		<button
			class="btn {waiting ? 'btn-quiet' : 'btn-primary'} edge"
			aria-label="Choose a stream"
			title="Choose a stream"
			onclick={() => (choosing = true)}
		>
			<ListVideo size={20} />
		</button>
	{/if}
</div>
{#if choosing}
	<ChooseStream {href} {title} source={outlook.source} onclose={() => (choosing = false)} />
{/if}

<style>
	.main[aria-disabled] {
		cursor: default;
		color: var(--text-md);
	}
	.main[aria-disabled]:hover {
		background: var(--elev2);
	}
	.split .main {
		border-top-right-radius: 0;
		border-bottom-right-radius: 0;
	}
	.lead .edge {
		flex: none;
		width: 50px;
		padding: 0;
		border-left: 1px solid color-mix(in srgb, currentColor 28%, transparent);
		border-top-left-radius: 0;
		border-bottom-left-radius: 0;
	}
	@media (max-width: 700px) {
		/* As much on the left as the edge takes on the right, so the word stays in the middle. */
		.split .main {
			padding-left: 50px;
		}
	}
</style>
