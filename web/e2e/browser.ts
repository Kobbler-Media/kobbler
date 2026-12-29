import { test as base, type Page } from '@playwright/test';

export const WRITES = process.env.KOBBLER_WRITE === '1';

/** No cast made yet, and a title whose file has gone from the disk: the page says so itself. */
const EXPECTED_404 = ['/cast', '/playback/sessions'];

/** What went wrong in the page while a check ran. */
export class Problems {
	readonly list: string[] = [];
	/** Not the page's doing: something this server isn't connected to, or a file that isn't there. */
	readonly notes: string[] = [];

	constructor(page: Page) {
		page.on('pageerror', (e) => this.list.push(`crashed: ${e.message}`));
		page.on('console', (m) => {
			// The browser's own line for a failed request says nothing the response doesn't.
			if (m.type() === 'error' && !m.text().startsWith('Failed to load resource'))
				this.list.push(`console: ${m.text()}`);
		});
		page.on('response', (r) => {
			const path = new URL(r.url()).pathname;
			// Missing artwork is drawn as a plain tint, so only data requests count.
			if (r.status() < 400 || r.request().resourceType() !== 'fetch' || !path.startsWith('/api/'))
				return;
			const line = `${r.status()} ${r.request().method()} ${path}`;
			const outside =
				[502, 503].includes(r.status()) ||
				(r.status() === 404 && EXPECTED_404.some((e) => path.endsWith(e)));
			(outside ? this.notes : this.list).push(line);
		});
	}
}

export const test = base.extend<{ problems: Problems }>({
	page: async ({ page }, use) => {
		if (!WRITES)
			await page.route('**/api/**', (route) =>
				['GET', 'HEAD'].includes(route.request().method())
					? route.fallback()
					: route.fulfill({ status: 204 })
			);
		await use(page);
	},
	problems: async ({ page }, use) => {
		const problems = new Problems(page);
		await use(problems);
		for (const note of new Set(problems.notes))
			test.info().annotations.push({ type: 'server', description: note });
	}
});

export { expect } from '@playwright/test';
