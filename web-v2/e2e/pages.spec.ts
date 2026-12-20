import { globSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, WRITES } from './browser.js';
import { Library, PARAMS, PLAYS } from './library.js';

const routes = globSync('src/routes/**/+page.svelte')
	.map((f) =>
		f
			.replace(/^src\/routes/, '')
			.replace(/\/\([^)]+\)/g, '')
			.replace(/\/\+page\.svelte$/, '')
	)
	.map((r) => r || '/')
	.filter((r) => r !== '/login')
	.sort();

/** Faults anyone would see, found without knowing what the page is for. */
const faults = (page: Page) =>
	page.evaluate(() => {
		const out: string[] = [];
		const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
		if (wide > 1) out.push(`scrolls sideways by ${wide}px`);
		const text = document.body.innerText;
		for (const bad of ['[object Object]', 'undefined', 'NaN', 'Invalid Date'])
			if (new RegExp(`(^|[\\s(])${bad.replace(/[[\]]/g, '\\$&')}($|[\\s).,])`).test(text))
				out.push(`shows "${bad}"`);
		for (const el of document.querySelectorAll<HTMLElement>('button, a[href]')) {
			const named =
				el.innerText.trim() ||
				el.textContent?.trim() ||
				el.getAttribute('aria-label') ||
				el.getAttribute('aria-labelledby') ||
				el.title ||
				el.querySelector('img[alt]:not([alt=""])');
			if (!named && el.checkVisibility()) out.push(`a button or link has no name: ${el.className}`);
		}
		return out;
	});

for (const route of routes) {
	test(`page ${route}`, async ({ page, request, problems }) => {
		test.skip(!WRITES && PLAYS.includes(route), 'opening it records progress');
		const find = PARAMS[route];
		expect(
			find || !route.includes('['),
			`library.ts does not say what to open for ${route}`
		).toBeTruthy();
		const found = find ? await find(new Library(request)) : {};
		const all = [found].flat();
		test.skip(
			all.some((p) => Object.values(p).includes(undefined)),
			'nothing in this library to open'
		);
		test.setTimeout(30_000 + all.length * 8_000);

		for (const params of all) {
			const path = route.replace(/\[(\w+)\]/g, (_, k) => encodeURIComponent(params[k]!));
			await test.step(path, async () => {
				await page.goto(path);
				await expect(page).toHaveTitle(/kobbler/);
				// Live pages never go quiet, so this only gives the first requests time to land.
				await page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
				await expect.soft(page.locator('.error-page'), path).toHaveCount(0);
				expect.soft(await faults(page), path).toEqual([]);
				expect.soft(problems.list.splice(0), path).toEqual([]);
			});
		}
	});
}
