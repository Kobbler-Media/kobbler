<script lang="ts">
	import { moveCastName, updateCastCharacter } from '#lib/api/cast.js';
	import type { BookCastCharacter } from '#lib/api/types.js';
	import { act } from './castAct.js';

	interface Props {
		bookId: string;
		character: BookCastCharacter;
		others: BookCastCharacter[];
		onChanged: () => void;
	}

	let { bookId, character, others, onChanged }: Props = $props();

	let name = $state('');
	let to = $state('');
	let newName = $state('');
	let busy = $state(false);

	const aliasNames = $derived(character.names.slice(1));

	async function run(work: () => Promise<unknown>, failed: string, done: string) {
		busy = true;
		if (await act(work, failed, done)) {
			name = newName = to = '';
			onChanged();
		}
		busy = false;
	}
</script>

<fieldset>
	<legend>One of their names is someone else</legend>
	<div class="row">
		<label class="field grow">
			<span>Name</span>
			<select class="select" bind:value={name}>
				<option value="">Choose a name…</option>
				{#each aliasNames as n (n.name)}<option value={n.name}>
						{n.name} ({n.lines} lines)
					</option>{/each}
			</select>
		</label>
		<button
			type="button"
			class="btn btn-quiet btn-sm"
			disabled={busy || !name}
			onclick={() =>
				run(
					() => updateCastCharacter(bookId, character.id, { name }),
					'Could not rename them',
					'Renamed'
				)}
		>
			Use as main name
		</button>
	</div>
	<div class="row">
		<label class="field grow">
			<span>Move it and its lines to</span>
			<select class="select" bind:value={to}>
				<option value="">A new character</option>
				{#each others as o (o.id)}<option value={o.id}>{o.name}</option>{/each}
			</select>
		</label>
		{#if !to}
			<label class="field grow">
				<span>New character's name</span>
				<input class="input" bind:value={newName} placeholder={name || 'The name itself'} />
			</label>
		{/if}
		<button
			type="button"
			class="btn btn-quiet btn-sm"
			disabled={busy || !name}
			onclick={() =>
				run(
					() =>
						moveCastName(bookId, character.id, {
							name,
							...(to ? { character_id: to } : { new_name: newName.trim() || name })
						}),
					'Could not move the name',
					'Name moved'
				)}
		>
			Move
		</button>
	</div>
</fieldset>
