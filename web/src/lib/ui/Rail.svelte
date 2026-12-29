<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	let { title, children, extra }: { title: string; children: Snippet; extra?: Snippet } = $props();

	let scroller = $state<HTMLDivElement>();
	let atStart = $state(true);
	let atEnd = $state(false);

	function update() {
		if (!scroller) return;
		atStart = scroller.scrollLeft < 4;
		atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 4;
	}

	function page(dir: 1 | -1) {
		scroller?.scrollBy({ left: dir * scroller.clientWidth * 0.85, behavior: 'smooth' });
	}

	$effect(() => {
		if (!scroller) return;
		update();
		const ro = new ResizeObserver(update);
		ro.observe(scroller);
		return () => ro.disconnect();
	});
</script>

<section class="rail" aria-label={title}>
	<header>
		<h2>{title}</h2>
		{#if extra}{@render extra()}{/if}
		<div class="nav">
			<button
				class="icon-btn ringed"
				aria-label="Scroll {title} back"
				disabled={atStart}
				onclick={() => page(-1)}
			>
				<ChevronLeft size={20} />
			</button>
			<button
				class="icon-btn ringed"
				aria-label="Scroll {title} forward"
				disabled={atEnd}
				onclick={() => page(1)}
			>
				<ChevronRight size={20} />
			</button>
		</div>
	</header>
	<div class="scroller" bind:this={scroller} onscroll={update}>
		{@render children()}
	</div>
</section>

<style>
	.rail {
		margin-top: 28px;
	}
	/* The title never shrinks: a long note beside it wraps to the next line instead. */
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 2px 12px;
		padding: 0 var(--gutter);
		margin-bottom: 12px;
	}
	h2 {
		font-size: var(--fs-xl);
		flex: 1 0 auto;
		max-width: 100%;
	}
	.nav {
		display: flex;
		gap: 8px;
	}
	.scroller {
		display: flex;
		gap: 16px;
		overflow-x: auto;
		overscroll-behavior-x: contain;
		scroll-snap-type: x mandatory;
		scroll-padding-inline: var(--gutter);
		padding: 6px var(--gutter) 10px;
		scrollbar-width: none;
	}
	.scroller::-webkit-scrollbar {
		display: none;
	}
	@media (max-width: 700px) {
		.rail {
			margin-top: 20px;
		}
		header {
			margin-bottom: 6px;
		}
		h2 {
			font-size: 19px;
		}
		.scroller {
			gap: var(--poster-gap);
		}
		.nav {
			display: none;
		}
	}
</style>
