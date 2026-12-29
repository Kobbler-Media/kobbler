<script lang="ts">
	/** For whoever has to work out why: one fact to a line. */
	let { facts }: { facts: [string, string | null | undefined][] } = $props();
	const wide = $derived(Math.max(...facts.map(([k]) => k.length)) + 2);
</script>

<pre>{facts
		.filter(([, v]) => v)
		.map(([k, v]) => k.padEnd(wide) + v)
		.join('\n')}</pre>

<style>
	pre {
		max-width: 620px;
		padding: 12px 16px;
		margin: 14px 0 0;
		border-radius: 12px;
		background: rgb(0 0 0 / 0.5);
		font:
			13px/1.5 ui-monospace,
			monospace;
		user-select: text;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	:global(.phone) pre {
		padding: 6px 12px;
		margin-top: 6px;
		font-size: 12px;
	}
</style>
