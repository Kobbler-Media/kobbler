<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { errorText, toasts } from '@koblibs/ui';
	import { onDestroy, onMount, untrack } from 'svelte';
	import type { SkipSegment } from '#lib/api/types.js';
	import { SEGMENT_LABELS } from '../segments.js';
	import type { ThumbnailEntry } from '../thumbnails.js';
	import { formatClock } from '../timeline.js';
	import { useLayout } from '../ui/layout.svelte.js';
	import PlayButton from '../ui/PlayButton.svelte';
	import { exactClock, newSpan, parseClock, spanProblem, type Span } from './draft.js';
	import { keepInView, moveEdge, nearest, viewOf, type Edge, type View } from './edges.js';
	import Filmstrip from './Filmstrip.svelte';
	import type { SkipTarget } from './target.js';

	interface Props {
		title: string;
		target: SkipTarget;
		segments: SkipSegment[];
		position: number;
		duration: number;
		playing: boolean;
		thumbs: ThumbnailEntry[];
		onseek: (t: number) => void;
		onplay: (on: boolean) => void;
		onsaved: (saved: SkipSegment[]) => void;
		onclose: () => void;
	}

	let {
		title,
		target,
		segments,
		position,
		duration,
		playing,
		thumbs,
		onseek,
		onplay,
		onsaved,
		onclose
	}: Props = $props();

	const layout = useLayout();
	/** Seeking can restart a transcode, so the picture follows a dragged handle a little behind. */
	const FOLLOW_MS = 250;
	const TRY_BEFORE_S = 3;
	const TRY_AFTER_S = 3;

	const began = untrack(() => position);
	let before: Span[] = [];
	let spans = $state<Span[]>([]);
	let current = $state<number | null>(null);
	let edge = $state<Edge>('start');
	let view = $state.raw<View>({ from: 0, to: 60 });
	let adding = $state(false);
	let loading = $state(true);
	let saving = $state(false);
	let error = $state<string | null>(null);
	let trying = $state<{ start: number; end: number; jumped: boolean } | null>(null);
	let follow: ReturnType<typeof setTimeout> | undefined;

	const span = $derived(spans.find((s) => s.key === current) ?? null);
	const problem = $derived(
		spans.map((s) => spanProblem(s, spans, duration)).find((p) => p !== null) ?? null
	);
	const label = (s: Span) => SEGMENT_LABELS[s.type] ?? 'Part';
	const here = $derived(!!span && Math.abs(position - span[edge]) < 0.05);
	const EDGES = [
		['start', 'Start'],
		['end', 'End']
	] as const;

	onMount(() => {
		onplay(false);
		target
			.load(segments)
			.then((loaded) => {
				before = loaded;
				spans = loaded.map((s) => ({ ...s }));
				const at = nearest(spans, began);
				if (at === null) adding = true;
				else pick(at);
			})
			.catch((e: unknown) => (error = errorText(e, "Couldn't load the skip points.")))
			.finally(() => (loading = false));
	});
	onDestroy(() => clearTimeout(follow));

	function show(t: number, now: boolean) {
		clearTimeout(follow);
		if (now) onseek(t);
		else follow = setTimeout(() => onseek(t), FOLLOW_MS);
	}
	function pause() {
		trying = null;
		if (playing) onplay(false);
	}
	function pick(key: number, at: Edge = 'start') {
		const s = spans.find((x) => x.key === key);
		if (!s) return;
		pause();
		adding = false;
		current = key;
		edge = at;
		view = viewOf(s, duration);
		show(s[at], true);
	}
	function choose(which: Edge) {
		if (!span || edge === which) return;
		pause();
		edge = which;
		show(span[which], true);
	}
	function set(which: Edge, to: number, settle: 'drag' | 'drop' | 'step') {
		if (!span) return;
		pause();
		edge = which;
		span[which] = moveEdge(span, spans, which, to, duration);
		if (settle !== 'drag') view = keepInView(view, span[which], duration);
		show(span[which], settle === 'drop');
	}
	const step = (by: number) => span && set(edge, span[edge] + by, 'step');

	function typed(which: Edge, e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const t = parseClock(input.value);
		if (t !== null) set(which, t, 'drop');
		if (span) input.value = exactClock(span[which]);
	}
	function add(type: Span['type']) {
		const s = newSpan(type, Math.round(began), duration);
		const clash = spans.some((o) => o.type === type && o.start < s.end && s.start < o.end);
		if (clash)
			return void toasts.show(`There is already ${article(label(s))} here. Edit that one instead.`);
		spans = [...spans, s].sort((a, b) => a.start - b.start);
		pick(s.key);
	}
	const article = (what: string) => `${/^[aeiou]/i.test(what) ? 'an' : 'a'} ${what.toLowerCase()}`;

	function remove() {
		if (!span) return;
		const gone = label(span);
		const at = spans.indexOf(span);
		spans = spans.filter((s) => s.key !== current);
		const next = spans[Math.min(at, spans.length - 1)];
		if (next) pick(next.key);
		else {
			current = null;
			adding = true;
		}
		toasts.show(`${gone} removed. Save to keep the change.`);
	}

	function tryIt() {
		if (!span) return;
		trying = { start: span.start, end: span.end, jumped: false };
		onseek(Math.max(0, span.start - TRY_BEFORE_S));
		onplay(true);
	}
	$effect(() => {
		const at = position;
		const t = trying;
		if (!t) return;
		untrack(() => {
			if (!t.jumped && at >= t.start && at < t.end) {
				trying = { ...t, jumped: true };
				onseek(t.end);
				toasts.show(`Skipped ${formatClock(t.end - t.start)}`);
			} else if (t.jumped && at >= t.end + TRY_AFTER_S) pause();
		});
	});

	function leave() {
		onclose();
		onseek(began);
		onplay(true);
	}
	async function save() {
		saving = true;
		error = null;
		try {
			const saved = await target.save(before, spans);
			if (saved) {
				onsaved(saved);
				toasts.show('Saved for everyone who watches this');
			}
			leave();
		} catch (e) {
			error = errorText(e, "Couldn't save the skip points. Try again.");
		} finally {
			saving = false;
		}
	}

	export function key(e: KeyboardEvent): boolean {
		const el = e.target as HTMLElement;
		if (e.key === 'Escape') {
			if (adding && spans.length) adding = false;
			else leave();
			return true;
		}
		if (el.matches('input')) return false;
		if (e.key === ' ' && !el.matches('button:not([role="slider"])')) {
			trying = null;
			onplay(!playing);
			return true;
		}
		const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
		if (!by || !span) return false;
		step(by * (e.shiftKey ? 5 : 0.5));
		return true;
	}
</script>

{#snippet bin()}
	<button class="ic" aria-label="Remove this part" title="Remove this part" onclick={remove}>
		<Trash2 size={20} />
	</button>
{/snippet}
{#snippet saver()}
	<button class="worded go" disabled={loading || saving || problem !== null} onclick={save}>
		{saving ? 'Saving' : 'Save'}
	</button>
{/snippet}

<div
	class={['editor', { phone: layout.phone, upright: layout.upright }]}
	role="dialog"
	aria-label={title}
>
	<div class="top">
		<h2>{title}</h2>
		<div class="parts">
			{#each spans as s (s.key)}
				<button
					class={['worded', { on: s.key === current && !adding }]}
					onclick={() => pick(s.key)}
				>
					{label(s)}
					{#if spans.length < 4 && !layout.phone}
						<small>{formatClock(s.start)} to {formatClock(s.end)}</small>
					{/if}
				</button>
			{/each}
			{#if spans.length}
				<button class="worded" aria-expanded={adding} onclick={() => (adding = !adding)}>
					<Plus size={18} />Add
				</button>
			{/if}
		</div>
		{#if layout.phone && span && !adding}{@render bin()}{/if}
		<button class="worded" onclick={leave}>Cancel</button>
		{#if !layout.phone || adding || !span}{@render saver()}{/if}
	</div>

	{#if error ?? problem}<p class="problem" role="alert">{error ?? problem}</p>{/if}

	{#if loading}
		<p class="empty">Loading</p>
	{:else if adding || !span}
		{#if !spans.length}<p class="empty">Nothing to skip yet.</p>{/if}
		<div class="row" role="group" aria-label="Add a part at {formatClock(began)}">
			<span class="at">Add at {formatClock(began)}</span>
			{#each target.types as type (type)}
				<button class="worded" onclick={() => add(type)}>{SEGMENT_LABELS[type]}</button>
			{/each}
		</div>
	{:else}
		<Filmstrip
			{spans}
			{span}
			{edge}
			{view}
			label={label(span)}
			{position}
			{duration}
			{thumbs}
			onedge={choose}
			ondrag={(which, to, done) => set(which, to, done ? 'drop' : 'drag')}
			onseek={(t) => {
				trying = null;
				onseek(t);
			}}
		/>
		<div class="row">
			<PlayButton
				{playing}
				size={48}
				onclick={() => {
					trying = null;
					onplay(!playing);
				}}
			/>
			{#each EDGES as [which, name] (which)}
				<label class={['edge', { on: edge === which }]}>
					<span>{name}</span>
					<input
						inputmode="numeric"
						autocomplete="off"
						aria-label="{name} time"
						value={exactClock(span[which])}
						onfocus={() => choose(which)}
						onchange={(e) => typed(which, e)}
					/>
				</label>
			{/each}
			{#if layout.phone}<span class="gap"></span>
				<button class="worded try" onclick={tryIt}>Try</button>
				<button class="worded" disabled={here} onclick={() => set(edge, position, 'step')}>
					Set here
				</button>
			{/if}
			<button
				class="ic"
				aria-label="Half a second earlier"
				title="Half a second earlier"
				onclick={() => step(-0.5)}
			>
				<Minus size={20} />
			</button>
			<button
				class="ic"
				aria-label="Half a second later"
				title="Half a second later"
				onclick={() => step(0.5)}
			>
				<Plus size={20} />
			</button>
			{#if layout.phone}
				{@render saver()}
			{:else}
				<button class="worded" disabled={here} onclick={() => set(edge, position, 'step')}>
					Set to here
				</button>
				<span class="gap"></span>
				<button class="worded" onclick={tryIt}>Try the skip</button>
				{@render bin()}
			{/if}
		</div>
	{/if}
</div>

<style>
	.editor {
		position: absolute;
		inset: auto 0 0;
		z-index: 4;
		padding: 0 var(--right) max(20px, env(safe-area-inset-bottom)) var(--left);
	}
	.top {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 26px;
	}
	h2 {
		margin-right: 8px;
		font: 650 22px var(--font-display);
		white-space: nowrap;
	}
	.parts {
		display: flex;
		gap: 6px;
		min-width: 0;
		margin-right: auto;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.worded {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 9px;
		min-height: 44px;
		padding: 0 16px;
		border-radius: var(--pill);
		background: rgb(255 255 255 / 0.14);
		font-weight: 600;
		white-space: nowrap;
	}
	.worded:hover:not(:disabled) {
		background: rgb(255 255 255 / 0.22);
	}
	.worded.on {
		background: var(--text-hi);
		color: #1b1812;
	}
	.worded.go {
		background: var(--action);
		color: var(--on-action);
	}
	button:disabled {
		opacity: 0.5;
	}
	small {
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		opacity: 0.7;
	}
	.problem {
		margin-bottom: 26px;
		color: var(--err);
		font-weight: 600;
	}
	.empty {
		margin-bottom: 10px;
		color: var(--text-md);
	}
	.row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 52px;
	}
	.at {
		padding: 0 12px;
		font-weight: 600;
	}
	.gap {
		flex: 1;
	}
	.edge {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 6px 0 14px;
		border-radius: var(--pill);
		background: rgb(255 255 255 / 0.14);
		font-weight: 600;
	}
	.edge.on {
		background: var(--text-hi);
		color: #1b1812;
	}
	input {
		width: 80px;
		min-height: 34px;
		border: 0;
		border-radius: var(--pill);
		background: rgb(0 0 0 / 0.33);
		color: var(--text-hi);
		font: 600 15px var(--font);
		font-variant-numeric: tabular-nums;
		text-align: center;
	}
	.edge.on input {
		background: #1b1812;
	}
	.ic {
		display: grid;
		flex: none;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
	}
	.ic:hover {
		background: rgb(255 255 255 / 0.14);
	}
	.phone {
		padding-bottom: 12px;
	}
	.phone .top {
		gap: 6px;
		margin-bottom: 24px;
	}
	.phone h2 {
		margin-right: 2px;
		font-size: 16px;
	}
	.phone .worded {
		min-height: 48px;
		padding: 0 13px;
		font-size: 14px;
	}
	.phone .ic {
		width: 48px;
		height: 48px;
	}
	.phone .row {
		gap: 3px;
	}
	.phone .edge {
		gap: 5px;
		min-height: 48px;
		padding-left: 10px;
	}
	.phone input {
		width: 58px;
		min-height: 40px;
		font-size: 12.5px;
	}
	.upright .top,
	.upright .row {
		flex-wrap: wrap;
	}
	.upright .top {
		margin-bottom: 34px;
	}
	.upright .parts {
		order: 3;
		width: 100%;
	}
	.upright h2 {
		flex: 1;
	}
	.upright .row {
		gap: 8px 6px;
		justify-content: flex-end;
	}
	.upright .row .gap {
		display: none;
	}
	@media (max-width: 900px) {
		.editor:not(.phone) .top {
			flex-wrap: wrap;
		}
		.editor:not(.phone) h2 {
			flex: 1;
		}
		.editor:not(.phone) .parts {
			order: 3;
			width: 100%;
		}
	}
	@media (max-width: 700px) {
		.phone:not(.upright) .edge span {
			display: none;
		}
		.phone:not(.upright) .edge {
			padding-left: 6px;
		}
	}
</style>
