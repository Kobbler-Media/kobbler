<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import { Menu, StatusPill } from '@koblibs/ui';
	import { needsMatch, rowSub, statusLabel, statusTone, type FileRow } from './labels.js';

	let {
		row,
		rootPath,
		selected,
		busy = false,
		onselect,
		oninfo,
		onresolve,
		onreassign,
		onadd,
		onrematch,
		onignore
	}: {
		row: FileRow;
		rootPath: string;
		selected: boolean;
		busy?: boolean;
		onselect: (on: boolean) => void;
		oninfo: () => void;
		onresolve: () => void;
		onreassign: () => void;
		onadd: () => void;
		onrematch: () => void;
		onignore: () => void;
	} = $props();

	let open = $state(false);
	const sub = $derived(rowSub(row, rootPath));
</script>

<li class="row" class:selected>
	<label class="check-hit">
		<input
			type="checkbox"
			checked={selected}
			aria-label="Select {row.name}"
			onchange={(e) => onselect(e.currentTarget.checked)}
		/>
	</label>
	<button type="button" class="text" onclick={oninfo}>
		<span class="name" title={row.path}>{row.name}</span>
		<span class="meta">
			<StatusPill label={statusLabel(row.status)} tone={statusTone(row.status)} />{#if sub}<span
					class="sub"
				>
					{sub}
				</span>{/if}
		</span>
	</button>
	<div class="more">
		<button
			type="button"
			class="icon-btn"
			aria-label="More for {row.name}"
			aria-haspopup="menu"
			aria-expanded={open}
			disabled={busy}
			onclick={() => (open = !open)}
		>
			<Ellipsis size={20} />
		</button>
		<Menu {open} onClose={() => (open = false)} label="File actions">
			<button role="menuitem" type="button" onclick={oninfo}>Details</button>
			{#if needsMatch(row.status)}<button role="menuitem" type="button" onclick={onresolve}>
					Find a match
				</button>{/if}
			{#if row.status === 'review'}<button role="menuitem" type="button" onclick={onadd}>
					Add to library
				</button>{/if}
			<button role="menuitem" type="button" onclick={onreassign}>Match to a different title</button>
			<button role="menuitem" type="button" onclick={onrematch}>Match again from scratch</button>
			{#if row.status !== 'ignored'}
				<hr />
				<button role="menuitem" type="button" class="danger" onclick={onignore}>
					Ignore this file
				</button>
			{/if}
		</Menu>
	</div>
</li>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 4px 0;
		border-top: 1px solid var(--line-soft);
	}
	.row:first-child {
		border-top: 0;
	}
	.selected {
		background: color-mix(in srgb, var(--action) 8%, transparent);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 2px;
		min-height: var(--hit);
		justify-content: center;
		text-align: left;
	}
	.name,
	.sub {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name {
		font-weight: 600;
	}
	.sub {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
	.text:hover .name {
		text-decoration: underline;
	}
	.more {
		position: relative;
		flex: none;
	}
	.meta {
		display: flex;
		align-items: center;
		gap: 8px;
		max-width: 100%;
		min-width: 0;
	}
	.meta :global(.pill) {
		flex: none;
	}
</style>
