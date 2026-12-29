<script lang="ts">
	import { addCastVoiceChange } from '#lib/api/cast.js';
	import type { BookCastCharacter } from '#lib/api/types.js';
	import { act } from './castAct.js';

	interface Props {
		bookId: string;
		character: BookCastCharacter;
		onChanged: () => void;
	}

	let { bookId, character, onChanged }: Props = $props();

	let from = $state(2);
	let what = $state('');
	let sound = $state('');
	let busy = $state(false);

	async function add() {
		busy = true;
		const step = { from_chapter: from - 1, change: what, description: sound };
		if (
			await act(
				() => addCastVoiceChange(bookId, character.id, step),
				'Could not add the voice change',
				'Voice change added'
			)
		) {
			what = sound = '';
			onChanged();
		}
		busy = false;
	}
</script>

<fieldset>
	<legend>Their voice changes later in the book</legend>
	<div class="row">
		<label class="field narrow">
			<span>From chapter</span>
			<input class="input" type="number" min="2" bind:value={from} />
		</label>
		<label class="field grow">
			<span>What changes</span>
			<input class="input" bind:value={what} placeholder="For example, hoarse" />
		</label>
	</div>
	<label class="field">
		<span>How they sound from then on</span>
		<textarea class="input" rows="2" bind:value={sound}></textarea>
	</label>
	<div class="row">
		<button
			type="button"
			class="btn btn-quiet btn-sm"
			disabled={busy || !(from >= 2)}
			onclick={add}
		>
			Add voice change
		</button>
	</div>
</fieldset>
