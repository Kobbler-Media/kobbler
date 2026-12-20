<script lang="ts">
	import type { MediaRoot } from '#lib/api/types.js';
	import { StatusPill } from '@koblibs/ui';
	import { ROOT_STATE_PILL, TYPE_LABEL, rootState } from './labels.js';

	let { root }: { root: MediaRoot } = $props();
	const pill = $derived(ROOT_STATE_PILL[rootState(root)]);
</script>

<header>
	<div class="title">
		<h1>{root.name || root.path}</h1>
		<p class="meta">
			<span>{TYPE_LABEL[root.media_type]}</span>
			{#if root.is_default}<span class="pill">
					Default for {TYPE_LABEL[root.media_type].toLowerCase()}
				</span>{/if}
			{#if pill}<StatusPill {...pill} />{/if}
		</p>
		<code class="path" title={root.path}>{root.path}</code>
	</div>
</header>

<style>
	header {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
		margin-bottom: 12px;
	}
	.title {
		min-width: 0;
		flex: 1 1 320px;
	}
	h1 {
		font-size: var(--fs-2xl);
		overflow-wrap: anywhere;
	}
	.meta {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 8px 12px;
		margin-top: 6px;
		color: var(--text-md);
	}
	.path {
		display: block;
		margin-top: 6px;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		overflow-wrap: anywhere;
	}
</style>
