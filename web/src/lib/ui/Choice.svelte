<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { tick } from 'svelte';
	import { moveTo, typedMatch } from './choice.js';

	/** One pick from a list: a quiet pill in a toolbar, or a full-width field in a form. */
	let {
		label,
		options,
		value,
		onchange,
		on = false,
		field = false
	}: {
		/** What is being chosen, for those who can't see where it stands. */
		label: string;
		options: readonly { id: string; label: string }[];
		value: string;
		onchange: (id: string) => void;
		/** Set to something that narrows. */
		on?: boolean;
		field?: boolean;
	} = $props();

	const id = $props.id();
	const EDGE = 8;
	const MAX_HEIGHT = 380;

	let button = $state<HTMLButtonElement>();
	let list = $state<HTMLElement>();
	let open = $state(false);
	let at = $state(0);
	let wasOpen = false;
	let typed = '';
	let typing: ReturnType<typeof setTimeout> | undefined;

	const chosen = $derived(options.findIndex((o) => o.id === value));

	function place() {
		if (!button || !list) return;
		const r = button.getBoundingClientRect();
		const below = innerHeight - r.bottom - 2 * EDGE;
		const above = r.top - 2 * EDGE;
		const wanted = Math.min(MAX_HEIGHT, list.scrollHeight + 2);
		const up = below < wanted && above > below;
		list.style.maxHeight = `${Math.min(MAX_HEIGHT, up ? above : below)}px`;
		list.style.minWidth = `${r.width}px`;
		list.style.left = `${Math.max(EDGE, Math.min(r.left, innerWidth - EDGE - list.offsetWidth))}px`;
		list.style.top = up ? '' : `${r.bottom + EDGE}px`;
		list.style.bottom = up ? `${innerHeight - r.top + EDGE}px` : '';
	}

	async function show() {
		at = Math.max(0, chosen);
		open = true;
		await tick();
		list?.showPopover();
		place();
		list?.focus({ preventScroll: true });
	}

	function hide(refocus = true) {
		if (refocus) button?.focus({ preventScroll: true });
		open = false;
	}

	function pick(i: number) {
		hide();
		if (options[i] && options[i].id !== value) onchange(options[i].id);
	}

	$effect(() => {
		if (!open) return;
		addEventListener('scroll', place, { capture: true, passive: true });
		addEventListener('resize', place);
		return () => {
			clearTimeout(typing);
			typed = '';
			removeEventListener('scroll', place, { capture: true });
			removeEventListener('resize', place);
		};
	});

	$effect(() => {
		if (open) list?.children[at]?.scrollIntoView({ block: 'nearest' });
	});

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'Tab') return hide();
		const to = moveTo(e.key, at, options.length);
		if (to !== null) at = to;
		else if (e.key === 'Escape') hide();
		else if (e.key === 'Enter' || (e.key === ' ' && !typed)) pick(at);
		else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
			clearTimeout(typing);
			typing = setTimeout(() => (typed = ''), 600);
			typed += e.key;
			at =
				typedMatch(
					options.map((o) => o.label),
					typed,
					at
				) ?? at;
		} else return;
		e.preventDefault();
		// Whatever this sits in closes on Escape too.
		e.stopPropagation();
	}
</script>

<button
	bind:this={button}
	type="button"
	class={['choice', { on, field }]}
	aria-haspopup="listbox"
	aria-expanded={open}
	aria-controls={open ? `${id}-list` : undefined}
	aria-label="{label}: {options[chosen]?.label ?? ''}"
	onpointerdown={() => (wasOpen = open)}
	onclick={(e) => {
		// A key press has no pointer before it to say.
		if (e.detail > 0 && wasOpen) hide();
		else void show();
	}}
	onkeydown={(e) => {
		if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
		e.preventDefault();
		void show();
	}}
>
	<span>{options[chosen]?.label ?? label}</span>
	<ChevronDown size={16} aria-hidden="true" />
</button>

{#if open}
	<div
		bind:this={list}
		id="{id}-list"
		class="list"
		popover="manual"
		role="listbox"
		tabindex="-1"
		aria-label={label}
		aria-activedescendant="{id}-{at}"
		onkeydown={onKeydown}
		onfocusout={(e) => e.relatedTarget !== button && hide(false)}
	>
		{#each options as o, i (o.id)}
			<!-- svelte-ignore a11y_click_events_have_key_events (the list box holds the keyboard) -->
			<div
				id="{id}-{i}"
				class={['option', { at: i === at }]}
				role="option"
				tabindex="-1"
				aria-selected={i === chosen}
				onpointermove={() => (at = i)}
				onpointerdown={(e) => e.preventDefault()}
				onclick={() => pick(i)}
			>
				<span>{o.label}</span>
				{#if i === chosen}<Check size={16} aria-hidden="true" />{/if}
			</div>
		{/each}
	</div>
{/if}

<style>
	.choice {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex: none;
		max-width: 230px;
		min-height: var(--control-h, 36px);
		position: relative;
		isolation: isolate;
		color: var(--text-md);
		font-size: var(--fs-sm);
		text-align: left;
	}
	.choice > span {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.choice :global(svg) {
		flex: none;
		opacity: 0.7;
	}
	/* Drawn past the text, so the text itself lines up with what is above it. */
	.choice:not(.field)::before {
		content: '';
		position: absolute;
		inset: 0 -10px 0 -12px;
		z-index: -1;
		border-radius: var(--pill);
	}
	.choice:hover::before,
	.choice[aria-expanded='true']::before {
		background: var(--elev1);
	}
	.choice.on {
		color: var(--action);
		font-weight: 600;
	}
	.choice.field {
		width: 100%;
		max-width: none;
		min-height: var(--hit);
		padding: 0 12px 0 14px;
		border: 1px solid var(--line);
		border-radius: var(--r2);
		background: var(--elev1);
		color: var(--text-hi);
		font-size: inherit;
		font-weight: inherit;
	}
	.list {
		position: fixed;
		inset: auto;
		margin: 0;
		padding: 6px;
		max-width: calc(100vw - 16px);
		overflow-y: auto;
		overscroll-behavior: contain;
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
		background: var(--elev1);
		color: var(--text-hi);
		box-shadow: var(--shadow-lift);
		outline: none;
	}
	.option {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 40px;
		padding: 0 12px;
		border-radius: var(--r2);
		font-size: var(--fs-md);
		font-weight: 400;
		white-space: nowrap;
		cursor: pointer;
	}
	.option > span {
		flex: 1;
	}
	.option :global(svg) {
		flex: none;
		color: var(--action);
	}
	.option.at {
		background: var(--elev2);
	}
	.option[aria-selected='true'] {
		font-weight: 650;
	}
	@media (pointer: coarse) {
		.option {
			min-height: var(--hit);
		}
	}
</style>
