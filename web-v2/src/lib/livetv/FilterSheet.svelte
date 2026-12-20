<script lang="ts">
	import { Modal } from '@koblibs/ui';
	import GroupList from './GroupList.svelte';
	import type { ChannelGroup } from './groups.js';
	import type { LiveAction } from './actions.js';
	import type { DayOption } from './view.js';

	/** Everything the phone header has no room for, and the group picker on wide screens
	 *  that show no group column. */
	let {
		days,
		day,
		groups,
		group,
		noun,
		actions,
		onday,
		ongroup,
		onpin,
		onClose
	}: {
		/** Null where the view has no days (the On now list). */
		days: DayOption[] | null;
		day: string;
		groups: ChannelGroup[];
		group: string;
		noun: 'groups' | 'networks';
		actions: LiveAction[];
		onday: (id: string) => void;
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
