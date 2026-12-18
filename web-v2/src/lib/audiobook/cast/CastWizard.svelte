<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import { getBookCast, startBookCast } from '#lib/api/cast.js';
	import type { BookCast, JobEvent } from '#lib/api/types.js';
	import { off, offReconnect, onDebounced, onReconnect } from '#lib/state/events.svelte.js';
	import { toasts } from '@koblibs/ui';
	import { analysisOptions, type StartOptions } from './castMenu.js';
	import {
		castSteps,
		isAnalysing,
		isCastJob,
		isWorking,
		pickView,
		type View
	} from './castSteps.js';
	import CastAnalysisStep from './CastAnalysisStep.svelte';
	import CastIntro from './CastIntro.svelte';
	import CastMenu from './CastMenu.svelte';
	import CastPageView from './CastPageView.svelte';
	import CastRenderPanel from './CastRenderPanel.svelte';
	import CastRoster from './CastRoster.svelte';
	import CastStepper from './CastStepper.svelte';
	import CastTriage from './CastTriage.svelte';
	import CastVoicesStep from './CastVoicesStep.svelte';

	let { bookId, initial }: { bookId: string; initial: BookCast | null } = $props();

	// The chapter pass reports no job progress, so while work runs the page also
	// re-reads the cast on a timer, as web v1 did, to move the chapter count.
	const POLL_MS = 10_000;

	let fetched = $state<BookCast | null | undefined>();
	let starting = $state(false);
	let chosen = $state<View | null>(null);

	const cast = $derived(fetched === undefined ? initial : fetched);
	const analysing = $derived(cast !== null && isAnalysing(cast));
	const rendering = $derived(cast?.state === 'rendering');
	const working = $derived(cast !== null && isWorking(cast));
	const steps = $derived(cast ? castSteps(cast) : []);
	const view = $derived(pickView(steps, chosen));
	const options = $derived(cast ? analysisOptions({ analysing, rendering }) : []);
	const extras = $derived<{ id: View; title: string }[]>(
		analysing
			? []
			: [
					{ id: 'characters', title: 'All characters' },
					{ id: 'lines', title: 'Read by chapter' }
				]
	);

	async function load() {
		try {
			fetched = await getBookCast(bookId);
		} catch (e) {
			toasts.error('Could not load the cast', e);
		}
	}

	const reload = () => void load();
	const onJob = (e: JobEvent) => {
		if (isCastJob(e, bookId)) reload();
	};
	let jobHandler: ReturnType<typeof onDebounced> | undefined;

	onMount(() => {
		jobHandler = onDebounced('job', onJob, 500, 3000);
		onReconnect(reload);
	});
	onDestroy(() => {
		if (jobHandler) off('job', jobHandler);
		offReconnect(reload);
	});

	$effect(() => {
		if (!working) return;
		const timer = setInterval(reload, POLL_MS);
		return () => clearInterval(timer);
	});

	async function start(options: StartOptions) {
		starting = true;
		try {
			await startBookCast(bookId, options);
			toasts.show('Cast analysis started');
			chosen = null;
			await load();
		} finally {
			starting = false;
		}
	}

	async function startHere(options: StartOptions = {}) {
		try {
			await start(options);
		} catch (e) {
			toasts.error('Could not start the analysis', e);
		}
	}

	const go = (v: View) => (chosen = v);
</script>

<header class="top">
	<h1>Full-cast audiobook</h1>
	<span class="spacer"></span>
	{#if options.length}<CastMenu {options} busy={starting} onStart={start} />{/if}
</header>

{#if !cast}
	<CastIntro {starting} onStart={() => startHere()} />
{:else}
	<CastStepper {steps} {extras} active={view} onSelect={go} />

	{#if cast.state === 'failed' && cast.error}
		<p class="failed" role="alert"><CircleAlert size={18} /> {cast.error}</p>
	{/if}

	{#if view === 'analyse'}
		<CastAnalysisStep
			{cast}
			{analysing}
			{starting}
			onResume={() => startHere()}
			onDone={() => go('speakers')}
		/>
	{:else if view === 'speakers'}
		<CastTriage {bookId} {cast} onChanged={reload} onDone={() => go('voices')} />
	{:else if view === 'voices'}
		<CastVoicesStep {bookId} {cast} onChanged={reload} onDone={() => go('render')} />
	{:else if view === 'render'}
		<CastRenderPanel {bookId} {cast} onChanged={reload} onReview={() => go('voices')} />
	{:else if view === 'characters'}
		<CastRoster {bookId} {cast} onChanged={reload} />
	{:else}
		<CastPageView {bookId} {cast} onChanged={reload} />
	{/if}
{/if}

<style>
	.top {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	h1 {
		font-size: var(--fs-2xl);
	}
	.spacer {
		flex: 1;
	}
	.failed {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 14px;
		border-radius: var(--r2);
		border: 1px solid var(--err);
		color: var(--err);
		font-size: var(--fs-sm);
	}
</style>
