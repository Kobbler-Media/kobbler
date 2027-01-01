<script lang="ts">
	import type { Snippet } from 'svelte';
	import MoreMenu from './MoreMenu.svelte';
	import { provideOverflow } from './actionOverflow.svelte.js';

	/** A hero's buttons on one line, what doesn't fit in More, and how far along you are under the
	 *  lead. */
	let { progress, children }: { progress?: number | null; children: Snippet } = $props();

	const overflow = provideOverflow();
</script>

<div class="act">
	<div class={['actions', { started: progress }]} {@attach overflow.watch}>
		{@render children()}
		{#if overflow.hidden.length && !overflow.hosted}<MoreMenu />{/if}
		{#if progress}<div class="progress" role="presentation">
				<span style:width="{progress}%"></span>
			</div>{/if}
	</div>
</div>

<style>
	.act {
		width: 100%;
		margin-top: 4px;
	}
	.actions {
		position: relative;
		display: flex;
		gap: 12px;
		align-items: center;
		width: fit-content;
		max-width: 100%;
		text-shadow: none;
	}
	.actions.started {
		margin-bottom: 16px;
	}
	.actions > .progress {
		position: absolute;
		top: calc(100% + 12px);
		left: calc(var(--lead) / 2);
		width: min(180px, var(--lead) - 32px);
		translate: -50%;
		height: 4px;
		border-radius: 2px;
		background: var(--progress-track);
		overflow: hidden;
	}
	.progress span {
		display: block;
		height: 100%;
		background: var(--action);
	}
	.actions > :global(*) {
		flex: none;
	}
	.actions > :global([hidden]) {
		display: none !important;
	}
	.actions :global(.btn) {
		white-space: nowrap;
		min-height: 48px;
		padding: 0 24px;
		font-size: var(--fs-lg);
	}
	.actions :global(.lead) {
		display: flex;
	}
	.actions :global(.lead .main) {
		flex: 1;
		font-weight: 700;
	}
	@media (max-width: 700px) {
		/* Phone: the primary action takes the row; the rest become a quiet icon row under it. */
		.actions {
			flex-wrap: wrap;
			width: auto;
			gap: 10px 4px;
		}
		.actions.started {
			margin-bottom: 0;
		}
		.actions > .progress {
			position: static;
			flex: 0 0 60%;
			margin: 0 20%;
			translate: none;
			order: 1;
		}
		.actions > :global(*) {
			order: 2;
		}
		.actions > :global(.lead) {
			order: 0;
		}
		.actions > :global(.btn-primary),
		.actions > :global(.lead) {
			flex: 1 1 100%;
		}
		.actions > :global(.btn-primary),
		.actions > :global(.lead) :global(.btn) {
			min-height: var(--hit);
			font-size: var(--fs-md);
		}
		/* A text-only secondary (no icon to stand on) stays a button and takes the row. */
		.actions > :global(.btn:not(.btn-primary):not(:has(svg))) {
			flex: 1 1 100%;
		}
		.actions > :global(.btn:not(.btn-primary):has(svg)),
		.actions > :global(div:has(> .icon-btn)) {
			flex: 1 1 0;
			display: flex;
			justify-content: center;
		}
		.actions > :global(.btn:not(.btn-primary):has(svg)) {
			flex-direction: column;
			justify-content: center;
			height: 60px;
			padding: 0;
			gap: 4px;
			line-height: 1.2;
			border: 0;
			background: transparent;
			font-size: var(--fs-xs);
			color: var(--text-md);
		}
		.actions :global(.icon-btn.ringed) {
			width: auto;
			min-width: var(--hit);
			height: 60px;
			padding: 0;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 4px;
			line-height: 1.2;
			border-color: transparent;
			background: transparent;
			color: var(--text-md);
		}
		.actions :global(.icon-btn.ringed[aria-expanded='true']) {
			min-width: 72px;
			border-radius: var(--r3);
			background: color-mix(in srgb, var(--text-hi) 14%, transparent);
			color: var(--text-hi);
		}
		.actions > :global(*) :global(svg),
		.actions > :global(.btn) :global(svg) {
			width: 22px;
			height: 22px;
		}
		.actions :global([role='menuitem'] svg) {
			width: 18px;
			height: 18px;
		}
		.actions :global(.icon-btn.ringed)::after {
			content: 'More';
			font-size: var(--fs-xs);
			font-weight: 600;
		}
	}
</style>
