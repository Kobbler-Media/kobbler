<script lang="ts">
	import { getMetadataProviders, getVideoMetadataProviders } from '#lib/api/index.js';
	import Choice from '#lib/ui/Choice.svelte';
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
		<Choice
			label="Where to look"
			options={[{ id: '', label: 'All sources' }, ...usable]}
			value={provider}
			on={!!provider}
			onchange={(v) => onchange(kind, v)}
		/>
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
	.kinds button {
		flex: none;
		height: var(--hit);
		padding: 0 10px;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.kinds button[aria-pressed='true'] {
		color: var(--action);
	}
</style>
