<script lang="ts">
	import Art from '#lib/ui/Art.svelte';
	import {
		EDITED,
		formValue,
		isEmpty,
		optionsFor,
		pickedOption,
		same,
		type FieldSpec,
		type Source,
		type Values
	} from './sources.js';

	let {
		spec,
		original,
		sources,
		form = $bindable(),
		artRatio = '2 / 3'
	}: {
		spec: FieldSpec;
		original: Values;
		sources: Source[];
		form: Values;
		artRatio?: string;
	} = $props();

	const uid = $props.id();
	const opts = $derived(optionsFor(spec, original, sources));
	const picked = $derived(pickedOption(spec, form[spec.key], opts));
	const value = $derived(form[spec.key]);
	const changed = $derived(!same(spec.kind, value, original[spec.key]));
	const items = (v: unknown) =>
		Array.isArray(v)
			? v.map(String)
			: String(v ?? '')
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean);

	function choose(id: string) {
		const o = opts.find((x) => x.id === id);
		if (o) form = { ...form, [spec.key]: formValue(spec, o.value) };
	}
</script>

<div class={['row', { long: spec.kind === 'long' }]}>
	<label class="name" for={uid}>
		{spec.label}
		{#if changed}<span class="tag">Will change</span>{/if}
	</label>
	<select id={uid} class="select" value={picked} onchange={(e) => choose(e.currentTarget.value)}>
		{#each opts as o (o.id)}<option value={o.id}>
				{o.label}{isEmpty(spec.kind, o.value) ? ' (nothing)' : ''}
			</option>{/each}
		{#if picked === EDITED}<option value={EDITED} disabled>Your edit</option>{/if}
	</select>
	<div class="preview">
		{#if isEmpty(spec.kind, value)}
			<span class="none">{spec.kind === 'art' ? 'No image' : 'Nothing here'}</span>
		{:else if spec.kind === 'art'}
			<span class={['thumb', { wide: spec.key !== 'poster' && spec.key !== 'cover' }]}>
				<Art
					src={String(value)}
					ratio={spec.key === 'poster' || spec.key === 'cover' ? artRatio : '16 / 9'}
					fit={spec.key === 'logo' ? 'contain' : 'cover'}
					seed={spec.label}
					alt=""
				/>
			</span>
		{:else if spec.kind === 'list'}
			<span class="chips">
				{#each items(value) as c (c)}<span class="chip">{c}</span>{/each}
			</span>
		{:else}
			<span class="text">{String(value)}</span>
		{/if}
	</div>
</div>

<style>
	.row {
		display: grid;
		grid-template-columns: minmax(120px, 170px) minmax(150px, 210px) minmax(0, 1fr);
		gap: 8px 16px;
		align-items: center;
		padding: 12px 0;
		border-top: 1px solid var(--line-soft);
	}
	.row.long {
		align-items: start;
	}
	.name {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-weight: 600;
	}
	.tag {
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--action);
	}
	.select {
		min-height: var(--hit);
	}
	.preview {
		min-width: 0;
	}
	.text {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		color: var(--text-md);
		line-height: 1.5;
	}
	.long .text {
		-webkit-line-clamp: 4;
		line-clamp: 4;
		font-size: var(--fs-sm);
	}
	.none {
		color: var(--text-xlo);
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		height: 26px;
		padding: 0 10px;
		border-radius: var(--pill);
		background: var(--elev3);
		font-size: var(--fs-sm);
	}
	.thumb {
		display: block;
		width: 56px;
		border-radius: var(--r1);
		overflow: hidden;
		background: var(--elev2);
	}
	.thumb.wide {
		width: 150px;
	}
	@media (max-width: 699px) {
		.row {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		}
		.preview {
			grid-column: 1 / -1;
		}
	}
</style>
