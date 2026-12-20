<script lang="ts">
	import { TV } from '#lib/tv/kind.js';
	import ShowPage from '#lib/tv/ShowPage.svelte';

	let { data } = $props();
</script>

<ShowPage {data} kind={TV} />
