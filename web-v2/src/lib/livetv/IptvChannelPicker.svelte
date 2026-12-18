<script lang="ts">
	import * as api from '#lib/api/index.js';
	import type { IptvChannelInfo } from '#lib/api/iptv.js';
	import { toasts } from '@koblibs/ui';

	let {
		id = $bindable(''),
		name = $bindable(''),
		label = 'Channel',
		optional = false
	}: { id?: string; name?: string; label?: string; optional?: boolean } = $props();

	let search = $state('');
	let found = $state<IptvChannelInfo[]>([]);
	let timer: ReturnType<typeof setTimeout> | undefined;

	function find(q: string) {
		search = q;
		id = '';
		name = '';
		clearTimeout(timer);
		if (q.trim().length < 2) {
			found = [];
			return;
		}
		timer = setTimeout(async () => {
			try {
				found = (await api.getIptvChannels({ search: q.trim(), enabled: true, limit: 8 })).items;
			} catch (e) {
				toasts.error('Channel search failed', e);
			}
		}, 250);
	}
</script>

<label class="pick">
	<span>{label}{optional ? ' (optional)' : ''}</span>
	<input
		class="input"
		placeholder={optional ? 'Any channel' : 'Search channels'}
		value={name || search}
		oninput={(e) => find(e.currentTarget.value)}
	/>
</label>
{#if found.length && !id}
	<ul class="found">
		{#each found as c (c.id)}
			<li>
				<button
					type="button"
					onclick={() => {
						id = c.id;
						name = c.name;
						found = [];
					}}
				>
					{c.name}{c.category ? ` · ${c.category}` : ''}
				</button>
			</li>
		{/each}
	</ul>
{/if}

<style>
	.pick {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.pick > span {
		font-size: var(--fs-sm);
		color: var(--text-md);
	}
	.found {
		list-style: none;
		margin: -6px 0 0;
		padding: 4px;
		border: 1px solid var(--line);
		border-radius: var(--r2);
		background: var(--elev2);
	}
	.found button {
		width: 100%;
		min-height: 44px;
		padding: 0 10px;
		text-align: left;
		border-radius: var(--r1);
	}
	.found button:hover {
		background: var(--elev3);
	}
</style>
