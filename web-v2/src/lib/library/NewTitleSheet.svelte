<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import * as api from '#lib/api/index.js';
	import { route } from '#lib/shell/link.js';
	import { toasts, EditorSheet } from '@koblibs/ui';
	import ArtPick from '#lib/ui/ArtPick.svelte';
	import {
		bookTitlePayload,
		videoTitlePayload,
		type NewKind,
		type NewTitleForm
	} from './newTitle.js';

	let {
		kind,
		initialTitle = '',
		onClose
	}: { kind: NewKind; initialTitle?: string; onClose: () => void } = $props();

	const NOUN = { movie: 'movie', tv: 'show', book: 'book' } as const;
	const f = $state<NewTitleForm>({
		title: untrack(() => initialTitle),
		year: '',
		description: '',
		authors: ''
	});
	let poster = $state<File | null>(null);
	let backdrop = $state<File | null>(null);

	async function create(): Promise<string> {
		const missing = new Error(`The ${NOUN[kind]} needs a title.`);
		if (kind === 'book') {
			const body = bookTitlePayload(f);
			if (!body) throw missing;
			const { id } = await api.createBook(body);
			await upload([[poster, (p) => api.uploadBookCover(id, p)]]);
			return route('/books/[id]', { id });
		}
		const body = videoTitlePayload(f);
		if (!body) throw missing;
		if (kind === 'movie') {
			const { id } = await api.createMovie(body);
			await upload([
				[poster, (p) => api.uploadMoviePoster(id, p)],
				[backdrop, (b) => api.uploadMovieBackdrop(id, b)]
			]);
			return route('/movies/[id]', { id });
		}
		const { id } = await api.createTvShow(body);
		await upload([
			[poster, (p) => api.uploadTvShowPoster(id, p)],
			[backdrop, (b) => api.uploadTvShowBackdrop(id, b)]
		]);
		return route('/tv/[id]', { id });
	}

	// The title exists by now, so a failed upload is reported but doesn't undo it.
	async function upload(pairs: [File | null, (f: File) => Promise<void>][]) {
		for (const [file, send] of pairs)
			if (file)
				await send(file).catch((e) =>
					toasts.error('The title was added, but an image did not upload', e)
				);
	}

	async function save() {
		const href = await create();
		toasts.show(`Added ${f.title.trim()}`);
		onClose();
		await goto(href);
	}
</script>

<EditorSheet
	title="New {NOUN[kind]}"
	submitLabel="Add {NOUN[kind]}"
	busyLabel="Adding…"
	onSubmit={save}
	{onClose}
	hint="You can add cast, more artwork and other details after it is created."
>
	{#snippet art()}
		<ArtPick label={kind === 'book' ? 'Cover' : 'Poster'} ratio="2 / 3" bind:file={poster} />
		{#if kind !== 'book'}<ArtPick label="Backdrop" ratio="16 / 9" bind:file={backdrop} />{/if}
	{/snippet}
	<label class="wide">Title<input class="input" bind:value={f.title} required /></label>
	{#if kind === 'book'}
		<label class="wide">
			Authors<input
				class="input"
				bind:value={f.authors}
				placeholder="Separate several with commas"
			/>
		</label>
		<label>Published<input class="input" type="date" bind:value={f.year} /></label>
	{:else}
		<label>Year<input class="input" bind:value={f.year} inputmode="numeric" maxlength="4" /></label>
	{/if}
	<label class="wide">
		{kind === 'book' ? 'Description' : 'Overview'}<textarea
			class="input"
			rows="5"
			bind:value={f.description}></textarea>
	</label>
</EditorSheet>
