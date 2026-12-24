<script lang="ts">
	import { Switch, toasts } from '@koblibs/ui';
	import { updateMenu } from '#lib/api/auth.js';
	import { moveItem } from '#lib/audiobook/fileOrder.js';
	import { reorder, SECTIONS, type MenuEntry } from '#lib/shell/menu.js';
	import { ENTRIES } from '#lib/shell/nav.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import ReorderList from '#lib/ui/ReorderList.svelte';

	const rows = $derived(auth.menu.filter((e) => e.id in ENTRIES));
	const label = (e: MenuEntry) => ENTRIES[e.id].label;

	let saving: Promise<unknown> = Promise.resolve();

	/** Shown at once and saved one at a time, so quick moves land in the order they were made. */
	function save(menu: MenuEntry[], ordered: boolean) {
		const before = { menu: auth.menu, menu_ordered: auth.menuOrdered };
		auth.setMenu({ menu, menu_ordered: ordered });
		const shown = auth.menu;
		saving = saving.then(async () => {
			try {
				await updateMenu(
					ordered ? menu.map((e) => e.id) : [],
					menu.filter((e) => e.hidden).map((e) => e.id)
				);
			} catch (e) {
				if (auth.menu === shown) auth.setMenu(before);
				toasts.error('Could not save your menu', e);
			}
		});
	}

	function move(from: number, to: number) {
		const ids = moveItem(rows, from, to).map((e) => e.id);
		save(reorder(auth.menu, ids), true);
	}

	const show = (id: string, on: boolean) =>
		save(
			auth.menu.map((e) => (e.id === id ? { ...e, hidden: !on } : e)),
			auth.menuOrdered
		);

	async function reset() {
		try {
			auth.setMenu(await updateMenu([], []));
		} catch (e) {
			toasts.error('Could not reset your menu', e);
		}
	}
</script>

<p class="muted">
	Home always comes first. Hiding a section takes it out of your menu, Home, search and calendar on
	every device you use. Nobody else is affected.
</p>
<ReorderList items={rows} name={label} onmove={move}>
	{#snippet row(e)}
		{const Icon = $derived(ENTRIES[e.id].icon)}
		<span class={['name', { off: e.hidden }]}>
			<Icon size={20} strokeWidth={1.8} aria-hidden="true" />
			{label(e)}
		</span>
	{/snippet}
	{#snippet after(e)}
		<span class="switch">
			<Switch checked={!e.hidden} label="Show {label(e)}" onchange={(on) => show(e.id, on)} />
		</span>
	{/snippet}
</ReorderList>
{#if rows.some((e) => e.id === 'iptv') && rows.some((e) => e.id === 'livetv')}
	<p class="muted small">
		{SECTIONS.iptv} opens inside {SECTIONS.livetv}, so the two share one place in the menu here: the
		higher of the two.
	</p>
{/if}
<button class="btn btn-quiet btn-sm" onclick={reset}>Back to default</button>

<style>
	p {
		margin: 8px 0 16px;
		max-width: 64ch;
	}
	.small {
		margin-top: 12px;
		font-size: var(--fs-sm);
	}
	.name {
		flex: 1;
		display: flex;
		align-items: center;
		gap: 14px;
		min-width: 0;
		min-height: 52px;
		padding-left: 6px;
		font-weight: 600;
	}
	.off {
		color: var(--text-lo);
	}
	.switch {
		display: inline-flex;
		padding: 0 14px 0 10px;
	}
	button {
		margin: 12px 0;
	}
</style>
