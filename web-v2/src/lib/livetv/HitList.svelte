<script lang="ts">
	import ChannelLogo from './ChannelLogo.svelte';
	import {
		airState,
		dayLabel,
		timeRange,
		type GuideChannel,
		type GuideProgramme,
		type Hit
	} from './guide.js';

	let {
		hits,
		now,
		onselect
	}: { hits: Hit[]; now: number; onselect: (p: GuideProgramme, c: GuideChannel) => void } =
		$props();
</script>

<ul class="hits">
	{#each hits as h (h.channel.id + h.programme.id)}
		<li>
			<button onclick={() => onselect(h.programme, h.channel)}>
				<ChannelLogo
					name={h.channel.name}
					logo={h.channel.logo}
					number={h.channel.number}
					size={32}
				/>
				<span class="txt">
					<span class="t">{h.programme.title}</span>
					<span class="m">
						{dayLabel(h.programme.start, now)} · {timeRange(h.programme.start, h.programme.end)}{h
							.channel.name
							? ` · ${h.channel.name}`
							: ''}
					</span>
				</span>
				{#if airState(h.programme, now) === 'live'}<span class="live">Live</span>{/if}
			</button>
		</li>
	{/each}
</ul>

<style>
	.hits {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-width: 860px;
	}
	button {
		display: flex;
		align-items: center;
		gap: 14px;
		width: 100%;
		min-height: 60px;
		padding: 8px 12px;
		border-radius: var(--r2);
		text-align: left;
	}
	button:hover {
		background: var(--elev1);
	}
	.txt {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}
	.t {
		font-weight: 600;
	}
	.m {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.live {
		padding: 2px 10px;
		border-radius: var(--pill);
		background: var(--acc-live);
		color: var(--on-action);
		font-size: var(--fs-xs);
		font-weight: 700;
	}
</style>
