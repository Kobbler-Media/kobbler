<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import * as api from '#lib/api/index.js';
	import type { PersonListItem } from '#lib/api/index.js';
	import { Avatar, toasts } from '@koblibs/ui';
	import type { PersonRef } from './castEdit.js';

	let { label, onpick }: { label: string; onpick: (p: PersonRef) => void } = $props();

	let q = $state('');
	let hits = $state<PersonListItem[]>([]);
	let open = $state(false);
	let creating = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let seq = 0;

	function lookup() {
		clearTimeout(timer);
		const term = q.trim();
		open = !!term;
		if (!term) return;
		timer = setTimeout(async () => {
			const mine = ++seq;
			try {
				const page = await api.listPeople({ q: term, limit: 8 });
				if (mine === seq) hits = page.items;
			} catch {
				if (mine === seq) hits = [];
			}
		}, 250);
	}

	function choose(p: PersonRef) {
		onpick(p);
		q = '';
		hits = [];
		open = false;
	}

	async function create() {
		const name = q.trim();
		creating = true;
		try {
			const { id } = await api.createPerson({ name });
			choose({ person_id: id, name, image: null });
		} catch (e) {
			toasts.error(`Could not add ${name}`, e);
		} finally {
			creating = false;
		}
	}

	const exact = $derived(hits.some((h) => h.name.toLowerCase() === q.trim().toLowerCase()));
</script>

<div class="picker">
	<input
		class="input"
		type="search"
		bind:value={q}
		oninput={lookup}
		onkeydown={(e) => e.key === 'Enter' && e.preventDefault()}
		placeholder={label}
		aria-label={label}
		autocomplete="off"
	/>
	{#if open}
		<ul class="pop" role="listbox" aria-label="People">
			{#each hits as h (h.id)}
				<li>
					<button
						type="button"
						role="option"
						aria-selected="false"
						onclick={() => choose({ person_id: h.id, name: h.name, image: h.image_url })}
					>
						<Avatar name={h.name} src={h.image_url} size={32} />
						<span>{h.name}</span>
					</button>
				</li>
			{/each}
			{#if !exact}
				<li>
					<button
						type="button"
						role="option"
						aria-selected="false"
						disabled={creating}
						onclick={create}
					>
						<span class="plus"><Plus size={18} /></span>
						<span>{creating ? 'Adding…' : `Add "${q.trim()}" as a new person`}</span>
					</button>
				</li>
			{/if}
		</ul>
	{/if}
</div>

<style>
	.picker {
		position: relative;
	}
	.pop {
		position: absolute;
		z-index: 5;
		inset-inline: 0;
		top: calc(100% + 4px);
		list-style: none;
		margin: 0;
		padding: 6px;
		border-radius: var(--r2);
		background: var(--elev3);
		border: 1px solid var(--line-soft);
		box-shadow: var(--shadow-lift);
		max-height: 300px;
		overflow-y: auto;
	}
	.pop button {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: var(--hit);
		padding: 4px 10px;
		border-radius: var(--r1);
		text-align: left;
	}
	.pop button:hover,
	.pop button:focus-visible {
		background: var(--elev2);
	}
	.plus {
		display: inline-grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: var(--elev2);
		color: var(--action);
	}
</style>
