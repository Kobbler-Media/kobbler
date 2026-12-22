<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { InfiniteScroll } from '@koblibs/ui';
	import { findGroups, type ChannelGroup } from './groups.js';

	let {
		groups,
		current,
		total = null,
		noun,
		onpick,
		onpin
	}: {
		groups: ChannelGroup[];
		current: string;
		total?: number | null;
		noun: 'groups' | 'networks';
		onpick: (value: string) => void;
		onpin: (g: ChannelGroup) => void;
	} = $props();

	const STEP = 80;
	let query = $state('');
	let shown = $state(STEP);
	const found = $derived(findGroups(groups, query));
</script>

<div class="groups">
	{#if groups.length > 12}
		<input
			class="input"
			type="search"
			placeholder="Find in {groups.length} {noun}"
			aria-label="Find {noun}"
			bind:value={query}
			oninput={() => (shown = STEP)}
		/>
	{/if}
	<ul>
		{#if !query}
			<li>
				<button class="pick" aria-pressed={!current} onclick={() => onpick('')}>
					<span class="label">All channels</span>
					{#if total != null}<span class="count">{total.toLocaleString('en-GB')}</span>{/if}
				</button>
			</li>
		{/if}
		{#each found.slice(0, shown) as g (g.id)}
			<li class={{ pinned: g.pinned }}>
				<button class="pick" aria-pressed={current === g.value} onclick={() => onpick(g.value)}>
					<span class="label">{g.label}</span>
					<span class="count">{g.count.toLocaleString('en-GB')}</span>
				</button>
				{#if g.pinned != null}
					<button
						class="pin"
						aria-pressed={g.pinned}
						aria-label={g.pinned ? `Unpin ${g.label}` : `Pin ${g.label} to the top`}
						onclick={() => onpin(g)}
					>
						<Star size={15} fill={g.pinned ? 'currentColor' : 'none'} />
					</button>
				{/if}
			</li>
		{/each}
	</ul>
	{#if !found.length}<p class="muted none">No {noun} match</p>{/if}
	{#if found.length > shown}
		<InfiniteScroll hasMore loading={false} onLoadMore={() => (shown += STEP)} />
	{/if}
</div>

<style>
	.input {
		width: 100%;
		min-height: 40px;
		margin-bottom: 8px;
		font-size: var(--fs-sm);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		position: relative;
		display: flex;
		align-items: center;
	}
	.pick {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 38px;
		padding: 0 10px 0 12px;
		border-radius: var(--r2);
		text-align: left;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.pick:hover {
		background: var(--elev1);
		color: var(--text-hi);
	}
	.pick[aria-pressed='true'] {
		background: var(--elev2);
		color: var(--text-hi);
		font-weight: 650;
	}
	.label {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.count {
		color: var(--text-lo);
		font-size: var(--fs-xs);
		font-weight: 500;
		font-variant-numeric: tabular-nums;
	}
	.pin {
		flex: none;
		display: grid;
		place-items: center;
		width: 34px;
		height: 38px;
		color: var(--text-xlo);
		opacity: 0;
	}
	li:hover .pin,
	.pin:focus-visible,
	.pinned .pin {
		opacity: 1;
	}
	.pinned .pin {
		color: var(--action);
	}
	.none {
		padding: 12px;
		font-size: var(--fs-sm);
	}
	@media (hover: none) {
		.pick {
			min-height: 46px;
			font-size: var(--fs-md);
		}
		.pin {
			width: 46px;
			height: 46px;
			opacity: 1;
		}
	}
</style>
