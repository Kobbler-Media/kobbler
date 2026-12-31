<script lang="ts">
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Modal, toasts } from '@koblibs/ui';
	import { setHomeRows, type HomeRowSetting } from '#lib/api/discover.js';
	import { sameRows, toInput } from '#lib/home/arrange.js';
	import { listHref } from '#lib/media/discover.js';
	import Fields from '#lib/settings/Fields.svelte';
	import TopicPage from '#lib/settings/TopicPage.svelte';
	import { link } from '#lib/shell/link.js';
	import DialogForm from '#lib/ui/DialogForm.svelte';
	import ReorderList from '#lib/ui/ReorderList.svelte';

	let { rows: loaded }: { rows: HomeRowSetting[] } = $props();

	let saved = $derived(loaded);
	let edits = $state.raw<HomeRowSetting[] | null>(null);
	let saving = $state(false);
	let naming = $state<{ id: string; title: string } | null>(null);

	const rows = $derived(edits ?? saved);
	const dirty = $derived(!sameRows(saved, rows));

	const change = (id: string, to: Partial<HomeRowSetting>) =>
		(edits = rows.map((r) => (r.id === id ? { ...r, ...to } : r)));

	function move(from: number, to: number) {
		const next = [...rows];
		next.splice(to, 0, ...next.splice(from, 1));
		edits = next;
	}

	function rename() {
		const title = naming?.title.trim();
		if (naming && title) change(naming.id, { title });
		naming = null;
	}

	async function save() {
		saving = true;
		try {
			saved = await setHomeRows(toInput(rows));
			edits = null;
			toasts.show('Home rows saved');
		} catch (e) {
			toasts.error('Could not save the rows', e);
		} finally {
			saving = false;
		}
	}
</script>

{#snippet saveBar()}
	<button class="btn btn-quiet btn-sm" disabled={saving} onclick={() => (edits = null)}>
		Reset
	</button>
	<button class="btn btn-primary btn-sm" disabled={saving} onclick={save}>
		{saving ? 'Saving…' : 'Save'}
	</button>
{/snippet}

<TopicPage id="homeRows" footer={dirty ? saveBar : undefined}>
	<ReorderList items={rows} name={(r) => r.title} onmove={move}>
		{#snippet row(r)}
			<a class={['name', { hidden: r.hidden }]} href={listHref(r)}>{r.title}</a>
		{/snippet}
		{#snippet after(r)}
			{#if r.custom}
				<button
					class="icon-btn"
					aria-label="Rename {r.title}"
					onclick={() => (naming = { id: r.id, title: r.title })}
				>
					<Pencil size={17} />
				</button>
				<button
					class="icon-btn"
					aria-label="Delete {r.title}"
					onclick={() => (edits = rows.filter((x) => x.id !== r.id))}
				>
					<Trash2 size={17} />
				</button>
			{/if}
			<button
				class="icon-btn"
				aria-label="Show {r.title} on Home"
				aria-pressed={!r.hidden}
				onclick={() => change(r.id, { hidden: !r.hidden })}
			>
				{#if r.hidden}<EyeOff size={18} />{:else}<Eye size={18} />{/if}
			</button>
		{/snippet}
	</ReorderList>
	<p class="muted add">
		To add a row, open <a href={link('/discover/popular')}>Popular</a>,
		<a href={link('/discover/trending')}>Trending</a>,
		<a href={link('/discover/upcoming')}>Upcoming</a>
		or <a href={link('/discover/new')}>New releases</a>, filter it the way you like and choose Add
		to Home.
	</p>
	<Fields id="homeRows" />
</TopicPage>

{#if naming}
	<Modal title="Rename row" width="420px" onClose={() => (naming = null)}>
		<DialogForm id="rename-row" onsubmit={rename}>
			<label class="field">
				<span class="label">Name</span>
				<input class="input" bind:value={naming.title} required maxlength="60" />
			</label>
		</DialogForm>
		{#snippet footer()}
			<button class="btn btn-quiet" onclick={() => (naming = null)}>Cancel</button>
			<button class="btn btn-primary" type="submit" form="rename-row">Rename</button>
		{/snippet}
	</Modal>
{/if}

<style>
	.name {
		flex: 1;
		min-width: 0;
		padding: 12px 8px;
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: 600;
	}
	.name:hover {
		color: var(--action);
	}
	.hidden {
		color: var(--text-lo);
	}
	.add {
		margin: 14px 0 6px;
		font-size: var(--fs-sm);
	}
	.add a {
		color: var(--action);
	}
</style>
