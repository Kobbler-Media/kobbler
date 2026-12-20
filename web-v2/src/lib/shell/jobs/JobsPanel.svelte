<script lang="ts">
	import { onMount } from 'svelte';
	import type { JobGroup } from '#lib/manage/jobs.js';
	import { link } from '../link.js';
	import Panel from '../Panel.svelte';
	import JobLine from './JobLine.svelte';
	import { LiveJobs } from './live.svelte.js';

	let { onclose }: { onclose: () => void } = $props();

	const WAITING = 6;
	const live = new LiveJobs();
	onMount(() => live.listen());
	const rest = $derived(live.waiting.length - WAITING);
</script>

{#snippet list(groups: JobGroup[])}
	<ul>
		{#each groups as g (g.key)}
			<JobLine {g} busy={live.cancelling.includes(g.key)} oncancel={() => live.cancel(g)} />
		{/each}
	</ul>
{/snippet}

<Panel title="Jobs" {onclose}>
	{#snippet actions()}
		<a class="all" href={link('/manage/activity')} onclick={onclose}>All jobs</a>
	{/snippet}
	<div class="scroll">
		{#if live.error}<p class="err" role="alert">{live.error}</p>{/if}
		{#if live.running.length}
			<h3>Running</h3>
			{@render list(live.running)}
		{/if}
		{#if live.waiting.length}
			<h3>Waiting</h3>
			{@render list(live.waiting.slice(0, WAITING))}
			{#if rest > 0}<p class="none">And {rest} more.</p>{/if}
		{/if}
		{#if live.ready && !live.error && !live.running.length && !live.waiting.length}
			<p class="none">Nothing is running.</p>
		{/if}
	</div>
</Panel>

<style>
	.scroll {
		flex: 1;
		min-height: 96px;
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: 0 6px 10px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	h3 {
		padding: 8px 12px 0;
		color: var(--text-lo);
		font-family: var(--font);
		font-size: var(--fs-sm);
		font-weight: 650;
	}
	.all {
		display: grid;
		align-items: center;
		min-height: var(--hit);
		padding: 0 10px;
		color: var(--action);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.none,
	.err {
		padding: 12px;
		color: var(--text-lo);
	}
	.err {
		color: var(--err);
	}
</style>
