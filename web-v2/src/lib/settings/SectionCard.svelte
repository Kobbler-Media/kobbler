<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { link } from '#lib/shell/link.js';
	import Fields from './Fields.svelte';
	import { commonFields, type SectionDef } from './fields.js';
	import { PEEKS } from './peeks.js';
	import { topicHref } from './places.js';
	import { ELSEWHERE, hasOwnPage } from './topics.js';

	/** A section on its group's page: its state, its few common settings, and the way to the rest. */
	let { group, section }: { group: string; section: SectionDef } = $props();

	const SHOWN = 6;
	const common = $derived(commonFields(section));
	const peek = $derived(PEEKS[section.id]?.());
	const away = $derived(ELSEWHERE[section.id as keyof typeof ELSEWHERE]);
	const href = $derived(away ? link(away) : topicHref(group, section.id));
	const complete = $derived(
		common.length === (section.fields ?? []).length && common.length > 0 && !hasOwnPage(section.id)
	);
</script>

{#snippet heading(sub: string, described = true)}
	<span class="text">
		<span class="title">{section.title}</span>
		<span class={['help', { extra: described && common.length > 0 }]}>{sub}</span>
	</span>
{/snippet}

<section class="card">
	{#if complete}
		<h2 class="head">{@render heading(section.help)}</h2>
	{:else}
		<h2>
			<a class="head" {href}>
				{#await peek}
					{@render heading(' ')}
				{:then p}
					{@render heading(p?.text ?? section.help, !p)}
				{:catch}
					{@render heading(section.help)}
				{/await}
				<span class="all">
					{#if common.length}All settings{/if}
					<ChevronRight size={18} />
				</span>
			</a>
		</h2>
	{/if}
	{#await peek then p}
		{#if p?.links?.length}
			<ul>
				{#each p.links.slice(0, SHOWN) as l (l.href)}
					<li>
						<a class="item" href={l.href}>
							<span>{l.label}</span><span class="help">{l.detail}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	{:catch}{/await}
	<Fields id={section.id} compact />
</section>

<style>
	.card {
		break-inside: avoid;
		margin-bottom: 12px;
		padding: 4px clamp(16px, 1.4vw, 20px);
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	h2 {
		font: inherit;
		letter-spacing: normal;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 8px 0;
		color: inherit;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.title {
		font-weight: 650;
		color: var(--text-hi);
	}
	.help {
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 400;
		white-space: pre-wrap;
	}
	@media (max-width: 699px) {
		.head:has(.extra) {
			min-height: 48px;
		}
		.extra {
			display: none;
		}
	}
	.all {
		flex: none;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--text-lo);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	a.head:hover .title,
	a.head:hover .all {
		color: var(--action);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0 0 6px;
	}
	.item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: var(--hit);
		border-top: 1px solid var(--line-soft);
		color: var(--text-md);
	}
	.item:hover {
		color: var(--text-hi);
	}
	.item span:first-child {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.item .help {
		flex: none;
		max-width: 60%;
	}
</style>
