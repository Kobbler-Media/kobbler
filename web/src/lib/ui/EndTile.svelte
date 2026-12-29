<script lang="ts">
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	let { href, label = 'See all' }: { href: string; label?: string } = $props();
</script>

<!-- As tall as the cards beside it, with nothing drawn behind: the way on, not another card. -->
<a class="end" {href}>
	<span class="circle"><ArrowRight size={18} /></span>
	<span>{label}</span>
</a>

<style>
	.end {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 76px;
		color: var(--text-md);
		font-size: var(--fs-xs);
		font-weight: 600;
		text-align: center;
		scroll-snap-align: start;
		transition: color 0.15s;
	}
	.circle {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		border: 1px solid color-mix(in srgb, var(--text-hi) 22%, transparent);
		background: color-mix(in srgb, var(--bg) 45%, transparent);
		transition: background 0.15s;
	}
	.end:hover {
		color: var(--text-hi);
	}
	.end:hover .circle {
		background: var(--elev3);
	}
</style>
