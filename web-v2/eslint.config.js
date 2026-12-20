import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

export default ts.config(
	{ ignores: ['build/', '.svelte-kit/', 'static/', 'e2e/report/', 'e2e/results/'] },
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	prettier,
	...svelte.configs.prettier,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node, chrome: 'readonly', cast: 'readonly' }
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: { parserOptions: { parser: ts.parser, extraFileExtensions: ['.svelte'] } }
	},
	{
		rules: {
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }
			],
			// External/API hrefs (downloads, streams) are not app routes.
			'svelte/no-navigation-without-resolve': 'off',
			// Flags every Map/Set/Date, including the many that are never read reactively.
			'svelte/prefer-svelte-reactivity': 'off',
			// TypeScript resolves globals and DOM types itself; typescript-eslint advises this off.
			'no-undef': 'off'
		}
	}
);
