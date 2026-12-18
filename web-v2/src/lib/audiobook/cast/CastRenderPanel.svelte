<script lang="ts">
	import Headphones from '@lucide/svelte/icons/headphones';
	import Lock from '@lucide/svelte/icons/lock';
	import { startBookCastRender } from '#lib/api/cast.js';
	import type { BookCast } from '#lib/api/types.js';
	import { formatLeft } from '#lib/media/format.js';
	import { route } from '#lib/shell/link.js';
	import { act } from './castAct.js';
	import { percent, renderLabel, renderTodo, staleSummary } from './castSteps.js';

	interface Props {
		bookId: string;
		cast: BookCast;
		onChanged: () => void;
		onReview: () => void;
	}

	let { bookId, cast, onChanged, onReview }: Props = $props();

	let starting = $state(false);
	const r = $derived(cast.render);
	const rendering = $derived(cast.state === 'rendering');
	const ready = $derived(r.unapproved.length === 0);
	const todo = $derived(renderTodo(r));
	const done = $derived(percent(r.chapters.done, r.chapters.total));

	async function start() {
		starting = true;
		if (
			await act(() => startBookCastRender(bookId), 'Could not start rendering', 'Rendering started')
		)
			onChanged();
		starting = false;
	}
</script>

<section class="panel">
	<div class="row">
		<h2>Render the audiobook</h2>
		<span class="spacer"></span>
		<span class="muted">{r.chapters.done}/{r.chapters.total} chapters up to date</span>
		{#if !rendering}
			<button
				type="button"
				class="btn btn-primary"
				disabled={starting || !ready || (todo === 0 && r.audiobook !== null)}
				onclick={start}
			>
				{renderLabel(r)}
			</button>
		{/if}
	</div>

	{#if rendering || r.chapters.done > 0}
		<div
			class="bar"
			role="progressbar"
			aria-label="Rendered chapters"
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={done}
		>
			<span style:width="{done}%"></span>
		</div>
	{/if}

	{#if todo > 0 && r.eta_seconds !== null}
		<p class="muted">
			About {formatLeft(r.eta_seconds)} of rendering for {todo === 1
				? '1 chapter'
				: `${todo} chapters`}.
		</p>
	{/if}
	{#if r.chapters.stale > 0}
		<p class="muted">{staleSummary(r)}</p>
	{/if}

	{#if r.audiobook}
		<a
			class="btn btn-quiet btn-sm open"
			href={route('/audiobooks/[id]', { id: r.audiobook.book_id })}
		>
			<Headphones size={16} /> Open the audiobook
		</a>
	{/if}

	{#if !ready}
		<div class="blocked">
			<p>
				<Lock size={18} />
				<span>
					{r.unapproved.length === 1
						? '1 voice still needs'
						: `${r.unapproved.length} voices still need`} approving before the book can be rendered.
				</span>
			</p>
			<button type="button" class="btn btn-quiet btn-sm" onclick={onReview}>Review voices</button>
		</div>
	{/if}
</section>

<style>
	.panel {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 18px 20px;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r3);
	}
	.row,
	.blocked {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	h2 {
		font-size: var(--fs-lg);
	}
	.spacer {
		flex: 1;
	}
	.bar {
		height: 6px;
		border-radius: var(--pill);
		background: var(--progress-track);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
		transition: width 0.4s;
	}
	.blocked p {
		flex: 1 1 260px;
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.blocked :global(svg) {
		flex: none;
	}
	.open {
		align-self: flex-start;
	}
	.blocked {
		padding: 12px 14px;
		border-radius: var(--r2);
		background: var(--elev2);
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
</style>
