<script lang="ts">
	import { onDestroy, type Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import {
		FieldControl,
		SettingRow,
		toasts,
		toDraft,
		type Draft,
		type FieldDef
	} from '@koblibs/ui';
	import { planSave, refusedLine } from './autosave.js';

	let {
		field,
		raw,
		save,
		compact = false,
		after
	}: {
		field: FieldDef;
		/** The stored value. */
		raw: unknown;
		save: (patch: Record<string, unknown>) => Promise<unknown>;
		/** Leaves the help out, for a section's short view. */
		compact?: boolean;
		/** Beside the control, such as a way back to the default. */
		after?: Snippet;
	} = $props();

	const id = $props.id();
	const beside = $derived(compact || ['number', 'select', 'toggle'].includes(field.kind));
	const typed = $derived(field.kind !== 'toggle' && field.kind !== 'select');

	let draft = $state<Draft>();
	let phase = $state<'' | 'saving' | 'saved'>('');
	let error = $state('');
	let gone = false;
	let fade: ReturnType<typeof setTimeout> | undefined;
	const value = $derived(draft ?? toDraft(field, raw));
	const unsaved = $derived(typed && draft !== undefined && draft !== toDraft(field, raw));

	function change(v: Draft) {
		draft = v;
		error = '';
		phase = '';
		if (!typed) void commit();
	}

	function revert() {
		draft = undefined;
		error = '';
	}

	async function commit() {
		if (draft === undefined) return;
		const sent = draft;
		const plan = planSave(field, raw, sent);
		if (plan.kind === 'none') return revert();
		if (plan.kind === 'invalid') return void (error = plan.error);
		phase = 'saving';
		try {
			await save(plan.patch);
			if (draft === sent) draft = undefined;
			phase = 'saved';
			clearTimeout(fade);
			fade = setTimeout(() => (phase = ''), 2500);
			if (field.restart) toasts.show(`${field.label} saved. Restart the server to use it.`);
		} catch (e) {
			if (draft === sent) draft = undefined;
			phase = '';
			error = refusedLine(e);
			if (gone) toasts.error(`Could not save ${field.label.toLowerCase()}`, e);
		}
	}

	function commitOnLeave(node: HTMLElement) {
		const leave = (e: FocusEvent) => {
			if (!node.contains(e.relatedTarget as Node | null)) void commit();
		};
		const key = (e: KeyboardEvent) => {
			if (!typed) return;
			if (e.key === 'Enter') void commit();
			else if (e.key === 'Escape' && unsaved) {
				e.stopPropagation();
				revert();
			}
		};
		node.addEventListener('focusout', leave);
		node.addEventListener('keydown', key);
		return () => {
			node.removeEventListener('focusout', leave);
			node.removeEventListener('keydown', key);
		};
	}

	// Going back or following a link with a box still focused must not lose what was typed.
	onDestroy(() => {
		gone = true;
		clearTimeout(fade);
		if (unsaved) void commit();
	});
</script>

<SettingRow
	label={field.label}
	help={compact ? '' : field.help}
	field={field.key}
	showKey={false}
	{error}
	forId={id}
	inline={beside}
>
	{#snippet badge()}
		{#if field.restart}<span class="restart">Needs a restart</span>{/if}
	{/snippet}
	<div class={['ctl', { typed, beside }]} {@attach commitOnLeave}>
		<span class={['state', { ok: phase === 'saved' }]} role="status">
			{#if phase === 'saved'}<Check size={16} /> Saved{:else if phase === 'saving'}Saving…{:else if unsaved && !error}Enter
				to save{/if}
		</span>
		<FieldControl {field} {id} {value} onchange={change} />
		{@render after?.()}
	</div>
</SettingRow>

<style>
	.ctl {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
		min-width: 0;
		position: relative;
	}
	.state {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		white-space: nowrap;
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.state.ok {
		color: var(--ok);
	}
	.restart {
		padding: 1px 8px;
		border-radius: var(--pill);
		background: color-mix(in srgb, var(--warn) 16%, transparent);
		color: var(--warn);
		font-size: var(--fs-xs);
		font-weight: 600;
		white-space: nowrap;
	}
	/* Beside a wide box the word would squeeze it, so it sits inside the box's right edge. */
	.typed .state {
		position: absolute;
		right: 10px;
		bottom: calc(100% + 2px);
	}
	@media (max-width: 600px) {
		.ctl:not(.beside) {
			flex: 1;
		}
	}
</style>
