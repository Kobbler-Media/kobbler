<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import type { StreamOutlook } from './outlook.svelte.js';

	/** The one thing to press on a title's page. With no file it waits for a stream to be found. */
	let {
		href,
		label,
		file,
		outlook
	}: {
		href: string;
		label: string;
		/** There is a file to play. */
		file: boolean;
		outlook: StreamOutlook;
	} = $props();

	const WAITING: Record<string, string> = {
		finding: 'Finding streams…',
		none: 'No streams yet'
	};
	const waiting = $derived(file ? undefined : WAITING[outlook.state]);
</script>

<div class="lead" aria-live="polite">
	{#if waiting}
		<button class="btn btn-quiet" aria-disabled="true">{waiting}</button>
	{:else}
		<a class="btn btn-primary" {href} onclick={() => !file && outlook.take()}>
			<Play size={18} fill="currentColor" />
			{label}
		</a>
	{/if}
</div>

<style>
	button {
		cursor: default;
		color: var(--text-md);
	}
	button:hover {
		background: var(--elev2);
	}
</style>
