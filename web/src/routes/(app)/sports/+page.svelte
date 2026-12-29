<script lang="ts">
	import AddLeagueDialog from '#lib/sports/AddLeagueDialog.svelte';
	import { SPORT } from '#lib/sports/kind.js';
	import { leagues } from '#lib/sports/leagues.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import ShowsPage from '#lib/tv/ShowsPage.svelte';

	let { data } = $props();
</script>

<ShowsPage
	{data}
	kind={SPORT}
	section={leagues}
	rails="sports"
	empty="No leagues yet. {auth.canManage
		? 'Add a league and its seasons and events load in.'
		: 'An admin can add leagues to follow.'}"
>
	{#snippet add(close)}<AddLeagueDialog onClose={close} />{/snippet}
</ShowsPage>
