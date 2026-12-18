<script lang="ts">
	import { auth } from '#lib/state/auth.svelte.js';
	import { goto, invalidateAll } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import type { PersonDetail } from '#lib/api/types.js';
	import { ManageCard, Confirm, toasts } from '@koblibs/ui';
	import { link } from '#lib/shell/link.js';

	let { person, onimage }: { person: PersonDetail; onimage: () => void } = $props();

	let busy = $state('');
	let confirmDelete = $state(false);
	let name = $state('');
	let sortName = $state('');
	let bio = $state('');
	let birth = $state('');
	let death = $state('');

	$effect(() => {
		name = person.name;
		sortName = person.sort_name ?? '';
		bio = person.bio ?? '';
		birth = person.birth_date ?? '';
		death = person.death_date ?? '';
	});

	async function act(key: string, fn: () => Promise<unknown>, done: string) {
		busy = key;
		try {
			await fn();
			toasts.show(done);
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = '';
		}
	}

	function setMode(v: string) {
		void act('want', () => api.setPersonAutoWant(person.id, v), 'Saved');
	}

	function save(e: Event) {
		e.preventDefault();
		const body = {
			name: name.trim(),
			sort_name: sortName.trim() || null,
			bio: bio.trim() || null,
			birth_date: birth || null,
			death_date: death || null
		};
		void act('save', () => api.updatePerson(person.id, body), 'Saved');
	}

	async function upload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		busy = 'image';
		try {
			await api.uploadPersonImage(person.id, file);
			toasts.show('Portrait updated');
			onimage();
		} catch (err) {
			toasts.error('Could not upload the portrait', err);
		} finally {
			busy = '';
			input.value = '';
		}
	}
</script>

<div class="grid">
	<ManageCard title="Want their films">
		<select
			class="select"
			aria-label="Want their films"
			value={person.auto_want_mode || 'none'}
			disabled={busy === 'want'}
			onchange={(e) => setMode(e.currentTarget.value)}
		>
			<option value="all">All their films</option>
			<option value="new_only">Their new films</option>
			<option value="none">Nothing</option>
		</select>
	</ManageCard>

	<ManageCard title="Metadata">
		<p class="muted small">
			Pull the latest biography, portrait and credits from the metadata provider.
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy}
				onclick={() => act('refresh', () => api.refreshPersonMetadata(person.id), 'Refresh queued')}
			>
				Refresh metadata
			</button>
			<label class="btn btn-quiet btn-sm upload">
				{busy === 'image' ? 'Uploading…' : 'Upload portrait'}
				<input class="sr-only" type="file" accept="image/*" onchange={upload} disabled={!!busy} />
			</label>
		</div>
	</ManageCard>

	<ManageCard title="Details">
		<form class="form" onsubmit={save}>
			<label>Name<input class="input" required bind:value={name} /></label>
			<label>Sort name<input class="input" bind:value={sortName} /></label>
			<div class="two">
				<label>Born<input class="input" type="date" bind:value={birth} /></label>
				<label>Died<input class="input" type="date" bind:value={death} /></label>
			</div>
			<label>Biography<textarea class="input" rows="5" bind:value={bio}></textarea></label>
			<div>
				<button class="btn btn-primary btn-sm" disabled={!!busy || !name.trim()}>
					{busy === 'save' ? 'Saving…' : 'Save'}
				</button>
			</div>
		</form>
	</ManageCard>

	{#if auth.isAdmin}
		<ManageCard title="Remove">
			<p class="muted small">
				Removes this person and their cast and crew links. Movies and shows stay.
			</p>
			<div>
				<button class="btn btn-quiet btn-sm danger" onclick={() => (confirmDelete = true)}>
					Delete person…
				</button>
			</div>
		</ManageCard>
	{/if}
</div>

{#if confirmDelete}
	<Confirm
		title="Delete {person.name}?"
		message="This removes the person and their credits on your movies and shows. This can't be undone."
		confirmLabel="Delete person"
		onCancel={() => (confirmDelete = false)}
		onConfirm={async () => {
			await api.deletePerson(person.id);
			toasts.show(`Deleted ${person.name}`);
			await goto(link('/people'));
		}}
	/>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
		gap: 16px;
		padding: 0 var(--gutter);
		align-items: start;
	}
	.small {
		font-size: var(--fs-sm);
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.upload {
		cursor: pointer;
	}
	.upload:focus-within {
		outline: 2px solid var(--action);
		outline-offset: 2px;
	}
	.form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.form label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 12px;
	}
	.danger {
		color: var(--err);
	}
</style>
