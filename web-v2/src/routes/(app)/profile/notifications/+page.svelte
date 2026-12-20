<script lang="ts">
	import ProfileNotifications from '#lib/manage/ProfileNotifications.svelte';
	import ProfilePage from '#lib/profile/ProfilePage.svelte';
	import PushToggle from '#lib/profile/PushToggle.svelte';

	let { data } = $props();
</script>

<ProfilePage id="alerts">
	<PushToggle />
	<ProfileNotifications initial={data.prefs} />
</ProfilePage>
