<script lang="ts">
	import type { Snippet } from 'svelte';
	import { tick } from 'svelte';
	import { page } from '$app/state';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { link } from '#lib/shell/link.js';
	import { advanced, flash, Switch } from '@koblibs/ui';
	import { findTarget, groupById } from './groups.js';

	let { id, children }: { id: string; children: Snippet } = $props();
	const group = $derived(groupById(id));

	$effect(() => {
		const q = page.url.searchParams.get('find');
		const t = q ? findTarget(q) : undefined;
		if (!t || t.group.id !== id || !t.anchor) return;
		if (t.advanced && !advanced.on) advanced.set(true);
		let stop: (() => void) | undefined;
		void tick().then(() => {
			const el =
				document.querySelector<HTMLElement>(`[data-field="${CSS.escape(t.anchor)}"]`) ??
				document.getElementById(t.anchor);
			if (el) stop = flash(el);
		});
		return () => stop?.();
	});
</script>

<svelte:head><title>{group.label} · Settings · kobbler</title></svelte:head>

<div class="group">
	<a class="back" href={link('/settings')}><ChevronLeft size={18} /> Settings</a>
	<header>
		<div>
			<h1>{group.label}</h1>
			<p class="muted">{group.help}</p>
		</div>
		<label class="adv">
			<span>Advanced</span>
			<Switch
				checked={advanced.on}
				label="Show advanced settings"
				onchange={(v) => advanced.set(v)}
			/>
		</label>
	</header>
	<div class="sections">
		{@render children()}
	</div>
</div>

<style>
	.group {
		min-width: 0;
	}
	.back {
		display: none;
		align-items: center;
		gap: 4px;
		min-height: var(--hit);
		color: var(--text-lo);
		font-weight: 600;
	}
	/* The Advanced switch stays beside the title, however long the help line, so it sits in one place on every group. */
	header {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 16px;
		margin-bottom: 20px;
	}
	header > div {
		flex: 1 1 auto;
		min-width: 0;
	}
	h1 {
		font-size: var(--fs-2xl);
	}
	.adv {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
		color: var(--text-md);
		flex: none;
	}
	.sections {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	@media (max-width: 899px) {
		.back {
			display: inline-flex;
		}
	}
	@media (max-width: 599px) {
		header {
			flex-wrap: wrap;
		}
	}
</style>
