<script lang="ts">
	import '@fontsource-variable/inter';
	import '@fontsource-variable/inter-tight';
	import '@koblibs/ui/styles/base.css';
	import '../app.css';
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { setUnauthorizedHandler } from '#lib/api/index.js';
	import { auth } from '#lib/state/auth.svelte.js';
	import { routePath } from '#lib/shell/active.js';
	import { link } from '#lib/shell/link.js';
	import { registerWorker } from '#lib/shell/worker.js';
	import { Splash, Toaster } from '@koblibs/ui';

	let { children } = $props();

	const onLogin = $derived(routePath(page.route.id) === '/login');

	onMount(() => {
		registerWorker();
		// Some endpoints answer 401 for reasons other than a dead session (a wrong
		// current password, a token Plex refused), so re-check before signing out.
		setUnauthorizedHandler(() => {
			if (auth.status === 'authed') void auth.refresh();
		});
	});

	$effect(() => {
		if (auth.status === 'anon' && !onLogin) {
			const next = page.url.pathname + page.url.search;
			void goto(link('/login', { next }), { replaceState: true });
		}
	});

	// While the API is down, keep probing so the app recovers on its own.
	$effect(() => {
		if (auth.status !== 'unreachable') return;
		const t = setInterval(() => void auth.refresh(), 5000);
		return () => clearInterval(t);
	});
</script>

{#if onLogin}
	{@render children()}
{:else if auth.status === 'loading'}
	<Splash logo={asset('brand.png')} name="kobbler" />
{:else if auth.status === 'unreachable'}
	<Splash logo={asset('brand.png')} name="kobbler" unreachable onRetry={() => auth.refresh()} />
{:else if auth.status === 'authed'}
	{@render children()}
{/if}

<Toaster />
