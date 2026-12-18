<script lang="ts">
	import type { Keep } from './keep.svelte.js';
	import type { StreamSource } from './source.svelte.js';

	interface Props {
		stream: StreamSource;
		keep: Keep | null;
		/** Release names are for whoever manages the library. */
		showRelease: boolean;
		onBadCopy: () => void;
	}

	let { stream, keep, showRelease, onBadCopy }: Props = $props();
</script>

{#if stream.sessionId}
	<hr />
	<p class="head">Stream</p>
	{#if showRelease && stream.option}<p class="release">{stream.option.release_title}</p>{/if}
	<button role="menuitem" class="row" onclick={onBadCopy}>Bad copy? Play another</button>
	{#if keep}
		<button
			role="menuitem"
			class="row"
			disabled={keep.phase !== 'idle'}
			onclick={() => stream.sessionId && keep.keep(stream.sessionId)}
		>
			{keep.label}
		</button>
		{#if keep.error}<p class="error">{keep.error}</p>{/if}
	{/if}
{/if}

<style>
	hr {
		border: 0;
		border-top: 1px solid var(--line-soft);
		margin: 8px 0;
	}
	.head {
		font-size: var(--fs-xs);
		font-weight: 600;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-lo);
		padding: 6px 8px;
	}
	.release {
		padding: 0 8px 6px;
		font-size: var(--fs-xs);
		color: var(--text-md);
		overflow-wrap: anywhere;
	}
	.row {
		display: flex;
		align-items: center;
		width: 100%;
		min-height: var(--hit);
		padding: 0 8px 0 36px;
		border-radius: var(--r2);
		text-align: left;
	}
	.row:hover:not(:disabled) {
		background: color-mix(in srgb, var(--text-hi) 7%, transparent);
	}
	.row:disabled {
		color: var(--text-md);
	}
	.error {
		padding: 0 8px 6px 36px;
		font-size: var(--fs-xs);
		color: var(--err);
	}
</style>
