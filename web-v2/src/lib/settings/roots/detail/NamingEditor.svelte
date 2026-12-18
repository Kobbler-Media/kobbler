<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { tick } from 'svelte';
	import { ApiError } from '#lib/api/client.js';
	import { updateMediaRoot } from '#lib/api/media-roots.js';
	import type { MediaRoot } from '#lib/api/types.js';
	import { toasts, SectionCard } from '@koblibs/ui';
	import {
		DEFAULT_TEMPLATE,
		SAMPLES,
		TOKENS,
		effectiveTemplate,
		insertAt,
		previewSegments,
		templateToSave,
		tokenText,
		unknownTokens
	} from './naming.js';

	let { root }: { root: MediaRoot } = $props();

	const type = $derived(root.media_type);
	const current = $derived(effectiveTemplate(root.naming_template, type));
	let text = $state('');
	let saving = $state(false);
	let error = $state('');
	let area = $state<HTMLTextAreaElement>();

	$effect(() => {
		text = current;
		error = '';
	});

	const dirty = $derived(templateToSave(text, type) !== current);
	const isDefault = $derived(templateToSave(text, type) === DEFAULT_TEMPLATE[type]);
	const unknown = $derived(unknownTokens(text, type));

	async function insert(token: string) {
		const r = insertAt(text, area?.selectionStart ?? text.length, token);
		text = r.text;
		await tick();
		area?.focus();
		area?.setSelectionRange(r.caret, r.caret);
	}

	async function save() {
		saving = true;
		error = '';
		try {
			await updateMediaRoot(root.id, { naming_template: templateToSave(text, type) });
			toasts.show('Naming template saved');
			await invalidateAll();
		} catch (e) {
			if (e instanceof ApiError && [400, 409, 422].includes(e.status)) error = e.message;
			toasts.error('Could not save the naming template', e);
		} finally {
			saving = false;
		}
	}
</script>

<SectionCard
	id="root-naming"
	title="Naming template"
	help="How files are named and foldered when they are added or reorganised."
>
	<label class="lbl" for="root-template">Template</label>
	<textarea
		id="root-template"
		class="input mono"
		rows="2"
		spellcheck="false"
		bind:this={area}
		bind:value={text}></textarea>
	{#if unknown.length}
		<p class="warn">
			{unknown.map((u) => `{${u}}`).join(', ')}
			{unknown.length === 1 ? 'is' : 'are'} not filled in for this kind of folder and will be left out.
		</p>
	{/if}
	{#if error}<p class="err" role="alert">{error}</p>{/if}

	<p class="lbl">Insert</p>
	<div class="tokens">
		{#each TOKENS[type] as t (t.name)}
			<button type="button" class="token" onclick={() => insert(tokenText(t))}>{t.label}</button>
		{/each}
	</div>

	<p class="lbl">Preview</p>
	<ul class="preview">
		{#each SAMPLES[type] as s (s.label)}
			<li>
				{#if SAMPLES[type].length > 1}<span class="muted case">{s.label}</span>{/if}
				<code>{previewSegments(text, s.data).join(' / ')}</code>
			</li>
		{/each}
	</ul>

	{#snippet footer()}
		{#if !isDefault}<button
				type="button"
				class="btn btn-quiet btn-sm reset"
				disabled={saving}
				onclick={() => (text = DEFAULT_TEMPLATE[type])}
			>
				Use the default
			</button>{/if}
		<button
			type="button"
			class="btn btn-quiet btn-sm"
			disabled={!dirty || saving}
			onclick={() => (text = current)}
		>
			Undo changes
		</button>
		<button type="button" class="btn btn-primary btn-sm" disabled={!dirty || saving} onclick={save}>
			{saving ? 'Saving…' : 'Save'}
		</button>
	{/snippet}
</SectionCard>

<style>
	.lbl {
		display: block;
		font-weight: 600;
		margin: 12px 0 6px;
	}
	.mono {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-sm);
		min-height: 72px;
	}
	.tokens {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.token {
		min-height: 40px;
		padding: 0 14px;
		border-radius: var(--pill);
		border: 1px solid var(--line);
		font-weight: 600;
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.token:hover {
		background: var(--elev2);
		color: var(--text-hi);
	}
	.preview {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.preview li {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.case {
		font-size: var(--fs-sm);
	}
	code {
		overflow-wrap: anywhere;
		color: var(--text-hi);
		font-size: var(--fs-sm);
	}
	.warn {
		color: var(--acc-wanted);
		font-size: var(--fs-sm);
		margin-top: 6px;
	}
	.err {
		color: var(--err);
		font-size: var(--fs-sm);
		margin-top: 6px;
	}
	.reset {
		margin-right: auto;
	}
</style>
