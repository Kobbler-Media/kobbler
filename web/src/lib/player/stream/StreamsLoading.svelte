<script lang="ts">
	import LoaderCircle from '@lucide/svelte/icons/loader-circle';

	/** Stands where the streams will be while they are looked for. */
	const NAMES = [82, 64, 74, 58, 78, 66];
</script>

<p role="status"><LoaderCircle size={16} aria-hidden="true" /> Looking for streams</p>
<div aria-hidden="true">
	{#each NAMES as width, i (i)}
		<div class="row" style:--i={i}>
			<i class="quality"></i>
			<span class="name"><i style:width="{width}%"></i><i class="facts"></i></span>
			<i class="state"></i>
		</div>
	{/each}
</div>

<style>
	p {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 4px 12px 6px;
		color: var(--text-md);
		font-size: 13.5px;
	}
	p :global(svg) {
		flex: none;
		animation: spin 1s linear infinite;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 56px;
		margin: 2px 0;
		padding: 8px 12px;
		opacity: calc(1 - var(--i) * 0.14);
	}
	i {
		display: block;
		height: 12px;
		border-radius: 6px;
		background: color-mix(in srgb, currentColor 14%, transparent);
		animation: breathe 1.4s calc(var(--i) * 0.12s) ease-in-out infinite;
	}
	.quality {
		flex: none;
		width: 44px;
	}
	.name {
		flex: 1;
	}
	.facts {
		width: 30%;
		height: 9px;
		margin-top: 9px;
	}
	.state {
		flex: none;
		width: 52px;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes breathe {
		50% {
			opacity: 0.45;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		p :global(svg),
		i {
			animation: none;
		}
	}
</style>
