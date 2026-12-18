<script lang="ts">
	import type { Snippet } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { ApiError } from '#lib/api/client.js';
	import { updateSystemConfig, type SystemConfig } from '#lib/api/settings.js';
	import {
		toasts,
		advanced,
		buildPatch,
		fieldForError,
		humanizeError,
		toDraft,
		type Draft,
		FieldControl,
		SectionCard,
		SettingRow,
		isShown
	} from '@koblibs/ui';
	import { configFields, section, sectionDef } from './fields.js';

	let {
		id,
		config,
		before,
		after
	}: {
		id: string;
		config: SystemConfig;
		/** Rows rendered above the fields (status lines). */
		before?: Snippet;
		/** Rows rendered below the fields (test buttons, actions). */
		after?: Snippet;
	} = $props();

	const def = $derived(sectionDef(id));
	const fields = $derived(configFields(id));
	const raw = $derived(config as unknown as Record<string, unknown>);

	let edits = $state<Record<string, Draft>>({});
	let errors = $state<Record<string, string>>({});
	let sectionError = $state('');
	let saving = $state(false);

	const values = $derived(
		Object.fromEntries(
			fields.map((f) => [f.key, f.key in edits ? edits[f.key] : toDraft(f, raw[f.key])])
		)
	);
	const visible = $derived(
		fields.filter((f) => (advanced.on || !f.advanced) && isShown(f, values))
	);
	const dirty = $derived(
		fields.some((f) => f.key in edits && edits[f.key] !== toDraft(f, raw[f.key]))
	);

	function set(key: string, v: Draft) {
		edits = { ...edits, [key]: v };
		if (errors[key]) errors = { ...errors, [key]: '' };
	}

	function reset() {
		edits = {};
		errors = {};
		sectionError = '';
	}

	async function save() {
		const { patch, errors: local } = buildPatch(fields, raw, edits);
		errors = local;
		sectionError = '';
		if (Object.keys(local).length) return;
		if (!Object.keys(patch).length) return reset();
		saving = true;
		try {
			await updateSystemConfig(patch);
			await invalidateAll();
			edits = {};
			toasts.show(`${def.title} saved`);
		} catch (e) {
			if (e instanceof ApiError && e.status === 400) {
				const f = fieldForError(e.message, fields);
				const msg = advanced.on ? e.message : humanizeError(e.message, fields);
				if (f && visible.includes(f)) errors = { ...errors, [f.key]: msg };
				else sectionError = msg;
			} else {
				toasts.error(`Could not save ${def.title.toLowerCase()}`, e);
			}
		} finally {
			saving = false;
		}
	}
</script>

{#if visible.length || before || after}
	<SectionCard {...section(id)} showFooter={visible.length > 0}>
		{@render before?.()}
		{#each visible as f (f.key)}
			<SettingRow
				label={f.label}
				help={f.help}
				field={f.key}
				error={errors[f.key]}
				forId="cfg-{f.key}"
				stack={f.kind === 'list'}
			>
				<FieldControl
					field={f}
					id="cfg-{f.key}"
					value={values[f.key]}
					disabled={saving}
					onchange={(v) => set(f.key, v)}
				/>
			</SettingRow>
		{/each}
		{@render after?.()}
		{#snippet footer()}
			{#if sectionError}<p class="err" role="alert">{sectionError}</p>{/if}
			{#if dirty}<span class="muted small">Unsaved changes</span>{/if}
			<button class="btn btn-quiet btn-sm" disabled={!dirty || saving} onclick={reset}>
				Reset
			</button>
			<button class="btn btn-primary btn-sm" disabled={!dirty || saving} onclick={save}>
				{saving ? 'Saving…' : 'Save'}
			</button>
		{/snippet}
	</SectionCard>
{/if}

<style>
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
		margin-right: auto;
	}
	.small {
		font-size: var(--fs-sm);
	}
</style>
