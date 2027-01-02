<script lang="ts">
	import type { Scope, ScopeDef } from './scopes.js';

	let {
		scopes,
		value,
		counts = {},
		onpick
	}: {
		scopes: ScopeDef[];
		value: Scope;
		/** How many of each were found. */
		counts?: Partial<Record<Scope, number>>;
		onpick: (s: Scope) => void;
	} = $props();

	let el = $state<HTMLDivElement>();
	$effect(() => {
		const on = el?.querySelector<HTMLElement>(`[data-scope="${value}"]`);
		if (!el || !on) return;
		const middle = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
		el.scrollTo({ left: middle, behavior: 'smooth' });
	});
</script>

<!-- Pressing a chip leaves the focus, and the phone keyboard, in the search box. -->
<div
	bind:this={el}
	class="chips"
	role="tablist"
	aria-label="Search in"
	tabindex="-1"
	onmousedown={(e) => e.preventDefault()}
>
	{#each scopes as s (s.id)}
		<button
			role="tab"
			data-scope={s.id}
			aria-selected={value === s.id}
			tabindex="-1"
			title={s.hint ? `Or type ${s.hint}` : undefined}
			onclick={() => onpick(s.id)}
		>
			{s.label}{#if counts[s.id]}<small>{counts[s.id]}</small>{/if}
		</button>
	{/each}
</div>

<style>
	.chips {
		position: relative;
		display: flex;
		gap: 6px;
		flex: none;
		padding: 10px 14px;
		overflow-x: auto;
		scrollbar-width: none;
		border-bottom: 1px solid var(--line-soft);
	}
	button {
		position: relative;
		flex: none;
		height: 34px;
		padding: 0 13px;
		border-radius: var(--pill);
		background: var(--elev2);
		color: var(--text-md);
		font-size: var(--fs-sm);
		font-weight: 600;
		white-space: nowrap;
	}
	small {
		margin-left: 6px;
		font-size: var(--fs-xs);
		opacity: 0.7;
	}
	button::after {
		content: '';
		position: absolute;
		inset: -5px 0;
	}
	button:hover {
		color: var(--text-hi);
	}
	button[aria-selected='true'] {
		background: var(--action);
		color: var(--on-action);
	}
</style>
