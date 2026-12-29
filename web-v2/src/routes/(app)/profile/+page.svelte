<script lang="ts">
	import ProfileAccount from '#lib/manage/ProfileAccount.svelte';
	import LookSwitch from '#lib/profile/LookSwitch.svelte';
	import ThemeSwitch from '#lib/profile/ThemeSwitch.svelte';
	import RowLink from '#lib/profile/RowLink.svelte';
	import { profileInUse } from '#lib/settings/inUse.js';
	import { ENTRIES } from '#lib/shell/nav.js';
	import { auth } from '#lib/state/auth.svelte.js';

	let { data } = $props();
	const hidden = $derived(auth.menu.filter((e) => e.hidden && e.id in ENTRIES).length);
</script>

<svelte:head><title>Your profile · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head"><h1>Your profile</h1></header>
	<div class="cols">
		<section class="card" aria-label="You">
			<ProfileAccount />
			<ThemeSwitch />
			<LookSwitch />
		</section>
		<section class="card rows" aria-label="More about you">
			<RowLink id="menu" state={hidden ? `${hidden} hidden` : ''} />
			<RowLink id="security" state={auth.me?.has_pin ? 'PIN set' : 'No PIN'} />
			<RowLink id="signedin" state={data.lines.signedin} />
			<RowLink id="alerts" state={data.lines.alerts} />
			{#if profileInUse('history')}<RowLink id="history" state="" />{/if}
			<RowLink id="memory" state={data.lines.memory} />
			{#each ['readers', 'trackers', 'voices'] as const as id (id)}
				{#if profileInUse(id)}<RowLink {id} state={data.lines[id]} />{/if}
			{/each}
		</section>
	</div>
</div>

<style>
	.page {
		max-width: 1200px;
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
		gap: 16px;
		align-items: start;
	}
	.card {
		padding: 20px clamp(16px, 2vw, 24px);
		border-radius: var(--r3);
		background: var(--elev1);
		border: 1px solid var(--line-soft);
	}
	.rows {
		padding-block: 4px;
	}
	@media (max-width: 899px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
			gap: 12px;
		}
		.card:not(.rows) {
			padding-block: 16px;
		}
	}
</style>
