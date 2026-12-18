<script lang="ts">
	import { goto } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import { route } from '#lib/shell/link.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import { day, drop, text } from '#lib/media/fields.js';
	import ArtPick from '#lib/ui/ArtPick.svelte';

	let { onClose }: { onClose: () => void } = $props();

	const f = $state({ name: '', birth: '', bio: '' });
	let portrait = $state<File | null>(null);

	async function save() {
		const name = text(f.name);
		if (!name) throw new Error('A person needs a name.');
		const { id } = await api.createPerson(
			drop({ name, birth_date: day(f.birth), bio: text(f.bio) })
		);
		if (portrait)
			await api
				.uploadPersonImage(id, portrait)
				.catch((e) => toasts.error(`Added ${name}, but the portrait did not upload`, e));
		toasts.show(`Added ${name}`);
		onClose();
		await goto(route('/people/[id]', { id }));
	}
</script>

<EditorSheet
	title="New person"
	submitLabel="Add person"
	busyLabel="Adding…"
	onSubmit={save}
	{onClose}
	hint="Add them to a cast from a movie or show's Manage tab."
>
	{#snippet art()}
		<ArtPick label="Portrait" ratio="3 / 4" bind:file={portrait} />
	{/snippet}
	<label class="wide">Name<input class="input" bind:value={f.name} required /></label>
	<label>Born<input class="input" type="date" bind:value={f.birth} /></label>
	<label class="wide">
		Biography<textarea class="input" rows="5" bind:value={f.bio}></textarea>
	</label>
</EditorSheet>
