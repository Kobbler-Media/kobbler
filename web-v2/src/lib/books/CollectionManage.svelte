<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { Modal, ManageCard, Confirm, toasts, errorText } from '@koblibs/ui';
	import type { Book } from '#lib/api/types.js';
	import { route } from '#lib/shell/link.js';
	import { chasing, missing } from './want.js';
	import { OPS, plural, type Kind } from './collection.js';
	import type { CollectionEntity } from './collectionEdit.js';
	import CollectionEdit from './CollectionEdit.svelte';
	import CollectionMatch from './CollectionMatch.svelte';

	let {
		kind,
		entity,
		books,
		canReleases,
		onReleases
	}: {
		kind: Kind;
		entity: CollectionEntity & { auto_want_mode?: string; identifiers?: Record<string, string> };
		books: Book[];
		canReleases: boolean;
		onReleases: () => void;
	} = $props();

	const ops = $derived(OPS[kind]);
	const nMissing = $derived(missing(books).length);
	const nChasing = $derived(chasing(books).length);
	let busy = $state('');
	let dialog = $state<'' | 'edit' | 'match'>('');
	let confirmUnwant = $state(false);
	let merging = $state(false);
	let mergeQuery = $state('');
	let mergeResults = $state<{ id: string; name: string; book_count: number }[] | null>(null);
	let mergeTarget = $state<{ id: string; name: string } | null>(null);
	let mergeError = $state('');

	async function act(
		key: string,
		fn: () => Promise<unknown>,
		done: string | ((r: unknown) => string)
	) {
		busy = key;
		try {
			const r = await fn();
			toasts.show(typeof done === 'string' ? done : done(r));
			await invalidateAll();
		} catch (e) {
			toasts.error('That did not work', e);
		} finally {
			busy = '';
		}
	}

	async function findMerge(e: SubmitEvent) {
		e.preventDefault();
		mergeError = '';
		try {
			mergeResults = (await ops.search(mergeQuery.trim())).filter((x) => x.id !== entity.id);
		} catch (err) {
			mergeError = errorText(err, 'Search failed');
		}
	}
</script>

<div class="grid">
	<ManageCard title={ops.wantTitle}>
		<p class="muted small">
			kobbler keeps checking the metadata provider for books it doesn't have yet. This picks which
			of them it goes and gets.
		</p>
		<select
			class="select"
			aria-label={ops.wantTitle}
			value={entity.auto_want_mode ?? ops.defaultMode}
			disabled={!!busy}
			onchange={(e) => {
				const v = e.currentTarget.value;
				void act('mode', () => ops.setWant(entity.id, v), 'Saved');
			}}
		>
			{#each ops.modes as m (m.id)}<option value={m.id}>{m.label}</option>{/each}
		</select>
	</ManageCard>

	<ManageCard title="Wanted">
		<p class="muted small">
			{plural(nMissing, 'book')} not in the library and not wanted, {plural(nChasing, 'book')} being looked
			for.
		</p>
		<div class="btns">
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || nMissing === 0}
				onclick={() =>
					act(
						'want',
						() => ops.wantAll(entity.id),
						(n) => `Wanted ${plural(n as number, 'book')}`
					)}
			>
				Want all missing
			</button>
			<button
				class="btn btn-quiet btn-sm"
				disabled={!!busy || nChasing === 0}
				onclick={() => (confirmUnwant = true)}
			>
				Stop wanting all
			</button>
			{#if canReleases}<button class="btn btn-quiet btn-sm" onclick={onReleases}>
					Search releases
				</button>{/if}
		</div>
	</ManageCard>

	<ManageCard title="Details">
		<p class="muted small">
			{entity.identifiers?.hardcover
				? 'Linked to Hardcover.'
				: "Not linked to Hardcover yet, so kobbler can't look for missing books."}
		</p>
		<div class="btns">
			<button class="btn btn-quiet btn-sm" onclick={() => (dialog = 'edit')}>Edit details…</button>
			<button class="btn btn-quiet btn-sm" onclick={() => (dialog = 'match')}>
				{entity.identifiers?.hardcover ? 'Fix match…' : 'Find on Hardcover…'}
			</button>
			{#if entity.identifiers?.hardcover}
				<button
					class="btn btn-quiet btn-sm"
					disabled={!!busy}
					onclick={() =>
						act(
							'refresh',
							() => ops.refresh(entity.id),
							(r) => (r as { message?: string })?.message || 'Refreshing metadata'
						)}
				>
					Refresh metadata
				</button>
			{/if}
			<button class="btn btn-quiet btn-sm" onclick={() => (merging = true)}>
				Merge into another {ops.noun}…
			</button>
		</div>
	</ManageCard>
</div>

{#if dialog === 'edit'}
	<CollectionEdit {kind} {entity} onClose={() => (dialog = '')} />
{:else if dialog === 'match'}
	<CollectionMatch {kind} {entity} onClose={() => (dialog = '')} />
{/if}

{#if confirmUnwant}
	<Confirm
		title="Stop wanting {plural(nChasing, 'book')}?"
		message="kobbler stops looking for every book of {entity.name} it is still chasing. Downloads already running are not cancelled."
		confirmLabel="Stop wanting"
		onCancel={() => (confirmUnwant = false)}
		onConfirm={async () => {
			const n = await ops.unwantAll(entity.id);
			confirmUnwant = false;
			toasts.show(`Stopped looking for ${plural(n, 'book')}`);
			await invalidateAll();
		}}
	/>
{/if}

{#if merging && !mergeTarget}
	<Modal title="Merge {entity.name} into…" onClose={() => (merging = false)} width="520px">
		<p class="muted small">Books move to the {ops.noun} you pick and {entity.name} is removed.</p>
		<form class="find" onsubmit={findMerge}>
			<input
				class="input"
				bind:value={mergeQuery}
				placeholder="Search by name"
				aria-label="Search"
			/>
			<button class="btn btn-primary btn-sm" type="submit" disabled={!mergeQuery.trim()}>
				Search
			</button>
		</form>
		{#if mergeError}<p class="err" role="alert">{mergeError}</p>{/if}
		{#if mergeResults}
			{#if mergeResults.length === 0}<p class="muted">Nothing matches.</p>{/if}
			<ul class="pick">
				{#each mergeResults as r (r.id)}
					<li>
						<button onclick={() => (mergeTarget = r)}>
							<span>{r.name}</span><span class="muted">{plural(r.book_count, 'book')}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</Modal>
{/if}

{#if mergeTarget}
	{const t = $derived(mergeTarget)}
	<Confirm
		title="Merge into {t.name}?"
		message="Every book of {entity.name} moves to {t.name}, and {entity.name} is deleted. This can't be undone."
		confirmLabel="Merge"
		onCancel={() => (mergeTarget = null)}
		onConfirm={async () => {
			await ops.merge(entity.id, t.id);
			toasts.show(`Merged into ${t.name}`);
			await goto(
				kind === 'author'
					? route('/authors/[id]', { id: t.id })
					: route('/series/[id]', { id: t.id })
			);
		}}
	/>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr));
		gap: 16px;
		align-items: start;
	}
	.small {
		font-size: var(--fs-sm);
	}
	p.small {
		margin-bottom: 12px;
	}
	.btns {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.find {
		display: flex;
		gap: 8px;
		margin-bottom: 12px;
	}
	.pick {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
		max-height: 45vh;
		overflow-y: auto;
	}
	.pick button {
		width: 100%;
		display: flex;
		justify-content: space-between;
		gap: 12px;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: var(--r2);
		background: var(--elev2);
	}
	.pick button:hover {
		background: var(--elev3);
	}
	.err {
		color: var(--err);
	}
</style>
