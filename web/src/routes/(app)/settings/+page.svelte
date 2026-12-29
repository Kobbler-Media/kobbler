<script lang="ts">
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { serverConfig } from '#lib/settings/config.svelte.js';
	import { groupsInUse } from '#lib/settings/inUse.js';
	import { GROUP_STATE } from '#lib/settings/peeks.js';
	import { groupHref } from '#lib/settings/places.js';
	import { link } from '#lib/shell/link.js';

	const groups = $derived(groupsInUse());
	const states = $derived(groups.map((g) => GROUP_STATE[g.id]?.(serverConfig.value)));
</script>

<svelte:head><title>Settings · kobbler</title></svelte:head>

<header class="page-head">
	<div>
		<h1>Settings</h1>
		<p class="muted">
			For the whole server. Your own are on <a href={link('/profile')}>your profile</a>.
		</p>
	</div>
</header>

<ul>
	{#each groups as g, i (g.id)}
		<li>
			<a href={groupHref(g.id)}>
				<span class="text">
					<span class="label">{g.label}</span>
					<span class="help">{g.help}</span>
				</span>
				<span class="state">{#await states[i] then s}{s}{:catch}{/await}</span>
				<ChevronRight size={18} />
			</a>
		</li>
	{/each}
</ul>

<style>
	.page-head {
		margin-bottom: 12px;
	}
	.page-head a {
		color: var(--action);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		max-width: 1080px;
	}
	li + li {
		border-top: 1px solid var(--line-soft);
	}
	li a {
		display: flex;
		align-items: center;
		gap: 16px;
		min-height: 64px;
		padding: 10px 12px;
		margin: 0 -12px;
		border-radius: var(--r2);
		color: var(--text-lo);
	}
	li a:hover {
		background: var(--elev1);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.label {
		font-weight: 650;
		color: var(--text-hi);
	}
	.help,
	.state {
		font-size: var(--fs-sm);
	}
	.state {
		color: var(--text-md);
		text-align: right;
	}
	@media (max-width: 699px) {
		li a {
			min-height: 52px;
			gap: 10px;
		}
		.help {
			display: none;
		}
		.page-head .muted {
			font-size: var(--fs-sm);
		}
	}
</style>
