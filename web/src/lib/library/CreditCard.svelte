<script lang="ts">
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import PosterCard from '#lib/ui/PosterCard.svelte';
	import { Menu } from '@koblibs/ui';
	import { creditTile, isWanted, type Credit } from './filmography.js';

	let {
		credit,
		manage,
		onwant,
		ondismiss
	}: {
		credit: Credit;
		manage: boolean;
		onwant: (c: Credit) => void;
		ondismiss: (c: Credit, hide: boolean) => void;
	} = $props();

	let open = $state(false);
	const tile = $derived(creditTile(credit));
</script>

<div class="card">
	<PosterCard {tile} badge={credit.in_library ? 'none' : 'discover'} />
	{#if manage}
		<div class="more">
			<button
				class="icon-btn"
				aria-label="Actions for {credit.title}"
				aria-haspopup="menu"
				aria-expanded={open}
				onclick={() => (open = !open)}
			>
				<Ellipsis size={18} />
			</button>
			<Menu {open} onClose={() => (open = false)} label="Actions for {credit.title}" width="240px">
				{#if !credit.in_library && !isWanted(credit)}
					<button role="menuitem" onclick={() => onwant(credit)}>Want</button>
				{/if}
				<button role="menuitem" onclick={() => ondismiss(credit, !credit.dismissed)}>
					{credit.dismissed ? 'Show in filmography again' : 'Hide from filmography'}
				</button>
			</Menu>
		</div>
	{/if}
</div>

<style>
	.card {
		position: relative;
		flex: none;
		scroll-snap-align: start;
	}
	.more {
		position: absolute;
		left: 6px;
		top: 6px;
	}
	.more .icon-btn {
		width: 36px;
		height: 36px;
		background: rgba(12, 10, 8, 0.72);
		color: var(--cover-text);
		opacity: 0;
		transition: opacity 0.15s;
	}
	.card:hover .icon-btn,
	.icon-btn:focus-visible,
	.icon-btn[aria-expanded='true'] {
		opacity: 1;
	}
	@media (hover: none) {
		.more .icon-btn {
			opacity: 1;
		}
	}
</style>
