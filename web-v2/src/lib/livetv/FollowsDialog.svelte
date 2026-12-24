<script lang="ts">
	import { Modal } from '@koblibs/ui';
	import Trash from '@lucide/svelte/icons/trash-2';
	import { follows } from './follows.svelte.js';

	let { onClose }: { onClose: () => void } = $props();

	let term = $state('');
	let busy = $state(false);

	async function add(e: SubmitEvent) {
		e.preventDefault();
		if (!term.trim()) return;
		busy = true;
		await follows.add(term.trim(), 'contains');
		busy = false;
		term = '';
	}
</script>

<Modal title="Following" {onClose} width="520px" sheet bottomSheet>
	<p class="muted intro">
		Star a show or a team in the guide, or add a word here to follow every title that has it.
	</p>
	<form onsubmit={add}>
		<input
			class="input"
			placeholder="Team, show or sport"
			aria-label="Word to follow"
			bind:value={term}
		/>
		<button class="btn btn-primary" disabled={busy || !term.trim()}>Follow</button>
	</form>
	{#if follows.failed && !follows.loaded}
		<p class="err" role="alert">
			Could not load what you follow.
			<button class="btn btn-quiet btn-sm" onclick={() => follows.load()}>Try again</button>
		</p>
	{:else if follows.loaded && !follows.items.length}
		<p class="muted">You don't follow anything yet.</p>
	{/if}
	<ul>
		{#each follows.items as f (f.id)}
			<li>
				<span>
					<strong>{f.term}</strong>
					<span class="muted">{f.match === 'title' ? 'This title' : 'Any title with this'}</span>
				</span>
				<button
					class="icon-btn"
					aria-label="Stop following {f.term}"
					onclick={() => follows.remove([f])}
				>
					<Trash size={18} />
				</button>
			</li>
		{/each}
	</ul>
</Modal>

<style>
	.intro {
		margin: 14px 0;
	}
	form {
		display: flex;
		gap: 8px;
		margin-bottom: 14px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		min-height: 48px;
		border-bottom: 1px solid var(--line-soft);
	}
	li strong {
		margin-right: 6px;
		overflow-wrap: anywhere;
	}
	.err {
		color: var(--err);
	}
</style>
