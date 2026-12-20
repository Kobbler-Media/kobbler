<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	let {
		href,
		label = 'See all',
		shape = 'poster'
	}: { href: string; label?: string; shape?: 'poster' | 'wide' | 'fill' } = $props();
</script>

<a class="end {shape}" {href}>
	<span class="circle"><ArrowRight size={20} /></span>
	<span>{label}</span>
</a>

<style>
	.end {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 12px;
		border-radius: var(--r2);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		color: var(--text-md);
		font-weight: 600;
		scroll-snap-align: start;
		transition: background 0.15s;
	}
	.end:hover {
		background: var(--elev2);
		color: var(--text-hi);
	}
	.poster {
		width: var(--card-w, clamp(128px, 8.5vw + 40px, 230px));
		aspect-ratio: 2 / 3;
	}
	.wide {
		width: var(--wide-w, clamp(260px, 19vw, 440px));
		aspect-ratio: 16 / 9;
		border-radius: 12px;
	}
	/* As tall as the cards beside it. */
	.fill {
		padding: 0 20px;
		gap: 6px;
		font-size: var(--fs-sm);
	}
	.circle {
		width: 44px;
		height: 44px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: var(--elev3);
		color: var(--text-hi);
	}
</style>
