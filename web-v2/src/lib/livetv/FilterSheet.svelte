<script lang="ts">
	import { Modal } from '@koblibs/ui';
	import GroupList from './GroupList.svelte';
	import type { ChannelGroup } from './groups.js';
	import type { LiveAction } from './actions.js';
	import { KINDS, type Kind } from './kinds.js';
	import type { DayOption } from './view.js';

	/** Everything the phone header has no room for, and the group picker on wide screens
	 *  that show no group column. */
	let {
		days,
		day,
		kind,
		groups,
		group,
		noun,
		actions,
		onday,
		onkind,
		ongroup,
		onpin,
		onClose
	}: {
		/** Null where the page behind already offers the days and kinds, or has none. */
		days: DayOption[] | null;
		day: string;
		kind: Kind;
		groups: ChannelGroup[];
		group: string;
		noun: 'groups' | 'networks';
		actions: LiveAction[];
		onday: (id: string) => void;
		onkind: (k: Kind) => void;
		ongroup: (value: string) => void;
		onpin: (g: ChannelGroup) => void;
		onClose: () => void;
	} = $props();
</script>

<Modal title={days ? 'Day and channels' : 'Channels'} {onClose} width="440px" sheet bottomSheet>
	{#if days}
		<div class="chips days" role="group" aria-label="Day">
			{#each days as d (d.id)}
				<button class="chip" aria-pressed={d.id === day} onclick={() => onday(d.id)}>
					{d.label}
				</button>
			{/each}
		</div>
		<div class="chips" role="group" aria-label="Kind of programme">
			{#each KINDS as k (k.id)}
				<button class="chip" aria-pressed={kind === k.id} onclick={() => onkind(k.id)}>
					{k.label}
				</button>
			{/each}
		</div>
	{/if}
	{#if actions.length}
		<div class="chips">
			{#each actions as a (a.label)}
				{#if a.href}
					<a class="btn btn-quiet btn-sm" href={a.href}>{a.label}</a>
				{:else}
					<button
						class="btn btn-quiet btn-sm"
						onclick={() => {
							onClose();
							a.run?.();
						}}
					>
						{a.label}
					</button>
				{/if}
			{/each}
		</div>
	{/if}
	<GroupList {groups} current={group} {noun} onpick={ongroup} {onpin} />
</Modal>

<style>
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 14px;
	}
	.days {
		margin-top: 14px;
		flex-wrap: nowrap;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.chip {
		flex: none;
		min-height: 40px;
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-md);
	}
	.chip[aria-pressed='true'] {
		background: var(--text-hi);
		border-color: var(--text-hi);
		color: var(--bg);
	}
</style>
