<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';
	import type { StreamSource } from './source.svelte.js';

	let { stream, onCancel }: { stream: StreamSource; onCancel: () => void } = $props();

	const caching = $derived(stream.phase === 'caching' ? stream.caching : null);
	const pct = $derived(caching && caching.progress > 0 ? Math.round(caching.progress * 100) : null);
</script>

<div class="status" aria-live="polite">
	<span class="spin"><LoaderCircle size={40} /></span>
	<p class="head">{caching ? 'Getting it ready' : 'Finding a stream'}</p>
	{#if caching?.note ?? stream.note}<p class="note">{caching?.note ?? stream.note}</p>{/if}
	{#if pct !== null}
		<div
			class="bar"
			role="progressbar"
			aria-label="Download progress"
			aria-valuenow={pct}
			aria-valuemin={0}
			aria-valuemax={100}
		>
			<span style:width="{pct}%"></span>
		</div>
	{/if}
	<button class="btn btn-ghost" onclick={onCancel}>Cancel</button>
</div>

<style>
	.status {
		position: absolute;
		inset: 0;
		z-index: 6;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 10px;
		padding: 24px;
		text-align: center;
	}
	.head {
		font-size: var(--fs-lg);
		font-weight: 600;
	}
	.note {
		color: var(--text-md);
		font-size: var(--fs-sm);
		max-width: 420px;
	}
	.bar {
		width: min(280px, 70vw);
		height: 4px;
		border-radius: 2px;
		background: color-mix(in srgb, var(--text-hi) 20%, transparent);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
		transition: width 0.4s;
	}
	.btn {
		margin-top: 10px;
	}
	.spin {
		display: grid;
		animation: spin 1s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.spin {
			animation: none;
		}
		.bar span {
			transition: none;
		}
	}
</style>
