<script lang="ts">
	import ProfilePage from '#lib/profile/ProfilePage.svelte';
	import ReadingTrackers from '#lib/profile/ReadingTrackers.svelte';

	let { data } = $props();
</script>

<ProfilePage id="trackers"><ReadingTrackers initial={data.trackers} /></ProfilePage>
