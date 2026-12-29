<script lang="ts">
	import ProfilePage from '#lib/profile/ProfilePage.svelte';
	import YourDevices from '#lib/profile/YourDevices.svelte';

	let { data } = $props();
</script>

<ProfilePage id="readers">
	<div class="pad"><YourDevices devices={data.devices} /></div>
</ProfilePage>

<style>
	.pad {
		padding: 12px 0;
	}
</style>
