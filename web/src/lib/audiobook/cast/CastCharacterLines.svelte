<script lang="ts">
	import { onDestroy } from 'svelte';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Brain from '@lucide/svelte/icons/brain';
	import {
		getCastCharacterLines,
		reassignCastLine,
		suggestCastSpeakers,
		type CastLineSpeaker
	} from '#lib/api/cast.js';
	import type {
		BookCastCharacter,
		BookCastCharacterLine,
		BookCastSuggestion
	} from '#lib/api/types.js';
	import { toasts } from '@koblibs/ui';
	import { act } from './castAct.js';
	import { waitForJob } from './castJob.js';
	import { moveLines } from './castMoves.js';
	import {
		changesSpeaker,
		groupByTarget,
		lineKey,
		lineRef,
		MOST_ASKED,
		suggestionTarget,
		suggestionsOf,
		type LineRef,
		type MoveTarget
	} from './castSuggest.js';
	import { isTyping } from './keys.js';
	import CastBookWindow from './CastBookWindow.svelte';
	import CastLineRow from './CastLineRow.svelte';
	import CastMoveBar from './CastMoveBar.svelte';

	interface Props {
		bookId: string;
		character: BookCastCharacter;
		characters: BookCastCharacter[];
		onChanged: () => void;
		onBack: () => void;
	}

	let { bookId, character, characters, onChanged, onBack }: Props = $props();

	let lines = $state<BookCastCharacterLine[]>([]);
	let loaded = $state(false);
	let busy = $state(false);
	let focusKey = $state<string | null>(null);
	let selected = $state<string[]>([]);
	let version = $state(0);
	let suggestions = $state<Record<string, BookCastSuggestion>>({});
	let asking = $state(false);
	let following: ReturnType<typeof waitForJob> | null = null;

	const speakers = $derived(characters.filter((c) => !c.narrator));
	const others = $derived(speakers.filter((c) => c.id !== character.id));
	const byId = $derived(new Map(characters.map((c) => [c.id, c])));
	const focused = $derived(lines.find((l) => lineKey(l) === focusKey) ?? null);
	const picked = $derived(lines.filter((l) => selected.includes(lineKey(l))));
	const changes = $derived(
		lines
			.map((l) => suggestions[lineKey(l)])
			.filter((s): s is BookCastSuggestion => !!s && changesSpeaker(s, character.id))
	);
	const askCount = $derived(picked.length > 0 ? picked.length : lines.length);

	async function load() {
		try {
			lines = (await getCastCharacterLines(bookId, character.id)).lines;
			if (!lines.some((l) => lineKey(l) === focusKey))
				focusKey = lines[0] ? lineKey(lines[0]) : null;
			selected = selected.filter((k) => lines.some((l) => lineKey(l) === k));
		} catch (e) {
			toasts.error('Could not load their lines', e);
		} finally {
			loaded = true;
		}
	}

	$effect(() => {
		void character.id;
		void load();
	});

	onDestroy(() => following?.cancel());

	async function run(
		work: () => Promise<unknown>,
		failed: string,
		done?: string
	): Promise<boolean> {
		busy = true;
		const ok = await act(work, failed, done);
		busy = false;
		onChanged();
		version++;
		await load();
		return ok;
	}

	const move = (keys: LineRef[], to: MoveTarget) =>
		moveLines(bookId, character.id, speakers, keys, to);
	const count = (n: number) => (n === 1 ? '1 line' : `${n} lines`);

	function reassign(l: LineRef, to: CastLineSpeaker) {
		void run(
			() => reassignCastLine(bookId, l.segment_index, l.span_start, to),
			'Could not set who says the line'
		);
	}

	function moveSelected(to: MoveTarget): Promise<boolean> {
		const keys = picked.map(lineRef);
		return run(
			async () => {
				await move(keys, to);
				selected = [];
			},
			'Could not move the lines',
			`Moved ${count(keys.length)}`
		);
	}

	function dismiss(s: BookCastSuggestion) {
		const rest = { ...suggestions };
		delete rest[lineKey(s)];
		suggestions = rest;
	}

	function accept(s: BookCastSuggestion) {
		void run(async () => {
			await move([lineRef(s)], suggestionTarget(s));
			dismiss(s);
		}, 'Could not move the line');
	}

	function acceptAll() {
		const todo = [...changes];
		void run(
			async () => {
				for (const group of groupByTarget(todo)) {
					await move(group.map(lineRef), suggestionTarget(group[0]));
					for (const s of group) dismiss(s);
				}
			},
			'Could not move every line',
			`Moved ${count(todo.length)}`
		);
	}

	async function ask() {
		asking = true;
		try {
			const { job_id } = await suggestCastSpeakers(bookId, character.id, picked.map(lineRef));
			following?.cancel();
			following = waitForJob(job_id);
			const job = await following.done;
			if (job.status !== 'completed') {
				toasts.error(job.error ?? 'The model could not work it out');
				return;
			}
			const got = suggestionsOf(job);
			suggestions = { ...suggestions, ...Object.fromEntries(got.map((s) => [lineKey(s), s])) };
			const n = got.filter((s) => changesSpeaker(s, character.id)).length;
			toasts.show(
				n > 0 ? `${count(n)} look like someone else` : 'The model agrees with every line'
			);
		} catch (e) {
			toasts.error('Could not ask the model', e);
		} finally {
			asking = false;
		}
	}

	function toggle(l: LineRef) {
		const k = lineKey(l);
		selected = selected.includes(k) ? selected.filter((x) => x !== k) : [...selected, k];
	}

	function step(delta: number) {
		if (lines.length === 0) return;
		const at = lines.findIndex((l) => lineKey(l) === focusKey);
		focusKey = lineKey(lines[Math.min(Math.max(at + delta, 0), lines.length - 1)]);
		document.querySelector(`[data-line="${focusKey}"]`)?.scrollIntoView({ block: 'nearest' });
	}

	function onKey(e: KeyboardEvent) {
		if (busy || isTyping(e)) return;
		const s = focused ? suggestions[lineKey(focused)] : undefined;
		if (e.key === 'ArrowDown' || e.key === 'j') step(1);
		else if (e.key === 'ArrowUp' || e.key === 'k') step(-1);
		else if (e.key === ' ' && focused) toggle(focused);
		else if (e.key === 'Enter' && s && changesSpeaker(s, character.id)) accept(s);
		else return;
		e.preventDefault();
	}
</script>

<svelte:window onkeydown={onKey} />

<section class="reading">
	<header class="bar">
		<button type="button" class="btn btn-quiet btn-sm" onclick={onBack}>
			<ArrowLeft size={16} /> All characters
		</button>
		<h2>{character.name}</h2>
		<span class="muted">{count(lines.length)}</span>
		<span class="spacer"></span>
		<button
			type="button"
			class="btn btn-primary btn-sm"
			disabled={busy || asking || askCount === 0 || askCount > MOST_ASKED}
			title={askCount > MOST_ASKED
				? `Select at most ${MOST_ASKED} lines to ask about`
				: 'The model reads each line in its scene and says who it thinks speaks it'}
			onclick={ask}
		>
			<Brain size={16} />
			{asking
				? 'Working it out…'
				: picked.length > 0
					? `Ask the model about ${picked.length}`
					: 'Ask the model who says these'}
		</button>
	</header>

	<div class="window">
		<CastBookWindow {bookId} {characters} focus={focused ? lineRef(focused) : null} {version} />
	</div>

	{#if changes.length > 0}
		<div class="banner">
			<Brain size={18} />
			<span>
				The model thinks {count(changes.length)}
				{changes.length === 1 ? 'is' : 'are'} someone else.
			</span>
			<span class="spacer"></span>
			<button type="button" class="btn btn-quiet btn-sm" onclick={() => (suggestions = {})}>
				Dismiss
			</button>
			<button type="button" class="btn btn-primary btn-sm" disabled={busy} onclick={acceptAll}>
				Accept all
			</button>
		</div>
	{/if}

	{#if picked.length > 0}
		<CastMoveBar
			count={picked.length}
			speakers={others}
			{busy}
			onMove={moveSelected}
			onClear={() => (selected = [])}
		/>
	{/if}

	{#if !loaded}
		<p class="muted">Loading…</p>
	{:else if lines.length === 0}
		<p class="muted">{character.name} has no lines left.</p>
	{:else}
		<ol class="list">
			{#each lines as l (lineKey(l))}
				<CastLineRow
					line={l}
					{character}
					{speakers}
					{byId}
					suggestion={suggestions[lineKey(l)]}
					focused={lineKey(l) === focusKey}
					selected={selected.includes(lineKey(l))}
					{busy}
					onFocus={() => (focusKey = lineKey(l))}
					onToggle={() => toggle(l)}
					onReassign={(to) => reassign(l, to)}
					onAccept={accept}
					onDismiss={dismiss}
				/>
			{/each}
		</ol>
		<p class="keys muted">
			Keys: <kbd>↑</kbd> <kbd>↓</kbd> move, <kbd>Space</kbd> select, <kbd>↵</kbd> accept the suggestion
		</p>
	{/if}
</section>

<style>
	.reading {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.bar,
	.banner {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	h2 {
		font-size: var(--fs-lg);
		overflow-wrap: anywhere;
	}
	.spacer {
		flex: 1;
	}
	.window {
		position: sticky;
		top: var(--topbar-h);
		z-index: 2;
		background: var(--bg);
		padding-bottom: 4px;
	}
	.banner {
		padding: 10px 14px;
		border: 1px solid var(--action);
		border-radius: var(--r2);
		font-size: var(--fs-sm);
	}
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.keys {
		font-size: var(--fs-xs);
	}
	kbd {
		font-family: ui-monospace, monospace;
		font-size: var(--fs-xs);
		border: 1px solid var(--line);
		border-radius: 4px;
		padding: 0 4px;
	}
	@media (hover: none) {
		.keys {
			display: none;
		}
	}
	@media (max-width: 640px) {
		.window {
			position: static;
		}
	}
</style>
