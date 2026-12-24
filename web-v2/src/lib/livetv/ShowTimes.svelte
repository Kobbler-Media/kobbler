<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { airState, clock, type GuideChannel, type GuideProgramme } from './guide.js';
	import { toggleRecording } from './record.js';
	import StarButton from './StarButton.svelte';

	/** The shows inside one card, each with its own record and follow. */
	let {
		shows,
		channel,
		now,
		onchanged
	}: {
		shows: GuideProgramme[];
		channel: GuideChannel;
		now: number;
		onchanged: () => void;
	} = $props();

	async function record(p: GuideProgramme) {
		if (await toggleRecording(p, channel)) onchanged();
	}
</script>

<ul>
	{#each shows as p (p.id)}
		{const air = $derived(airState(p, now))}
		<li class={air}>
			<span class="time">{clock(p.start)}</span>
			<span class="t">
				{p.title}
				{#if air === 'live'}<span class="on">On now</span>{/if}
				{#if p.subtitle}<small>{p.subtitle}</small>{/if}
			</span>
			{#if auth.canManage && air !== 'past'}
				<button
					class="rec"
					aria-pressed={!!p.recording}
					aria-label="Record {p.title} at {clock(p.start)}"
					title={p.recording ? 'Set to record' : 'Record'}
					onclick={() => record(p)}
				>
					<span class="dot"></span>
				</button>
			{/if}
			<StarButton title={p.title} match="title" />
		</li>
	{/each}
</ul>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		min-height: 44px;
	}
	.time {
		flex: none;
		width: 56px;
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.t {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.past .t {
		color: var(--text-lo);
	}
	small {
		display: block;
		color: var(--text-lo);
		font-size: var(--fs-xs);
	}
	.on {
		margin-left: 6px;
		color: var(--acc-live);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.rec {
		display: grid;
		place-items: center;
		width: 40px;
		height: 36px;
	}
	.dot {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 2px solid var(--err);
	}
	.rec[aria-pressed='true'] .dot,
	.rec:hover .dot {
		background: var(--err);
	}
</style>
