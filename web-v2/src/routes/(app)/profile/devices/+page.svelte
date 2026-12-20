<script lang="ts">
	import LinkApp from '#lib/manage/LinkApp.svelte';
	import Sessions from '#lib/manage/Sessions.svelte';
	import ProfilePage from '#lib/profile/ProfilePage.svelte';

	let { data } = $props();
</script>

<ProfilePage id="signedin">
	<div class="pad"><LinkApp /></div>
	<Sessions initial={data.sessions} />
</ProfilePage>

<style>
	.pad {
		padding: 12px 0 20px;
		margin-bottom: 8px;
		border-bottom: 1px solid var(--line-soft);
	}
</style>
