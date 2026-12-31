<script lang="ts">
	import { ChipSelect, MultiSearchSelect } from '@koblibs/ui';
	import Choice from '#lib/ui/Choice.svelte';
	import PillChoice from './PillChoice.svelte';
	import type { Extra, Option } from './query.js';

	/** More than this many and they fold into a list. */
	const PILLS = 7;

	/** One way to narrow a list, as the dialog and the phone's sheet show it. */
	let {
		extra,
		value,
		named = true,
		onchange
	}: {
		extra: Extra;
		value: string;
		/** False under a heading that already says it. */
		named?: boolean;
		onchange: (value: string) => void;
	} = $props();

	type Picked = { value: string; label: string };
	const toPicked = (o: Option): Picked => ({ value: o.id, label: o.label });
	const chosen = $derived(value ? value.split(',') : []);

	let names = $state.raw<Picked[]>([]);
	const picked = $derived(
		chosen.map((id) => names.find((n) => n.value === id) ?? { value: id, label: '…' })
	);

	// A link carries ids alone, so their names are asked for.
	$effect(() => {
		if (!('find' in extra) || !value || chosen.every((id) => names.some((n) => n.value === id)))
			return;
		let on = true;
		extra.find({ ids: value }).then(
			(found) => on && (names = [...names, ...found.map(toPicked)]),
			() => {}
		);
		return () => (on = false);
	});

	const search = async (q: string) =>
		'find' in extra ? (await extra.find({ q })).map(toPicked) : [];

	function pick(values: (string | Picked)[]) {
		const all = values.filter((v) => typeof v === 'object');
		const kept = 'find' in extra && extra.single ? all.slice(-1) : all;
		names = [...names, ...kept];
		onchange(kept.map((v) => v.value).join(','));
	}
</script>

{#snippet name()}
	{#if named}<span class="name" aria-hidden="true">{extra.label}</span>{/if}
{/snippet}

{#if 'options' in extra}
	<div>
		{@render name()}
		{#if extra.options.length > PILLS}
			<Choice label={extra.label} options={extra.options} {value} {onchange} field />
		{:else}
			<PillChoice label={extra.label} options={extra.options} {value} {onchange} />
		{/if}
	</div>
{:else if extra.kind !== 'ids'}
	<label class="half">
		<span class="name">{extra.label}</span>
		<span class="typed">
			<input
				class="input"
				type={extra.kind}
				min={extra.kind === 'number' ? 1 : undefined}
				{value}
				onchange={(e) => onchange(e.currentTarget.value)}
			/>
			{#if extra.hint}<span class="hint">{extra.hint}</span>{/if}
		</span>
	</label>
{:else if 'find' in extra}
	<div role="group" aria-label={extra.label}>
		{@render name()}
		<MultiSearchSelect values={picked} placeholder={extra.hint} searchFn={search} onchange={pick} />
	</div>
{:else}
	<div>
		{@render name()}
		<ChipSelect
			label={extra.label}
			options={extra.from.map(toPicked)}
			value={chosen}
			onchange={(v) => onchange(v.join(','))}
		/>
	</div>
{/if}

<style>
	.name {
		display: block;
		margin-bottom: 6px;
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.typed {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.typed .input {
		flex: 1;
		min-width: 0;
	}
	.hint {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
</style>
