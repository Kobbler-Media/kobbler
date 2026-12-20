<script lang="ts">
	import ProfileAccount from '#lib/manage/ProfileAccount.svelte';
	import LookSwitch from '#lib/profile/LookSwitch.svelte';
	import RowLink from '#lib/profile/RowLink.svelte';
	import { auth } from '#lib/state/auth.svelte.js';

	let { data } = $props();
</script>

<svelte:head><title>Your profile · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head"><h1>Your profile</h1></header>
	<div class="cols">
		<section class="card" aria-label="You">
			<ProfileAccount />
			<LookSwitch />
		</section>
		<section class="card rows" aria-label="More about you">
			<RowLink id="security" state={auth.me?.has_pin ? 'PIN set' : 'No PIN'} />
			<RowLink id="signedin" state={data.lines.signedin} />
			<RowLink id="alerts" state={data.lines.alerts} />
			<RowLink id="history" state="" />
			<RowLink id="memory" state={data.lines.memory} />
			<RowLink id="readers" state={data.lines.readers} />
			<RowLink id="trackers" state={data.lines.trackers} />
			<RowLink id="voices" state={data.lines.voices} />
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
