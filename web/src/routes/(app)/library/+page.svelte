<script lang="ts">
	import NavList from '#lib/library/NavList.svelte';
	import { librarySections } from '#lib/library/sections.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { status } from '#lib/state/status.svelte.js';
</script>

<svelte:head><title>Library · kobbler</title></svelte:head>

<div class="page">
	<header class="page-head"><h1>Library</h1></header>
	<div class="list">
		<NavList rows={librarySections(status.stats, auth.menu, auth.menuOrdered)} />
	</div>
</div>

<style>
	.list {
		max-width: 720px;
	}
</style>
