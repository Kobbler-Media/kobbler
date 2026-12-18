<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { advanced, SettingsSearch } from '@koblibs/ui';
	import { settingsSearch } from '#lib/settings/settingsSearch.js';
	import { GROUPS } from '#lib/settings/groups.js';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	const shown = (g: (typeof GROUPS)[number]) =>
		g.sections
			.filter((s) => advanced.on || !s.advanced)
			.map((s) => s.title)
			.join(', ');
</script>

<svelte:head><title>Settings · kobbler</title></svelte:head>

<div class="page-head">
	<div>
		<h1>Settings</h1>
		<p class="muted">
			Server-wide settings. Your own preferences are on <a href={link('/profile')}>your profile</a>.
		</p>
	</div>
</div>

<div class="find"><SettingsSearch {...settingsSearch} /></div>

{#if data.missed}
	<p class="missed" role="status">
		No setting matches "{data.missed}". Try the search above, or pick a group.
	</p>
{/if}

<ul class="groups">
	{#each GROUPS as g (g.id)}
		<li>
			<a href={link(g.href)}>
				<span class="text">
					<span class="label">{g.label}</span>
					<span class="help">{g.help}</span>
					<span class="sections">{shown(g)}</span>
				</span>
				<ChevronRight size={20} />
			</a>
		</li>
	{/each}
</ul>

<style>
	.page-head a {
		color: var(--action);
	}
	.find {
		margin-bottom: 24px;
	}
	.groups {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
		gap: 12px;
	}
	.groups a {
		display: flex;
		align-items: center;
		gap: 12px;
		height: 100%;
		min-height: 96px;
		padding: 16px 16px 16px 20px;
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
		color: var(--text-lo);
		transition: background 0.15s;
	}
	.groups a:hover {
		background: var(--elev2);
	}
	.text {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.label {
		font-family: var(--font-display);
		font-size: var(--fs-lg);
		font-weight: 650;
		color: var(--text-hi);
	}
	.help {
		color: var(--text-md);
		font-size: var(--fs-sm);
	}
	.sections {
		font-size: var(--fs-xs);
		color: var(--text-lo);
	}
	.missed {
		margin-bottom: 16px;
		color: var(--warn);
	}
</style>
