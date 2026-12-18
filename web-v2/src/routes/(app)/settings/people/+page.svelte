<script lang="ts">
	import GroupPage from '#lib/settings/GroupPage.svelte';
	import SessionsSection from '#lib/settings/people/SessionsSection.svelte';
	import TokensSection from '#lib/settings/people/TokensSection.svelte';
	import UsersSection from '#lib/settings/people/UsersSection.svelte';

	let { data } = $props();
</script>

<GroupPage id="people">
	<UsersSection users={data.users} />
	<SessionsSection sessions={data.sessions} />
	<TokensSection tokens={data.tokens} />
</GroupPage>
