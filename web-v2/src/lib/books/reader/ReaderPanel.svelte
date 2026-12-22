<script lang="ts">
	import { onMount } from 'svelte';
	import X from '@lucide/svelte/icons/x';
	import Trash from '@lucide/svelte/icons/trash-2';
	import type { FoliateTocItem } from 'foliate-js/view.js';
	import { Tabs } from '@koblibs/ui';
	import { roving } from '../roving.js';
	import type { Bookmark } from './bookmarks.js';

	let {
		toc,
		currentHref,
		bookmarks,
		onGo,
		onRemove,
		onClose
	}: {
		toc: FoliateTocItem[];
		currentHref?: string;
		bookmarks: Bookmark[];
		onGo: (target: string) => void;
		onRemove: (b: Bookmark) => void;
		onClose: () => void;
	} = $props();

	let tab = $state('contents');
	let panel: HTMLElement;

	const flat = $derived.by(() => {
		const out: { item: FoliateTocItem; depth: number; key: string }[] = [];
		const walk = (items: FoliateTocItem[], depth: number, prefix: string) =>
			items.forEach((item, i) => {
				out.push({ item, depth, key: `${prefix}${i}` });
				if (item.subitems?.length) walk(item.subitems, depth + 1, `${prefix}${i}.`);
			});
		walk(toc, 0, '');
		return out;
	});

	const same = (a?: string, b?: string) =>
		!!a &&
		!!b &&
		a.split('#')[0] === b.split('#')[0] &&
		(a === b || !a.includes('#') || !b.includes('#'));

	onMount(() => {
		const current =
			panel.querySelector<HTMLElement>('[aria-current="true"]') ??
			panel.querySelector<HTMLElement>('.list button');
		current?.focus();
		current?.scrollIntoView({ block: 'center' });
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="backdrop" onclick={onClose}></div>
<div
	class="panel"
	bind:this={panel}
	role="dialog"
	aria-modal="true"
	aria-label="Contents and bookmarks"
	tabindex="-1"
	onkeydown={(e) => {
		if (e.key === 'Escape') {
			e.stopPropagation();
			onClose();
		}
	}}
>
	<header>
		<Tabs
			tabs={[
				{ id: 'contents', label: 'Contents' },
				{ id: 'marks', label: `Bookmarks${bookmarks.length ? ` (${bookmarks.length})` : ''}` }
			]}
			bind:value={tab}
			label="Reader panel"
		/>
		<button class="icon-btn" aria-label="Close" onclick={onClose}><X size={20} /></button>
	</header>
	<div class="body" role="tabpanel" id="panel-{tab}" aria-labelledby="tab-{tab}">
		{#if tab === 'contents'}
			{#if flat.length === 0}
				<p class="empty">This book has no table of contents.</p>
			{:else}
				<ul class="list" {@attach roving({ selector: '.list button' })}>
					{#each flat as row (row.key)}
						<li>
							<button
								style:padding-left="{12 + row.depth * 16}px"
								aria-current={same(row.item.href, currentHref) ? 'true' : undefined}
								onclick={() => onGo(row.item.href)}
							>
								{row.item.label.trim() || 'Untitled'}
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		{:else if bookmarks.length === 0}
			<p class="empty">
				No bookmarks yet. Use the bookmark button in the top bar to mark a page. Bookmarks are kept
				in this browser.
			</p>
		{:else}
			<ul class="list marks" {@attach roving({ selector: '.list .go' })}>
				{#each bookmarks as b (b.cfi)}
					<li>
						<button class="go" onclick={() => onGo(b.cfi)}>
							<span>{b.label || 'Bookmark'}</span>
							<span class="pct">{Math.round(b.percent)}%</span>
						</button>
						<button
							class="icon-btn"
							aria-label="Remove bookmark at {Math.round(b.percent)}%"
							onclick={() => onRemove(b)}
						>
							<Trash size={18} />
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		background: var(--scrim);
		z-index: 2;
	}
	.panel {
		position: fixed;
		inset: 0 auto 0 0;
		width: min(380px, 88vw);
		z-index: 3;
		display: flex;
		flex-direction: column;
		background: var(--elev1);
		color: var(--text-hi);
		box-shadow: var(--shadow-lift);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 8px 8px 0 4px;
		border-bottom: 1px solid var(--line-soft);
	}
	header :global(.tabs) {
		border: 0;
		padding: 0;
	}
	.body {
		flex: 1;
		overflow-y: auto;
		padding: 8px;
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.list button:not(.icon-btn) {
		width: 100%;
		min-height: var(--hit);
		padding: 8px 12px;
		text-align: left;
		border-radius: var(--r2);
		line-height: 1.3;
	}
	.list button:hover {
		background: var(--elev2);
	}
	.list button[aria-current='true'] {
		background: var(--elev2);
		color: var(--action);
		font-weight: 650;
	}
	.marks li {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.go {
		display: flex;
		justify-content: space-between;
		gap: 12px;
	}
	.pct {
		color: var(--text-lo);
		font-variant-numeric: tabular-nums;
	}
	.empty {
		padding: 24px 12px;
		color: var(--text-lo);
	}
</style>
