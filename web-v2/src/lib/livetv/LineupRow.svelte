<script lang="ts">
	import Star from '@lucide/svelte/icons/star';
	import { longpress, Switch } from '@koblibs/ui';
	import SelectDot from '#lib/ui/SelectDot.svelte';
	import type { LivetvChannel } from '#lib/api/types.js';
	import { joinMeta } from '#lib/media/format.js';
	import ChannelLogo from './ChannelLogo.svelte';
	import { watchChannelHref } from './links.js';

	let {
		channel: c,
		editable,
		selected,
		selecting,
		onselect,
		onpatch
	}: {
		channel: LivetvChannel;
		editable: boolean;
		selected: boolean;
		/** Something is selected, so the whole row toggles. */
		selecting: boolean;
		onselect: (shift: boolean) => void;
		onpatch: (patch: { enabled?: boolean; favourite?: boolean }) => void;
	} = $props();
</script>

<li
	class="selectable"
	class:off={!c.enabled}
	class:on={selected}
	class:selecting
	class:editable
	use:longpress={() => editable && !selecting && onselect(false)}
>
	{#if editable}
		<SelectDot checked={selected} active={selecting} label={c.name} ontoggle={onselect} />
		{#if selecting}
			<button class="hit" tabindex="-1" aria-hidden="true" onclick={(e) => onselect(e.shiftKey)}
			></button>
		{/if}
	{/if}
	<span class="lead">
		{#if c.logo_url}
			<ChannelLogo name={c.name} logo={c.logo_url} size={34} />
		{:else}
			<span class="num">{c.lcn ?? ''}</span>
		{/if}
	</span>
	<svelte:element
		this={c.enabled ? 'a' : 'div'}
		class="name"
		href={c.enabled ? watchChannelHref('tuner', c.id) : undefined}
	>
		<strong>{c.logo_url && c.lcn != null ? `${c.lcn} ` : ''}{c.name}</strong>
		<span class="muted">
			{joinMeta(
				c.network,
				c.type_label,
				c.region,
				c.signal_quality != null ? `signal ${c.signal_quality}%` : null,
				c.has_guide ? null : 'no guide data'
			)}
		</span>
	</svelte:element>
	{#if editable}
		<button
			class="icon-btn star"
			aria-pressed={c.favourite}
			aria-label="{c.favourite ? 'Unfavourite' : 'Favourite'} {c.name}"
			onclick={() => onpatch({ favourite: !c.favourite })}
		>
			<Star size={19} fill={c.favourite ? 'currentColor' : 'none'} />
		</button>
		<Switch
			checked={c.enabled}
			label="Show {c.name}"
			onchange={(enabled) => onpatch({ enabled })}
		/>
	{/if}
</li>

<style>
	li {
		position: relative;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 64px;
		padding: 0 8px;
		border-radius: var(--r2);
		content-visibility: auto;
		contain-intrinsic-size: auto 64px;
	}
	li:hover {
		background: var(--elev1);
	}
	li.on {
		background: var(--elev2);
	}
	.lead {
		flex: none;
	}
	.num {
		display: block;
		width: 61px;
		text-align: center;
		font-family: var(--font-display);
		font-size: var(--fs-lg);
		font-weight: 700;
		color: var(--text-md);
		font-variant-numeric: tabular-nums;
	}
	/* The circle takes the number's place rather than sitting on top of it. */
	li :global(.dot) {
		top: 10px;
		left: 16px;
	}
	.selecting .lead {
		visibility: hidden;
	}
	@media (hover: hover) {
		.editable:hover .lead {
			visibility: hidden;
		}
	}
	.off .num,
	.off :global(.logo),
	.off .name {
		opacity: 0.5;
	}
	.hit {
		position: absolute;
		inset: 0;
		z-index: 1;
	}
	.name {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.name strong,
	.name .muted {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name strong {
		font-weight: 650;
	}
	.name .muted {
		font-size: var(--fs-xs);
	}
	.star {
		color: var(--text-xlo);
	}
	.star[aria-pressed='true'] {
		color: var(--action);
	}
	@media (max-width: 699px) {
		li {
			padding: 0;
			border-radius: 0;
			border-bottom: 1px solid var(--line-soft);
		}
	}
</style>
