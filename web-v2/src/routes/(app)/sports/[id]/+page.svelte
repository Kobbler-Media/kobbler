<script lang="ts">
	import { SPORT } from '#lib/sports/kind.js';
	import ShowPage from '#lib/tv/ShowPage.svelte';

	let { data } = $props();
</script>

<ShowPage {data} kind={SPORT} />
