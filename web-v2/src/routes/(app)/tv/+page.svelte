<script lang="ts">
	import AddTitleDialog from '#lib/library/AddTitleDialog.svelte';
	import { auth } from '#lib/state/auth.svelte.js';
	import { TV } from '#lib/tv/kind.js';
	import { shows } from '#lib/tv/list.js';
	import ShowsPage from '#lib/tv/ShowsPage.svelte';

	let { data } = $props();
</script>

<ShowsPage
	{data}
	kind={TV}
	section={shows}
	rails="tv"
	empty="No TV shows yet.{auth.canManage
		? ' Add one, or point a media folder at your shows in Settings.'
		: ''}"
>
	{#snippet add(close)}<AddTitleDialog mode="tv" onClose={close} />{/snippet}
</ShowsPage>
