<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { profilePage } from '#lib/profile/pages.js';
	import { link } from '#lib/shell/link.js';
	import ConfigField from './ConfigField.svelte';
	import { findSettings } from './find.js';
	import { catalogInUse } from './inUse.js';
	import { topicHref } from './places.js';

	let { query }: { query: string } = $props();

	const found = $derived(findSettings(catalogInUse(), query));
	const href = (group: string, section: string) =>
		group === 'profile' ? link(profilePage(section)) : topicHref(group, section);
</script>

<div class="results" aria-live="polite">
	{#each found as g (g.group.id)}
		<section>
			<h2>{g.group.label}</h2>
			{#each g.sections as s (s.section.id)}
				<div class="card">
					<a class="topic" href={href(g.group.id, s.section.id)}>
						<span class="text">
							<span class="title">{s.section.title}</span>
							{#if !s.fields.length}<span class="help">{s.section.help}</span>{/if}
						</span>
						<ChevronRight size={18} />
					</a>
					{#each s.fields as f (f.key)}<ConfigField field={f} />{/each}
				</div>
			{/each}
		</section>
	{:else}
		<p class="none">Nothing matches "{query.trim()}". Try fewer or different words.</p>
	{/each}
</div>

<style>
	.results {
		display: flex;
		flex-direction: column;
		gap: 24px;
		max-width: 860px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	h2 {
		font-size: var(--fs-md);
		color: var(--text-md);
	}
	.card {
		padding: 4px clamp(16px, 2vw, 24px);
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.topic {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 48px;
		color: var(--text-lo);
	}
	.topic:hover .title {
		color: var(--action);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		padding: 8px 0;
	}
	.title {
		font-weight: 650;
		color: var(--text-hi);
	}
	.help {
		font-size: var(--fs-sm);
	}
	.none {
		color: var(--text-lo);
		padding: 12px 0;
	}
</style>
