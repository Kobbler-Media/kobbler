<script lang="ts">
	import { updateCastCharacter } from '#lib/api/cast.js';
	import type { BookCastCharacter } from '#lib/api/types.js';
	import { act } from './castAct.js';
	import { BIBLE_FIELDS, bibleText } from './castCharacter.js';

	interface Props {
		bookId: string;
		character: BookCastCharacter;
		onChanged: () => void;
		onClose: () => void;
	}

	let { bookId, character, onChanged, onClose }: Props = $props();

	const initial = () => ({
		name: character.name,
		aliases: character.aliases.join(', '),
		bible: Object.fromEntries(BIBLE_FIELDS.map((f) => [f, bibleText(character, f) ?? '']))
	});
	let form = $state(initial());
	let busy = $state(false);

	async function run(
		work: () => Promise<unknown>,
		failed: string,
		done?: string
	): Promise<boolean> {
		busy = true;
		const ok = await act(work, failed, done);
		busy = false;
		if (ok) onChanged();
		return ok;
	}

	async function save() {
		const ok = await run(
			() =>
				updateCastCharacter(bookId, character.id, {
					name: form.name.trim(),
					aliases: form.aliases
						.split(',')
						.map((a) => a.trim())
						.filter(Boolean),
					bible: Object.fromEntries(BIBLE_FIELDS.map((f) => [f, form.bible[f]?.trim() || null]))
				}),
			'Could not save the character',
			'Saved'
		);
		if (ok) onClose();
	}
</script>

<fieldset>
	<legend>Who they are</legend>
	<div class="grid">
		<label class="field"><span>Name</span><input class="input" bind:value={form.name} /></label>
		<label class="field">
			<span>Also called, separated by commas</span><input class="input" bind:value={form.aliases} />
		</label>
		{#each BIBLE_FIELDS as f (f)}
			<label class="field">
				<span class="cap">{f}</span><input class="input" bind:value={form.bible[f]} />
			</label>
		{/each}
	</div>
	<div class="row">
		<button
			type="button"
			class="btn btn-primary btn-sm"
			disabled={busy || !form.name.trim()}
			onclick={save}
		>
			Save
		</button>
		<button type="button" class="btn btn-quiet btn-sm" onclick={onClose}>Cancel</button>
		<span class="spacer"></span>
		{#if !character.narrator}
			<button
				type="button"
				class="btn btn-quiet btn-sm"
				disabled={busy}
				onclick={() =>
					run(
						() => updateCastCharacter(bookId, character.id, { generic: !character.generic }),
						'Could not change who reads them'
					)}
			>
				{character.generic ? 'Give them their own voice' : 'Let the narrator read them'}
			</button>
			{#if !character.generic}
				<button
					type="button"
					class="btn btn-quiet btn-sm"
					disabled={busy}
					title={character.pooled
						? 'Design a voice of their own, however few lines they have'
						: 'Share a voice with the other minor parts of their gender and age, however many lines they have'}
					onclick={() =>
						run(
							() => updateCastCharacter(bookId, character.id, { pooled: !character.pooled }),
							'Could not change their part'
						)}
				>
					{character.pooled ? 'Their own voice' : 'Make a minor part'}
				</button>
			{/if}
		{/if}
	</div>
</fieldset>
