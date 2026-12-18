<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import {
		assignCastLines,
		attachCastSpeaker,
		getCastLineSuggestions,
		getUnattributedCastLines,
		type CastAssign
	} from '#lib/api/cast.js';
	import type {
		BookCast,
		BookCastLineSuggestions,
		BookCastUnattributedLine
	} from '#lib/api/types.js';
	import { toasts } from '@koblibs/ui';
	import { speakerHue } from './castCharacter.js';
	import CastExchangeCard from './CastExchangeCard.svelte';
	import { lineKey } from './castSuggest.js';
	import CastTriageAnswer from './CastTriageAnswer.svelte';
	import CastTriageList from './CastTriageList.svelte';
	import CastTriagePage from './CastTriagePage.svelte';
	import {
		answerOptions,
		chapterName,
		exchangeAnswers,
		nextOpen,
		progress,
		reopenOf,
		sharedName,
		swapExchange
	} from './castTriage.js';
	import { isTyping } from './keys.js';

	interface Props {
		bookId: string;
		cast: BookCast;
		onChanged: () => void;
		onDone: () => void;
	}

	let { bookId, cast, onChanged, onDone }: Props = $props();

	type Who = { name: string; hue: number | null };
	type Step = { keys: string[]; undo: CastAssign[] };

	let lines = $state<BookCastUnattributedLine[]>([]);
	let loaded = $state(false);
	let answers = $state(new Map<string, Who>());
	let cur = $state<string | null>(null);
	let mode = $state<'one' | 'list'>('one');
	let history = $state<Step[]>([]);
	let busy = $state(false);
	let applyAll = $state(true);
	let adding = $state<'new' | 'anyone' | null>(null);
	let guesses = $state<{ key: string; got: BookCastLineSuggestions } | null>(null);
	let swapped = $state(false);
	let version = $state(0);

	const byId = $derived(new Map(cast.characters.map((c) => [c.id, c])));
	const done = $derived(new Set(answers.keys()));
	const open = $derived(lines.filter((l) => !done.has(lineKey(l))));
	const line = $derived(open.find((l) => lineKey(l) === cur));
	const here = $derived(guesses?.key === cur ? guesses.got : null);
	const options = $derived(answerOptions(here?.suggestions ?? [], cast.characters));
	const shared = $derived(line ? sharedName(line, cast.unattached) : null);
	const exchange = $derived.by(() => {
		const ex = here?.exchange;
		if (!ex || !ex.lines.every((l) => open.some((o) => lineKey(o) === lineKey(l)))) return null;
		return swapped ? swapExchange(ex) : ex;
	});
	const words = $derived(
		new Map(lines.map((l) => [lineKey(l), (l.text ?? '').split(/\s+/).slice(0, 7).join(' ') + '…']))
	);
	const tally = $derived(progress(cast.answered, cast.unresolved));

	async function load() {
		try {
			lines = (await getUnattributedCastLines(bookId)).lines;
			cur = nextOpen(lines, null, done);
		} catch (e) {
			toasts.error('Could not load the open lines', e);
		} finally {
			loaded = true;
		}
	}

	$effect(() => {
		void load();
	});

	$effect(() => {
		const key = cur;
		void version;
		const l = lines.find((x) => lineKey(x) === key);
		if (!key || !l) return;
		let live = true;
		getCastLineSuggestions(bookId, l.segment_index, l.span_start)
			.then((got) => {
				if (live) guesses = { key, got };
			})
			.catch((e) => toasts.error('Could not rank who might say it', e));
		return () => {
			live = false;
		};
	});

	$effect(() => {
		void cur;
		adding = null;
		swapped = false;
		applyAll = true;
	});

	/** The line, or every open line the first read gave the same unknown name, when asked to. */
	function targets(l: BookCastUnattributedLine): BookCastUnattributedLine[] {
		if (!shared || !applyAll) return [l];
		const s = shared.speaker.toLowerCase();
		return open.filter((x) => x.speaker?.toLowerCase() === s);
	}

	async function commit(
		those: BookCastUnattributedLine[],
		work: () => Promise<Who | void>,
		who: Who,
		failed: string
	) {
		busy = true;
		try {
			const named = (await work()) ?? who;
			const next = new Map(answers);
			for (const t of those) next.set(lineKey(t), named);
			answers = next;
			history = [...history, { keys: those.map(lineKey), undo: those.map(reopenOf) }];
			cur = nextOpen(lines, cur, new Set(next.keys()));
			version++;
			onChanged();
		} catch (e) {
			toasts.error(failed, e);
		} finally {
			busy = false;
		}
	}

	const ref = (t: BookCastUnattributedLine) => ({
		segment_index: t.segment_index,
		span_start: t.span_start
	});

	function pick(characterId: string | null) {
		if (!line) return;
		const those = targets(line);
		const who: Who = characterId
			? { name: byId.get(characterId)?.name ?? 'Someone', hue: speakerHue(characterId) }
			: { name: 'Narrator', hue: null };
		const all = shared && applyAll && those.length > 1;
		void commit(
			those,
			async () => {
				if (all) await attachCastSpeaker(bookId, shared.speaker, characterId);
				else
					await assignCastLines(
						bookId,
						those.map((t) => ({ ...ref(t), character_id: characterId }))
					);
			},
			who,
			'Could not set who says it'
		);
	}

	function pickFor(l: BookCastUnattributedLine, characterId: string) {
		void commit(
			[l],
			async () => {
				await assignCastLines(bookId, [{ ...ref(l), character_id: characterId }]);
			},
			{ name: byId.get(characterId)?.name ?? 'Someone', hue: speakerHue(characterId) },
			'Could not set who says it'
		);
	}

	function someoneNew(name: string) {
		if (!line) return;
		const those = targets(line);
		const asMinor =
			shared && applyAll && those.length > 1 && name.toLowerCase() === shared.speaker.toLowerCase();
		void commit(
			those,
			async () => {
				if (asMinor) {
					await attachCastSpeaker(bookId, shared.speaker, 'minor');
					return { name, hue: null };
				}
				const res = await assignCastLines(
					bookId,
					those.map((t) => ({ ...ref(t), new_name: name }))
				);
				const made = res.created[0];
				return { name, hue: made ? speakerHue(made.id) : null };
			},
			{ name, hue: null },
			`Could not add ${name}`
		);
	}

	function notSpoken() {
		if (!line) return;
		const those = targets(line);
		void commit(
			those,
			async () => {
				await assignCastLines(
					bookId,
					those.map((t) => ({ ...ref(t), not_speech: true as const }))
				);
			},
			{ name: 'Not said aloud', hue: null },
			'Could not mark it'
		);
	}

	function answerExchange() {
		const ex = exchange;
		if (!ex) return;
		const keys = new Set(ex.lines.map(lineKey));
		const those = open.filter((l) => keys.has(lineKey(l)));
		busy = true;
		assignCastLines(bookId, exchangeAnswers(ex))
			.then(() => {
				const next = new Map(answers);
				for (const l of ex.lines)
					next.set(lineKey(l), {
						name: byId.get(l.character_id)?.name ?? 'Someone',
						hue: speakerHue(l.character_id)
					});
				answers = next;
				history = [...history, { keys: [...keys], undo: those.map(reopenOf) }];
				cur = nextOpen(lines, cur, new Set(next.keys()));
				version++;
				onChanged();
			})
			.catch((e) => toasts.error('Could not answer the exchange', e))
			.finally(() => (busy = false));
	}

	async function reopen(step: Step, failed: string) {
		busy = true;
		try {
			await assignCastLines(bookId, step.undo);
			const next = new Map(answers);
			for (const k of step.keys) next.delete(k);
			answers = next;
			cur = step.keys[0];
			version++;
			onChanged();
			return true;
		} catch (e) {
			toasts.error(failed, e);
			return false;
		} finally {
			busy = false;
		}
	}

	async function undo() {
		const last = history.at(-1);
		if (last && (await reopen(last, 'Could not undo that'))) history = history.slice(0, -1);
	}

	function change(key: string) {
		const l = lines.find((x) => lineKey(x) === key);
		if (l) void reopen({ keys: [key], undo: [reopenOf(l)] }, 'Could not open the line again');
	}

	function skip() {
		cur = nextOpen(lines, cur, done);
	}

	function onKey(e: KeyboardEvent) {
		if (mode !== 'one' || busy || !line || isTyping(e)) return;
		const n = Number(e.key);
		if (n >= 1 && n <= 9 && options[n - 1]) pick(options[n - 1].character_id);
		else if (e.key === 's' || e.key === 'ArrowRight') skip();
		else if (e.key === 'x') notSpoken();
		else if (e.key === 'n') adding = 'new';
		else if (e.key === 'a') adding = 'anyone';
		else if (e.key === 'u' && history.length) void undo();
		else if (e.key === 'e' && exchange) answerExchange();
		else return;
		e.preventDefault();
	}
</script>

<svelte:window onkeydown={onKey} />

<section class="triage">
	<header class="head">
		<div class="title">
			<h2>Who said this?</h2>
			<p class="muted">
				Lines the first read of the book could not place. Answer from the scene around each one.
			</p>
		</div>
		<span class="spacer"></span>
		<div class="modes" role="group" aria-label="View">
			<button type="button" aria-pressed={mode === 'one'} onclick={() => (mode = 'one')}>
				One at a time
			</button>
			<button type="button" aria-pressed={mode === 'list'} onclick={() => (mode = 'list')}>
				As a list
			</button>
		</div>
	</header>
	<div class="progress">
		<span class="bar" aria-hidden="true"><span style:width="{tally.pct}%"></span></span>
		<span class="count">
			<b>{cast.answered.toLocaleString()}</b> of {tally.total.toLocaleString()} answered · {cast.unresolved.toLocaleString()}
			to go
		</span>
	</div>

	{#if !loaded}
		<p class="muted">Loading…</p>
	{:else if open.length === 0}
		<div class="done">
			<span class="ok" aria-hidden="true"><CircleCheck size={40} /></span>
			<h3>Every line has a speaker</h3>
			<p class="muted">Nothing left to answer here.</p>
			<div class="row">
				{#if history.length}<button
						type="button"
						class="btn btn-ghost"
						disabled={busy}
						onclick={undo}
					>
						Undo the last answer
					</button>{/if}
				<button type="button" class="btn btn-primary" onclick={onDone}>Next: voices</button>
			</div>
		</div>
	{:else if mode === 'list'}
		<CastTriageList
			{bookId}
			{lines}
			{answers}
			{busy}
			onPick={pickFor}
			onRead={(k) => {
				cur = k;
				mode = 'one';
			}}
			onChange={change}
		/>
	{:else if line}
		<div class="one">
			<CastTriagePage
				{bookId}
				focus={ref(line)}
				chapter={chapterName(line.chapter_index, line.chapter_title)}
				{byId}
				{version}
				onPick={(k) => (cur = k)}
			/>
			<aside class="side">
				<CastTriageAnswer
					{line}
					{options}
					loading={!here}
					characters={cast.characters}
					{shared}
					bind:applyAll
					bind:adding
					{busy}
					canUndo={history.length > 0}
					onPick={pick}
					onNew={someoneNew}
					onNotSpoken={notSpoken}
					onSkip={skip}
					onUndo={undo}
				/>
				{#if exchange}
					<CastExchangeCard
						{exchange}
						{words}
						{byId}
						{swapped}
						disabled={busy}
						onAnswer={answerExchange}
						onSwap={() => (swapped = !swapped)}
					/>
				{/if}
				<p class="keys muted">
					Keys: <kbd>1</kbd> to <kbd>9</kbd> answer, <kbd>S</kbd> skip, <kbd>X</kbd> not said aloud,
					<kbd>N</kbd>
					someone new, <kbd>A</kbd> anyone, <kbd>E</kbd> the whole exchange, <kbd>U</kbd> undo
				</p>
			</aside>
		</div>
	{/if}
</section>

<style>
	.triage {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.head {
		display: flex;
		align-items: flex-end;
		gap: 16px 24px;
		flex-wrap: wrap;
	}
	.title {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	h2 {
		font-family: var(--font-display);
		font-size: var(--fs-2xl);
		line-height: 1.1;
	}
	.spacer {
		flex: 1;
	}
	.modes {
		display: flex;
		gap: 4px;
		padding: 4px;
		border-radius: var(--pill);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.modes button {
		min-height: 40px;
		padding: 0 16px;
		border-radius: var(--pill);
		font-weight: 600;
		color: var(--text-md);
	}
	.modes button[aria-pressed='true'] {
		background: var(--elev3);
		color: var(--text-hi);
	}
	.progress {
		display: flex;
		align-items: center;
		gap: 16px;
	}
	.bar {
		flex: 1;
		height: 6px;
		border-radius: 3px;
		background: var(--elev2);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
	}
	.count {
		font-size: var(--fs-sm);
		color: var(--text-md);
		white-space: nowrap;
	}
	.count b {
		color: var(--text-hi);
	}
	.one {
		display: flex;
		gap: 32px;
		align-items: flex-start;
		justify-content: center;
		padding-top: 8px;
	}
	.one > :global(.window) {
		flex: 1 1 0;
		min-width: 0;
		max-width: 820px;
	}
	.side {
		flex: 0 0 min(420px, 38%);
		min-width: 320px;
		position: sticky;
		top: calc(var(--topbar-h) + 16px);
		max-height: calc(100dvh - var(--topbar-h) - 32px);
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.done {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		padding: 40px 16px;
		text-align: center;
	}
	.done h3 {
		font-size: var(--fs-xl);
	}
	.ok {
		color: var(--ok);
	}
	.row {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		justify-content: center;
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
	@media (hover: none), (max-width: 700px) {
		.keys {
			display: none;
		}
	}
	@media (max-width: 700px) {
		h2 {
			font-size: var(--fs-xl);
		}
		.title .muted {
			display: none;
		}
		.modes {
			flex: 1 1 100%;
		}
		.modes button {
			flex: 1;
		}
		.count {
			font-size: var(--fs-xs);
		}
		.one {
			flex-direction: column;
			align-items: stretch;
			gap: 12px;
		}
		.one > :global(.window) {
			flex: none;
			max-width: none;
		}
		.side {
			flex: none;
			min-width: 0;
			max-height: 56dvh;
			overflow-y: auto;
			position: sticky;
			top: auto;
			bottom: calc(60px + env(safe-area-inset-bottom, 0px));
			z-index: var(--z-content);
			margin: 0 calc(-1 * clamp(16px, 3vw, 40px));
			gap: 0;
		}
		.side > :global(.card) {
			order: -1;
			border-radius: 0;
			border-width: 1px 0 0;
		}
	}
</style>
