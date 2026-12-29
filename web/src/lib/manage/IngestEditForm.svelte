<script lang="ts">
	import { errorText } from '@koblibs/ui';
	import * as api from '#lib/api/index.js';
	import type { Book } from '#lib/api/types.js';
	import { splitAuthors } from './ingest.js';

	let { item, onSaved }: { item: Book; onSaved: () => Promise<void> } = $props();

	const initial = () => ({
		title: item.title ?? '',
		authors: (item.authors ?? []).map((a) => a.name).join(', '),
		series: item.series_name ?? '',
		index: item.series_index != null ? String(item.series_index) : '',
		publisher: item.publisher ?? '',
		pubdate: item.pubdate?.slice(0, 10) ?? '',
		language: item.language ?? '',
		description: item.description ?? ''
	});
	let f = $state(initial());
	let busy = $state(false);
	let error = $state('');
	let saved = $state(false);

	$effect(() => {
		void item.updated_at;
		f = initial();
	});

	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		saved = false;
		try {
			const idx = f.index.trim() ? Number(f.index) : null;
			if (idx != null && Number.isNaN(idx))
				throw new Error('The series number has to be a number.');
			await api.updateBook(item.id, {
				title: f.title.trim(),
				authors: splitAuthors(f.authors),
				series_name: f.series.trim() || null,
				series_index: idx,
				publisher: f.publisher.trim() || null,
				pubdate: f.pubdate || null,
				language: f.language.trim() || null,
				description: f.description.trim() || null
			});
			await onSaved();
			saved = true;
		} catch (err) {
			error = errorText(err, 'Could not save.');
		} finally {
			busy = false;
		}
	}
</script>

<form onsubmit={save}>
	<label class="wide">Title <input class="input" bind:value={f.title} required /></label>
	<label class="wide">
		Authors <input
			class="input"
			bind:value={f.authors}
			placeholder="Separate several with commas"
		/>
	</label>
	<label>Series <input class="input" bind:value={f.series} /></label>
	<label>Number in series <input class="input" bind:value={f.index} inputmode="decimal" /></label>
	<label>Publisher <input class="input" bind:value={f.publisher} /></label>
	<label>Published <input class="input" type="date" bind:value={f.pubdate} /></label>
	<label>Language <input class="input" bind:value={f.language} placeholder="en" /></label>
	<label class="wide">
		Description <textarea class="input" rows="5" bind:value={f.description}></textarea>
	</label>
	<div class="wide foot">
		{#if error}<span class="err" role="alert">{error}</span>{:else if saved}<span
				class="ok"
				role="status"
			>
				Saved
			</span>{/if}
		<button class="btn btn-quiet" type="button" disabled={busy} onclick={() => (f = initial())}>
			Undo changes
		</button>
		<button class="btn btn-primary" disabled={busy || !f.title.trim()}>
			{busy ? 'Saving…' : 'Save details'}
		</button>
	</div>
</form>

<style>
	form {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
		gap: 14px 16px;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: var(--fs-sm);
		color: var(--text-lo);
	}
	.wide {
		grid-column: 1 / -1;
	}
	.foot {
		display: flex;
		gap: 8px;
		justify-content: flex-end;
		align-items: center;
		flex-wrap: wrap;
	}
	.err {
		color: var(--err);
		margin-right: auto;
	}
	.ok {
		color: var(--ok);
		margin-right: auto;
	}
</style>
