<script lang="ts">
	import { lineDiff } from './diff.js';
	let { before, after, label }: { before: string; after: string; label: string } = $props();
	const lines = $derived(lineDiff(before, after));
</script>

<pre class="diff" aria-label={label}>{#each lines as l, i (i)}<span
			class={l.op === '+' ? 'add' : l.op === '-' ? 'del' : ''}
			>{l.op} {l.text}
</span>{/each}</pre>

<style>
	.diff {
		margin: 0;
		padding: 10px 0;
		border-radius: var(--r2);
		background: var(--elev1);
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		max-height: 520px;
		overflow: auto;
	}
	span {
		display: block;
		padding: 0 12px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.add {
		background: color-mix(in srgb, var(--ok) 16%, transparent);
	}
	.del {
		background: color-mix(in srgb, var(--err) 16%, transparent);
	}
</style>
