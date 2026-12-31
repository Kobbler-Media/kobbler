<script lang="ts">
	import { Modal, toasts } from '@koblibs/ui';
	import { getHomeRows, setHomeRows, type HomeRowSetting, type SeeAll } from '#lib/api/discover.js';
	import { keepRow } from '#lib/home/arrange.js';
	import DialogForm from '#lib/ui/DialogForm.svelte';

	/** Keeps a list, as it is narrowed now, as a row on everyone's Home. */
	let { row, suggested, onclose }: { row: SeeAll; suggested: string; onclose: () => void } =
		$props();

	// svelte-ignore state_referenced_locally
	let title = $state(suggested);
	let replaces = $state('');
	let rows = $state.raw<HomeRowSetting[] | null>(null);
	let busy = $state(false);
	const own = $derived((rows ?? []).filter((r) => r.custom));

	getHomeRows().then(
		(r) => (rows = r),
		(e) => {
			toasts.error('Could not load the Home rows', e);
			onclose();
		}
	);

	async function save() {
		if (!rows || !title.trim()) return;
		busy = true;
		try {
			await setHomeRows(keepRow(rows, { ...row, title: title.trim() }, replaces || undefined));
			toasts.show(`${title.trim()} will be on Home in a moment`);
			onclose();
		} catch (e) {
			toasts.error('Could not save the row', e);
		} finally {
			busy = false;
		}
	}
</script>

<Modal
	title="Add to Home"
	subtitle="Everyone on this server gets a row of this list, filtered as it is now."
	width="460px"
	onClose={onclose}
>
	<DialogForm id="add-row" onsubmit={save}>
		<label class="field">
			<span class="label">Name</span>
			<input class="input" bind:value={title} required maxlength="60" />
		</label>
		{#if own.length}
			<label class="field">
				<span class="label">Where</span>
				<select
					class="select"
					bind:value={replaces}
					onchange={() => (title = own.find((r) => r.id === replaces)?.title ?? suggested)}
				>
					<option value="">A new row</option>
					{#each own as r (r.id)}<option value={r.id}>In place of {r.title}</option>{/each}
				</select>
			</label>
		{/if}
	</DialogForm>
	{#snippet footer()}
		<button class="btn btn-quiet" onclick={onclose}>Cancel</button>
		<button class="btn btn-primary" type="submit" form="add-row" disabled={busy || !rows}>
			{busy ? 'Saving…' : 'Save'}
		</button>
	{/snippet}
</Modal>
