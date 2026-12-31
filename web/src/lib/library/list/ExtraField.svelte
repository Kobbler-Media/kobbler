<script lang="ts">
	import { ChipSelect, MultiSearchSelect } from '@koblibs/ui';
	import type { Extra, Option } from './query.js';

	/** One way to narrow a list, as the dialog and the phone's sheet show it. */
	let {
		extra,
		value,
		onchange
	}: { extra: Extra; value: string; onchange: (value: string) => void } = $props();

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

{#if 'options' in extra}
	<label class="field">
		<span>{extra.label}</span>
		<select class="select" {value} onchange={(e) => onchange(e.currentTarget.value)}>
			{#each extra.options as o (o.id)}<option value={o.id}>{o.label}</option>{/each}
		</select>
	</label>
{:else if extra.kind !== 'ids'}
	<label class="field">
		<span>{extra.label}</span>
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
	<div class="field" role="group" aria-label={extra.label}>
		<span>{extra.label}</span>
		<MultiSearchSelect values={picked} placeholder={extra.hint} searchFn={search} onchange={pick} />
	</div>
{:else}
	<div class="field">
		<span>{extra.label}</span>
		<ChipSelect
			label={extra.label}
			options={extra.from.map(toPicked)}
			value={chosen}
			onchange={(v) => onchange(v.join(','))}
		/>
	</div>
{/if}

<style>
	.field {
		display: grid;
		grid-template-columns: 116px minmax(0, 1fr);
		align-items: center;
		gap: 12px;
	}
	.field > span:first-child {
		color: var(--text-md);
	}
	.typed {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.typed .input[type='number'] {
		width: 96px;
	}
	.hint {
		color: var(--text-lo);
		font-size: var(--fs-sm);
	}
</style>
