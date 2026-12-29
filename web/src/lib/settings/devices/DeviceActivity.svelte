<script lang="ts">
	import type { DeviceActivity, DeviceType } from '#lib/api/types.js';
	import Art from '#lib/ui/Art.svelte';
	import { SectionCard } from '@koblibs/ui';
	import { bookCoverUrl } from '#lib/api/settings.js';
	import { activityGroups } from './devices.js';

	let { type, activity }: { type: DeviceType; activity: DeviceActivity } = $props();
	const groups = $derived(activityGroups(type, activity));
</script>

<SectionCard id="activity" title="Activity" help="The latest few books in each list.">
	{#if groups.length === 0}
		<p class="empty-row">Nothing yet.</p>
	{/if}
	{#each groups as g (g.title)}
		<div class="group">
			<h3>{g.title}</h3>
			<ul>
				{#each g.books as b (b.id)}
					<li>
						<span class="cover">
							<Art src={b.cover_url ?? bookCoverUrl(b.id)} alt="" ratio="2 / 3" seed={b.title} />
						</span>
						<span class="title">{b.title}</span>
						{#if b.progress !== undefined}
							<span
								class="bar"
								role="progressbar"
								aria-label="Read"
								aria-valuenow={Math.round(b.progress)}
								aria-valuemin={0}
								aria-valuemax={100}
							>
								<span style:width="{Math.min(100, Math.max(0, b.progress))}%"></span>
							</span>
						{/if}
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</SectionCard>

<style>
	.group {
		padding: 12px 0;
		border-top: 1px solid var(--line-soft);
	}
	.group:first-child {
		border-top: 0;
	}
	h3 {
		font-size: var(--fs-sm);
		font-weight: 600;
		color: var(--text-md);
		margin-bottom: 10px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, 96px);
		gap: 12px;
	}
	li {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.cover {
		border-radius: var(--r2);
		overflow: hidden;
	}
	.title {
		font-size: var(--fs-sm);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.bar {
		height: 4px;
		border-radius: var(--pill);
		background: var(--elev3);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--action);
	}
	.empty-row {
		color: var(--text-lo);
		padding: 12px 0;
	}
</style>
