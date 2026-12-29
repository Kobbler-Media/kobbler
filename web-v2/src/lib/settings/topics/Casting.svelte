<script lang="ts">
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import CopyField from '../devices/CopyField.svelte';
	import Fields from '../Fields.svelte';
	import TopicPage from '../TopicPage.svelte';

	const receiverUrl = `${location.origin}/cast-receiver/receiver.html`;
</script>

<TopicPage id="cast">
	<ol>
		<li>
			<p>
				Sign in to the
				<a href="https://cast.google.com/publish/" target="_blank" rel="noopener noreferrer">
					Google Cast console<ExternalLink size={14} aria-hidden="true" />
				</a>
				and add a Custom Receiver. Google charges a one-time $5 fee.
			</p>
		</li>
		<li>
			<p>Give it this address, and turn on both video and audio devices.</p>
			<CopyField label="Receiver URL" value={receiverUrl} id="cast-receiver-url" />
		</li>
		<li><p>Enter the app ID the console gives you.</p></li>
	</ol>
	<Fields id="cast" />
</TopicPage>

<style>
	ol {
		display: flex;
		flex-direction: column;
		gap: 16px;
		margin: 16px 0;
		padding-left: 24px;
	}
	li::marker {
		color: var(--text-lo);
		font-weight: 600;
	}
	li p {
		margin-bottom: 8px;
	}
	a {
		color: var(--action);
		font-weight: 600;
	}
	a :global(svg) {
		display: inline;
		margin-left: 4px;
		vertical-align: -2px;
	}
</style>
