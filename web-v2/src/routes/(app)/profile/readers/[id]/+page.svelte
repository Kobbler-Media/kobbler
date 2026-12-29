<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import DevicePage from '#lib/settings/devices/DevicePage.svelte';
	import { link } from '#lib/shell/link.js';

	let { data } = $props();
	const listHref = link('/profile/readers');
</script>

<div class="page">
	<a class="up" href={listHref}><ChevronLeft size={18} /> Your e-readers</a>
	<DevicePage {...data} {listHref} />
</div>

<style>
	.page {
		max-width: 1000px;
	}
	.up {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: var(--hit);
		color: var(--text-lo);
		font-weight: 600;
	}
	.up:hover {
		color: var(--text-hi);
	}
</style>
