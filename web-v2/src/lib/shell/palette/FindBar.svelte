<script lang="ts">
	import { getMetadataProviders, getVideoMetadataProviders } from '#lib/api/index.js';
	import { FIND_KINDS, type FindKind } from './find.js';

	let {
		kind,
		provider,
		onchange
	}: {
		kind: FindKind | null;
		provider: string;
		onchange: (kind: FindKind | null, provider: string) => void;
	} = $props();

	let providers = $state<{ id: string; label: string; books: boolean }[]>([]);
	$effect(() => {
		// Without the list the search still asks every provider.
		Promise.all([getVideoMetadataProviders(), getMetadataProviders()]).then(
			([video, books]) => {
				const on = (
					list: { provider_type: string; display_name: string; enabled: boolean }[],
					b: boolean
				) =>
					list
						.filter((p) => p.enabled)
						.map((p) => ({ id: p.provider_type, label: p.display_name, books: b }));
				providers = [...on(video, false), ...on(books, true)];
			},
			() => {}
		);
	});
	const usable = $derived(providers.filter((p) => !kind || p.books === (kind === 'book')));

	function pick(next: FindKind | null) {
		const keep = providers.find((p) => p.id === provider);
		const fits = !next || !keep || keep.books === (next === 'book');
		onchange(next, fits ? provider : '');
	}
</script>

<div class="bar">
	<div class="kinds" role="group" aria-label="Kind">
		<button aria-pressed={!kind} onclick={() => pick(null)}>Everything</button>
		{#each FIND_KINDS as k (k.id)}
			<button aria-pressed={kind === k.id} onclick={() => pick(k.id)}>{k.label}</button>
		{/each}
	</div>
	{#if usable.length > 1}
		<select
			aria-label="Where to look"
			value={provider}
			onchange={(e) => onchange(kind, e.currentTarget.value)}
		>
			<option value="">All sources</option>
			{#each usable as p (p.id)}<option value={p.id}>{p.label}</option>{/each}
		</select>
	{/if}
</div>

<style>
	.bar {
		display: flex;
		align-items: center;
		gap: 12px;
		flex: none;
		padding: 2px 14px;
		border-bottom: 1px solid var(--line-soft);
	}
	.kinds {
		display: flex;
		flex: 1;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}
	button {
		flex: none;
		height: var(--hit);
		padding: 0 10px;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	button[aria-pressed='true'] {
		color: var(--action);
	}
	select {
		flex: none;
		max-width: 150px;
		height: 34px;
		padding: 0 8px;
		border: 1px solid var(--line);
		border-radius: var(--r2);
		background: var(--elev1);
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
</style>
