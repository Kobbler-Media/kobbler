<script lang="ts">
	/** The end of a list that grows as it is scrolled: asks for more well before it is reached,
	 *  and again while a short page still leaves it in view. */
	let { more, done }: { more: () => Promise<void> | void; done: boolean } = $props();

	let end = $state<HTMLElement>();
	let busy = $state(false);
	let failed = $state(false);
	let io: IntersectionObserver | undefined;

	async function run() {
		if (busy || done) return;
		busy = true;
		failed = false;
		try {
			await more();
		} catch {
			failed = true;
		} finally {
			busy = false;
		}
		// Observing again reports the new position, so the next page follows if it is still near.
		if (end && !failed) {
			io?.unobserve(end);
			io?.observe(end);
		}
	}

	$effect(() => {
		if (!end) return;
		io = new IntersectionObserver(
			(seen) => {
				if (seen.at(-1)?.isIntersecting && !failed) void run();
			},
			{ rootMargin: '800px 0px' }
		);
		io.observe(end);
		return () => io?.disconnect();
	});
</script>

{#if !done}
	<div class="end" bind:this={end} role="status">
		{#if failed}
			<button class="btn btn-quiet btn-sm" onclick={run}>Could not load more. Try again</button>
		{:else if busy}
			Loading…
		{/if}
	</div>
{/if}

<style>
	.end {
		display: grid;
		place-items: center;
		min-height: 56px;
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
</style>
