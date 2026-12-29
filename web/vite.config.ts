import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { searchForWorkspaceRoot } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter({ fallback: '200.html' }),
			// Registered in shell/worker.ts, where a refusal is handled.
			serviceWorker: { register: false }
		})
	],
	optimizeDeps: { include: ['foliate-js/view.js'] },
	worker: { format: 'es' },
	server: {
		port: 5196,
		// The settings catalogue lives with the API, which indexes it for search.
		fs: { allow: [searchForWorkspaceRoot(process.cwd()), '../api/settings'] },
		// Same-origin proxy so the httpOnly session cookie works in dev.
		proxy: {
			'/api': {
				target: process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:6766',
				changeOrigin: true
			}
		}
	},
	test: {
		include: ['src/**/*.test.ts', 'scripts/**/*.test.ts'],
		environment: 'node'
	}
});
