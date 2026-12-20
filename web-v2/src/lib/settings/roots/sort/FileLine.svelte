<script lang="ts">
	import { longpress } from '@koblibs/ui';
	import type { Snippet } from 'svelte';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import SelectDot from '#lib/ui/SelectDot.svelte';
	import { episodeTag, type SortRow } from './inbox.js';

	let {
		id,
		row,
		level,
		active,
		selected,
		selecting,
		open,
		ontoggle,
		details
	}: {
		id: string;
		row: SortRow;
		level: number;
		/** The arrow keys are on this line. */
		active: boolean;
		selected: boolean;
		selecting: boolean;
		open: boolean;
		ontoggle: (shift: boolean) => void;
		details: Snippet;
	} = $props();

	const STATE = {
		none: "Couldn't place",
		check: 'Unsure',
		ready: 'Ready to add',
		busy: 'Matching',
		added: 'In library',
		ignored: 'Ignored'
	} as const;

	const reading = $derived(
		[row.title && row.year ? `${row.title} (${row.year})` : row.title, episodeTag(row)]
			.filter(Boolean)
			.join(' · ') || 'No title in the name'
	);
	const size = $derived(formatBytes(row.item.file_size));
</script>

<div
	{id}
	class="file selectable"
	class:active
	class:selected
	class:selecting
	style:--level={level}
	role="treeitem"
	aria-level={level + 1}
	aria-selected={selected}
	aria-expanded={open}
	data-line
	use:longpress={() => ontoggle(false)}
>
	<SelectDot checked={selected} active={selecting} label={row.item.file_name} {ontoggle} />
	<div class="main">
		<span class="text">
			<span class="name">{row.item.file_name}</span>
			<span class="folder">{row.folder || 'Top of the media folder'}</span>
			<span class="phone">
				<span class="state {row.kind}">{STATE[row.kind]}</span>
				{joinMeta(reading, size)}
			</span>
		</span>
		<span class="reading" class:nothing={!row.title}>{reading}</span>
		<span class="size">{size}</span>
		<span class="state {row.kind}">
			{row.item.available ? STATE[row.kind] : 'Not on disk'}
		</span>
	</div>
	{#if open}<div class="details">{@render details()}</div>{/if}
</div>

<style>
	.file {
		position: relative;
		padding: 9px 14px 9px calc(48px + var(--level) * 22px);
		border-top: 1px solid var(--line-soft);
		cursor: pointer;
	}
	.file > :global(.dot) {
		left: calc(2px + var(--level) * 22px);
		top: 4px;
	}
	.file:hover {
		background: var(--elev1);
	}
	.file.selected {
		background: color-mix(in srgb, var(--action) 10%, transparent);
	}
	.file.active {
		box-shadow: inset 3px 0 0 var(--action);
	}
	.main {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 36px;
	}
	.text {
		flex: 1.4;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.folder,
	.phone {
		font-size: var(--fs-sm);
		color: var(--text-lo);
		overflow-wrap: anywhere;
	}
	.phone {
		display: none;
	}
	.reading {
		flex: 1;
		min-width: 0;
		font-size: var(--fs-sm);
		color: var(--text-md);
		overflow-wrap: anywhere;
	}
	.reading.nothing {
		color: var(--text-xlo);
	}
	.size {
		flex: 0 0 64px;
		text-align: right;
		font-size: var(--fs-sm);
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.state {
		flex: 0 0 104px;
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-lo);
	}
	.state.none {
		color: var(--err);
	}
	.state.check {
		color: var(--warn);
	}
	.state.ready,
	.state.added {
		color: var(--ok);
	}
	.details {
		cursor: auto;
		padding: 10px 0 8px;
	}
	@media (hover: none) {
		.file:not(.selecting) {
			padding-left: calc(14px + var(--level) * 14px);
		}
	}
	@media (max-width: 899px) {
		.file {
			padding-right: 10px;
			padding-left: calc(46px + var(--level) * 12px);
		}
		.file > :global(.dot) {
			left: calc(var(--level) * 12px);
		}
		.phone {
			display: block;
		}
		.main > .reading,
		.main > .size,
		.main > .state {
			display: none;
		}
		.phone .state {
			margin-right: 6px;
		}
	}
</style>
