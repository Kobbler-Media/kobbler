<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import X from '@lucide/svelte/icons/x';
	import { untrack } from 'svelte';
	import type { SkipSegment } from '#lib/api/types.js';
	import { SEGMENT_LABELS } from '../segments.js';
	import { formatClock } from '../timeline.js';
	import { newSpan, parseClock, spanProblem, type Span } from './draft.js';
	import type { SkipTarget } from './target.js';

	interface Props {
		target: SkipTarget;
		segments: SkipSegment[];
		position: number;
		duration: number;
		onSeek: (t: number) => void;
		/** The draft as segments, for the timeline to show while editing. */
		onDraft: (draft: SkipSegment[] | null) => void;
		onSaved: (saved: SkipSegment[]) => void;
		onClose: () => void;
	}

	let { target, segments, position, duration, onSeek, onDraft, onSaved, onClose }: Props = $props();

	let before = $state<Span[]>([]);
	let spans = $state<Span[]>([]);
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);

	const problems = $derived(new Map(spans.map((s) => [s.key, spanProblem(s, spans, duration)])));
	const valid = $derived([...problems.values()].every((p) => p === null));
	const label = (s: Span) => SEGMENT_LABELS[s.type] ?? 'Segment';

	$effect(() => {
		const t = target;
		untrack(() => {
			loading = true;
			t.load(segments)
				.then((loaded) => {
					before = loaded;
					spans = loaded.map((s) => ({ ...s }));
				})
				.catch(() => (error = "Couldn't load the skip points."))
				.finally(() => (loading = false));
		});
		return () => onDraft(null);
	});

	$effect(() => {
		onDraft(
			spans.map((s) => ({
				segment_type: s.type,
				start_seconds: s.start,
				end_seconds: s.end,
				source: 'manual'
			}))
		);
	});

	function setEdge(span: Span, edge: 'start' | 'end', value: number) {
		span[edge] = Math.max(0, Math.round(value * 10) / 10);
	}

	function typed(span: Span, edge: 'start' | 'end', e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const t = parseClock(input.value);
		if (t === null) input.value = formatClock(span[edge]);
		else setEdge(span, edge, t);
	}

	function add(type: Span['type']) {
		spans = [...spans, newSpan(type, position, duration)].sort((a, b) => a.start - b.start);
	}

	async function save() {
		saving = true;
		error = null;
		try {
			const saved = await target.save(before, spans);
			if (saved) onSaved(saved);
			onClose();
		} catch {
			error = "Couldn't save the skip points. Try again.";
		} finally {
			saving = false;
		}
	}
</script>

<aside class="panel" aria-label="Fix skip points">
	<header>
		<h2>Fix skip points</h2>
		<button class="icon-btn" aria-label="Close" onclick={onClose}><X size={20} /></button>
	</header>
	<div class="body">
		<p class="hint">Play or drag to the right moment, then set the start or end there.</p>
		{#if loading}
			<p class="empty">Loading…</p>
		{:else if spans.length === 0}
			<p class="empty">Nothing to skip yet.</p>
		{/if}
		<ul>
			{#each spans as span (span.key)}
				{const problem = $derived(problems.get(span.key))}
				<li class={{ bad: !!problem }}>
					<div class="top">
						<span class={['dot', { ad: span.type === 'ad_break' }]}></span>
						<strong>{label(span)}</strong>
						<button
							class="icon-btn"
							aria-label="Play from the start of this {label(span).toLowerCase()}"
							onclick={() => onSeek(Math.max(0, span.start - 2))}
						>
							<Play size={16} />
						</button>
						<button
							class="icon-btn remove"
							aria-label="Remove this {label(span).toLowerCase()}"
							onclick={() => (spans = spans.filter((s) => s.key !== span.key))}
						>
							<Trash2 size={16} />
						</button>
					</div>
					{#each ['start', 'end'] as const as edge (edge)}
						<div class="edge">
							<label for="skip-{span.key}-{edge}">{edge === 'start' ? 'Starts' : 'Ends'}</label>
							<input
								id="skip-{span.key}-{edge}"
								inputmode="numeric"
								autocomplete="off"
								value={formatClock(span[edge])}
								onchange={(e) => typed(span, edge, e)}
							/>
							<button class="btn btn-ghost now" onclick={() => setEdge(span, edge, position)}>
								Set to {formatClock(position)}
							</button>
						</div>
					{/each}
					{#if problem}<p class="problem">{problem}</p>{/if}
				</li>
			{/each}
		</ul>
		{#if target.canAdd && !loading}
			<div class="add" role="group" aria-label="Add a skip point here">
				{#each target.types as type (type)}
					<button class="chip" onclick={() => add(type)}>
						<Plus size={14} />
						{SEGMENT_LABELS[type]}
					</button>
				{/each}
			</div>
		{/if}
	</div>
	<footer>
		{#if error}<p class="problem" role="alert">{error}</p>{/if}
		<div class="actions">
			<button class="btn btn-ghost" onclick={onClose}>Cancel</button>
			<button class="btn btn-primary" disabled={loading || saving || !valid} onclick={save}>
				{saving ? 'Saving…' : 'Save'}
			</button>
		</div>
	</footer>
</aside>

<style>
	.panel {
		position: absolute;
		top: 16px;
		right: 16px;
		bottom: 116px;
		width: min(400px, calc(100% - 32px));
		display: flex;
		flex-direction: column;
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		border-radius: var(--r4);
		box-shadow: var(--shadow-lift);
		z-index: 4;
		overflow: hidden;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 16px 12px 4px 24px;
	}
	h2 {
		font-size: var(--fs-lg);
	}
	.body {
		flex: 1;
		overflow-y: auto;
		padding: 0 16px 12px;
	}
	.hint,
	.empty {
		color: var(--text-md);
		font-size: var(--fs-sm);
		padding: 4px 8px 12px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 10px;
	}
	li {
		padding: 8px 12px 12px;
		border-radius: var(--r3);
		background: var(--elev2);
		border: 1px solid transparent;
	}
	li.bad {
		border-color: var(--err);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.top strong {
		flex: 1;
	}
	.dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--action);
	}
	.dot.ad {
		background: var(--err);
	}
	.remove {
		color: var(--err);
	}
	.edge {
		display: grid;
		grid-template-columns: 56px 92px 1fr;
		align-items: center;
		gap: 8px;
		margin-top: 6px;
	}
	label {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	input {
		min-height: var(--hit);
		padding: 0 10px;
		border-radius: var(--r2);
		border: 1px solid var(--line-soft);
		background: var(--bg);
		color: var(--text-hi);
		font-variant-numeric: tabular-nums;
		width: 100%;
	}
	.now {
		justify-self: start;
		font-variant-numeric: tabular-nums;
	}
	.problem {
		color: var(--err);
		font-size: var(--fs-sm);
		margin-top: 8px;
	}
	.add {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		padding: 14px 0 4px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: var(--hit);
		padding: 0 14px;
		border-radius: 999px;
		background: var(--elev2);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.chip:hover {
		background: color-mix(in srgb, var(--action) 18%, var(--elev2));
	}
	footer {
		padding: 12px 16px;
		border-top: 1px solid var(--line-soft);
	}
	footer .problem {
		margin: 0 0 8px;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	@media (max-width: 700px) {
		.panel {
			top: auto;
			left: 0;
			right: 0;
			bottom: 120px;
			width: 100%;
			max-height: calc(100% - 200px);
			border-radius: var(--r4);
		}
	}
</style>
