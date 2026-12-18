<script lang="ts">
	import { Modal, toasts, errorText } from '@koblibs/ui';

	type Target = { id: string; title: string; detail?: string | null };

	let {
		title,
		hint,
		placeholder = 'Search by title',
		find,
		move,
		onClose
	}: {
		title: string;
		hint: string;
		placeholder?: string;
		find: (q: string) => Promise<Target[]>;
		/** Resolves once the file is moved; the sheet closes on success. */
		move: (target: Target) => Promise<void>;
		onClose: () => void;
	} = $props();

	let query = $state('');
	let results = $state<Target[] | null>(null);
	let error = $state('');
	let searching = $state(false);
	let moving = $state('');

	async function search(e: SubmitEvent) {
		e.preventDefault();
		if (!query.trim()) return;
		searching = true;
		error = '';
		try {
			results = await find(query.trim());
		} catch (err) {
			error = errorText(err, 'Search failed');
		} finally {
			searching = false;
		}
	}

	async function pick(t: Target) {
		moving = t.id;
		try {
			await move(t);
			onClose();
		} catch (err) {
			toasts.error('Could not move the file', err);
		} finally {
			moving = '';
		}
	}
</script>

<Modal {title} {onClose} width="560px" sheet>
	<p class="muted hint">{hint}</p>
	<form onsubmit={search}>
		<input class="input" bind:value={query} {placeholder} aria-label={placeholder} />
		<button class="btn btn-primary" type="submit" disabled={searching || !query.trim()}>
			Search
		</button>
	</form>
	{#if error}
		<p class="err" role="alert">{error}</p>
	{:else if searching}
		<p class="muted">Searching…</p>
	{:else if results && results.length === 0}
		<p class="muted">Nothing else matches.</p>
	{:else if results}
		<ul>
			{#each results as t (t.id)}
				<li>
					<div>
						<strong>{t.title}</strong>
						{#if t.detail}<span class="muted">{t.detail}</span>{/if}
					</div>
					<button class="btn btn-quiet btn-sm" disabled={!!moving} onclick={() => pick(t)}>
						{moving === t.id ? 'Moving…' : 'Move here'}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</Modal>

<style>
	.hint {
		margin-bottom: 12px;
		font-size: var(--fs-sm);
	}
	form {
		display: flex;
		gap: 8px;
		margin-bottom: 12px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-height: 50vh;
		overflow-y: auto;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 12px;
		border-radius: var(--r2);
		background: var(--elev2);
	}
	li div {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.err {
		color: var(--err);
	}
</style>
