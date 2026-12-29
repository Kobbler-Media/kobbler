<script lang="ts">
	import { longpress } from '@koblibs/ui';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Folder from '@lucide/svelte/icons/folder';
	import type { ManualCandidate } from '#lib/api/media-roots.js';
	import { formatBytes, joinMeta } from '#lib/media/format.js';
	import Art from '#lib/ui/Art.svelte';
	import SelectDot from '#lib/ui/SelectDot.svelte';
	import { plural } from '../detail/labels.js';
	import type { Cluster, Group } from './groups.js';
	import type { Suggestions } from './suggest.svelte.js';

	let {
		id,
		group,
		level,
		active,
		open,
		selectedCount,
		selecting,
		suggestions,
		ontoggle,
		onyes,
		onadd,
		onidentify,
		onkeep
	}: {
		id: string;
		group: Group;
		level: number;
		active: boolean;
		open: boolean;
		selectedCount: number;
		selecting: boolean;
		/** Null where titles are not looked up (books). */
		suggestions: Suggestions | null;
		ontoggle: (shift: boolean) => void;
		onyes: (c: Cluster, as: ManualCandidate) => void;
		/** Put the files that are ready in the library. */
		onadd: () => void;
		onidentify: () => void;
		/** Ignore all but the better file of a duplicate. */
		onkeep: () => void;
	} = $props();

	const waiting = $derived(group.all.filter((r) => r.kind !== 'added' && r.kind !== 'ignored'));
	const ready = $derived(waiting.length > 0 && waiting.every((r) => r.kind === 'ready'));
	const cluster = $derived(waiting.length ? group.cluster : null);
	$effect(() => {
		if (cluster) suggestions?.want(cluster);
	});
	const match = $derived(cluster && suggestions ? suggestions.get(cluster) : null);
	const name = (c: { title: string; year?: number | string | null }) =>
		c.year ? `${c.title} (${c.year})` : c.title;
	const parts = $derived(group.kind === 'folder' ? group.label.split('/') : [group.label]);
	const line = $derived(
		joinMeta(
			plural(group.all.length, 'file'),
			formatBytes(group.size),
			selectedCount > 0 && `${selectedCount.toLocaleString()} selected`,
			cluster && group.kind === 'folder' && !match && `looks like ${name(cluster)}`
		)
	);
</script>

<div
	{id}
	class={['group selectable', { active, selecting }]}
	style:--level={level}
	role="treeitem"
	aria-level={level + 1}
	aria-selected={selectedCount === group.all.length}
	aria-expanded={open}
	data-line
	{@attach longpress(() => ontoggle(false))}
>
	<SelectDot
		checked={selectedCount === group.all.length}
		active={selecting}
		label="everything in {group.label}"
		{ontoggle}
	/>
	<span class={['chev', { open }]} aria-hidden="true"><ChevronRight size={18} /></span>
	{#if match}
		<span class="poster"><Art src={match.poster_url} alt="" seed={match.title} ratio="2/3" /></span>
	{:else if group.kind === 'folder'}
		<span class="icon" aria-hidden="true"><Folder size={20} /></span>
	{/if}
	<span class="text">
		<span class="label">
			{#each parts as p, i (i)}{#if i}<span class="sep">/</span>{/if}<span
					class={{ last: i === parts.length - 1 }}
				>
					{p}
				</span>{/each}
		</span>
		<span class="line">{line}</span>
	</span>
	<span class="acts">
		{#if group.kind === 'dupe'}
			<button type="button" class="btn btn-quiet btn-sm" onclick={onkeep}>
				Keep the better one
			</button>
		{:else if ready && cluster}
			<button type="button" class="btn btn-primary btn-sm" onclick={onadd}>
				Add {plural(waiting.length, 'file')}
			</button>
			<button type="button" class="btn btn-ghost btn-sm" onclick={onidentify}>Change</button>
		{:else if match && cluster}
			<button type="button" class="btn btn-primary btn-sm" onclick={() => onyes(cluster, match)}>
				Yes, it's {name(match)}
			</button>
			<button type="button" class="btn btn-ghost btn-sm" onclick={onidentify}>
				<span class="wide">Something else</span><span class="narrow">Other</span>
			</button>
		{:else if cluster || group.kind === 'names'}
			<button type="button" class="btn btn-quiet btn-sm" onclick={onidentify}>Identify as…</button>
		{/if}
	</span>
</div>

<style>
	.group {
		position: relative;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 12px;
		min-height: 56px;
		padding: 8px 14px 8px calc(48px + var(--level) * 22px);
		border-top: 1px solid var(--line-soft);
		cursor: pointer;
	}
	.group > :global(.dot) {
		left: calc(2px + var(--level) * 22px);
		top: 6px;
	}
	.group:hover {
		background: var(--elev1);
	}
	.group.active {
		box-shadow: inset 3px 0 0 var(--action);
	}
	.chev {
		display: grid;
		color: var(--text-lo);
		transition: rotate 0.15s var(--ease);
	}
	.chev.open {
		rotate: 90deg;
	}
	.icon {
		display: grid;
		color: var(--text-lo);
	}
	.poster {
		flex: none;
		width: 34px;
		border-radius: 4px;
		overflow: hidden;
	}
	.text {
		flex: 1 1 140px;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 1px;
	}
	.label {
		color: var(--text-md);
		overflow-wrap: anywhere;
	}
	.last {
		font-weight: 650;
		color: var(--text-hi);
	}
	.sep {
		margin: 0 6px;
		color: var(--text-xlo);
	}
	.line {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.acts {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		cursor: auto;
	}
	.acts:empty {
		display: none;
	}
	.narrow {
		display: none;
	}
	.acts .btn {
		white-space: normal;
		text-align: left;
	}
	@media (hover: none) {
		.group:not(.selecting) {
			padding-left: calc(8px + var(--level) * 14px);
		}
	}
	@media (max-width: 899px) {
		.wide {
			display: none;
		}
		.narrow {
			display: inline;
		}
		.group {
			padding-right: 10px;
			padding-left: calc(46px + var(--level) * 12px);
		}
		.group > :global(.dot) {
			left: calc(var(--level) * 12px);
		}
	}
</style>
