<script lang="ts">
	import type { DetailField } from './adapter.js';
	import type { Values } from './sources.js';
	import ChipsInput from './ChipsInput.svelte';

	let {
		fields,
		form = $bindable(),
		genres
	}: {
		fields: DetailField[];
		form: Values;
		genres: () => Promise<{ name: string; sub: string }[]>;
	} = $props();

	const uid = $props.id();
	const str = (k: string) => String(form[k] ?? '');
	const set = (k: string, v: unknown) => (form = { ...form, [k]: v });
</script>

<div class="grid">
	{#each fields as f (f.key)}
		{const id = $derived(`${uid}-${f.key}`)}
		{#if f.input === 'check'}
			<label class={['check', { wide: f.wide }]}>
				<input
					type="checkbox"
					checked={!!form[f.key]}
					onchange={(e) => set(f.key, e.currentTarget.checked)}
				/>
				{f.label}
			</label>
		{:else}
			<div class={['field', { wide: f.wide }]}>
				<label for={id}>{f.label}</label>
				{#if f.input === 'textarea'}
					<textarea
						{id}
						class="input"
						rows="5"
						value={str(f.key)}
						oninput={(e) => set(f.key, e.currentTarget.value)}></textarea>
				{:else if f.input === 'chips' || f.input === 'titles'}
					<ChipsInput
						{id}
						value={(form[f.key] as string | string[]) ?? ''}
						array={f.input === 'titles'}
						noun={f.input === 'titles' ? 'title' : f.key === 'authors' ? 'author' : 'genre'}
						placeholder={f.placeholder}
						suggest={f.key === 'genres' ? genres : undefined}
						onchange={(v) => set(f.key, v)}
					/>
					{#if f.key === 'genres'}<span class="help">
							Type to add. Enter picks the top suggestion; Backspace removes the last one.
						</span>{/if}
				{:else if f.input === 'select'}
					<select
						{id}
						class="select"
						value={str(f.key)}
						onchange={(e) => set(f.key, e.currentTarget.value)}
					>
						{#each f.options ?? [] as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
					</select>
				{:else}
					<input
						{id}
						class="input"
						type={f.input === 'date' ? 'date' : 'text'}
						inputmode={f.input === 'number' ? 'numeric' : undefined}
						maxlength={f.maxlength}
						required={f.required}
						placeholder={f.placeholder}
						value={str(f.key)}
						oninput={(e) => set(f.key, e.currentTarget.value)}
					/>
				{/if}
			</div>
		{/if}
	{/each}
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
		gap: 16px 20px;
		align-content: start;
		min-width: 0;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.wide {
		grid-column: 1 / -1;
	}
	label {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-md);
	}
	.check {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: var(--hit);
		color: var(--text-hi);
		font-size: var(--fs-md);
	}
	.check input {
		width: 20px;
		height: 20px;
	}
	textarea {
		resize: vertical;
		line-height: 1.55;
	}
	.help {
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
</style>
