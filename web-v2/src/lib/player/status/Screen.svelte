<script lang="ts" module>
	export interface ScreenAction {
		label: string;
		onclick: () => void;
	}
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	/** What there is to say while there is no picture: lower left, over the art. */
	let {
		title,
		logo = null,
		who,
		lines = [],
		progress,
		actions = [],
		alert = false,
		children
	}: {
		title: string;
		logo?: string | null;
		who?: Snippet;
		lines?: (string | null | undefined)[];
		/** A fraction, or 'some' when nobody knows how long. */
		progress?: number | 'some';
		actions?: ScreenAction[];
		alert?: boolean;
		children?: Snippet;
	} = $props();

	// Keyboard users land on the way out instead of somewhere in the controls.
	const focusFirst = (el: HTMLElement) => {
		if (alert) el.querySelector('button')?.focus({ preventScroll: true });
	};
</script>

<div class="screen" role={alert ? 'alert' : 'status'}>
	{#if who}<div class="who">{@render who()}</div>{/if}
	{#if logo}<img src={logo} alt={title} />{:else}<h1>{title}</h1>{/if}
	{#each lines.filter(Boolean) as line (line)}<p>{line}</p>{/each}
	{#if progress !== undefined}
		<div
			class={['run', { some: progress === 'some' }]}
			role="progressbar"
			aria-label="Loading"
			aria-valuenow={progress === 'some' ? undefined : Math.round(progress * 100)}
		>
			<i style:width={progress === 'some' ? null : `${progress * 100}%`}></i>
		</div>
	{/if}
	{@render children?.()}
	{#if actions.length}
		<div class="actions" {@attach focusFirst}>
			{#each actions as a, i (a.label)}
				<button class={{ first: i === 0 && alert }} onclick={a.onclick}>{a.label}</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.screen {
		position: absolute;
		right: var(--right);
		bottom: 15%;
		left: var(--left);
		z-index: 3;
		max-height: 80%;
		overflow-y: auto;
		scrollbar-width: none;
	}
	.who {
		display: flex;
		align-items: center;
		gap: 12px;
		color: var(--text-md);
		font-weight: 500;
	}
	h1 {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		max-width: 760px;
		padding-bottom: 2px;
		margin: 4px 0 2px;
		font: 700 clamp(26px, 3vw, 42px) / 1.08 var(--font-display);
		text-wrap: balance;
	}
	img {
		display: block;
		max-width: 60%;
		height: 110px;
		object-fit: contain;
		object-position: left;
		margin-bottom: 6px;
		animation: breathe 1.1s ease-in-out infinite alternate;
	}
	p {
		max-width: 52ch;
		margin: 4px 0 0;
		color: var(--text-md);
		font-size: 16px;
	}
	.run {
		max-width: 360px;
		height: 4px;
		margin-top: 16px;
		overflow: hidden;
		border-radius: 2px;
		background: rgb(255 255 255 / 0.18);
	}
	.run i {
		display: block;
		height: 100%;
		border-radius: 2px;
		background: var(--run, var(--action));
	}
	.some i {
		width: 38%;
		animation: run 1.3s ease-in-out infinite alternate;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 18px;
	}
	button {
		min-height: 44px;
		padding: 0 16px;
		border-radius: var(--pill);
		background: rgb(255 255 255 / 0.14);
		font-weight: 600;
		white-space: nowrap;
	}
	button:hover {
		background: rgb(255 255 255 / 0.22);
	}
	.first,
	.first:hover {
		background: var(--action);
		color: var(--on-action);
	}
	:global(.phone) .screen {
		bottom: 34px;
	}
	:global(.phone) h1 {
		-webkit-line-clamp: 1;
		line-clamp: 1;
		font-size: 23px;
	}
	:global(.phone) img {
		height: 72px;
	}
	:global(.phone) p {
		font-size: 14px;
	}
	:global(.phone) .actions {
		margin-top: 10px;
	}
	:global(.phone) button {
		min-height: 48px;
		padding: 0 13px;
		font-size: 14px;
	}
	@keyframes run {
		to {
			transform: translateX(163%);
		}
	}
	@keyframes breathe {
		to {
			opacity: 0.5;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		img,
		.some i {
			animation: none;
		}
	}
</style>
