import type { Page } from '@playwright/test';
import { expect, test } from './browser.js';
import { Library } from './library.js';

test.skip(({ isMobile }) => !isMobile, 'phone layout');

async function openHome(page: Page) {
	await page.goto('/');
	await page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
	test.skip((await page.locator('main .rail').count()) === 0, 'nothing on this home page');
}

const barColour = (page: Page) =>
	page.locator('header.topbar').evaluate((e) => getComputedStyle(e).backgroundColor);

const heroTitle = (page: Page) => page.locator('.hero h1').last();

test('the top bar stays clear over art from page to page', async ({ page }) => {
	await openHome(page);
	expect(await barColour(page)).toBe('rgba(0, 0, 0, 0)');
	await page.locator('main .rail a.poster, main .rail a.wide').first().click();
	await expect(page).not.toHaveURL(/\/$/);
	await expect(page.locator('section.hero')).toBeVisible();
	expect(await barColour(page)).toBe('rgba(0, 0, 0, 0)');
	await page.goBack();
	await expect(page.locator('main .rail').first()).toBeVisible();
	expect(await barColour(page)).toBe('rgba(0, 0, 0, 0)');
});

test('home opens on the first thing up next, ready to play', async ({ page }) => {
	await openHome(page);
	const upNext = page.getByRole('region', { name: 'Up next' }).locator('a.wide');
	test.skip((await upNext.count()) === 0, 'nothing up next');
	const label = await upNext.first().getAttribute('aria-label');
	expect(label).toContain(await heroTitle(page).textContent());
	const hero = page.locator('.hero .actions');
	await expect(hero.getByRole('link', { name: /^(Play|Resume)/ })).toHaveAttribute(
		'href',
		/\/play\//
	);
	await expect(hero.getByRole('link', { name: 'Details' })).toBeVisible();
});

test('the background follows what a scroll stops on and returns at the top', async ({ page }) => {
	await openHome(page);
	const first = await heroTitle(page).textContent();
	const rail = page.locator('[data-row] .scroller').first();
	await rail.evaluate((e) => e.scrollBy({ left: (e.children[1] as HTMLElement).offsetLeft }));
	await expect(heroTitle(page)).not.toHaveText(first!);
	await page.evaluate(() => scrollTo(0, 500));
	await page.waitForTimeout(900);
	await page.evaluate(() => scrollTo(0, 0));
	await expect(heroTitle(page)).toHaveText(first!);
});

test('home and library posters are one size, three to a row', async ({ page }) => {
	const width = async (path: string, sel: string) => {
		await page.goto(path);
		const card = page.locator(sel).first();
		await card.waitFor({ timeout: 8_000 }).catch(() => {});
		test.skip((await card.count()) === 0, `nothing on ${path}`);
		return (await card.boundingBox())!.width;
	};
	const home = await width('/', 'main .rail a.poster');
	const library = await width('/movies', '.poster-grid a.poster');
	expect(Math.abs(home - library)).toBeLessThan(14);
	const across = page.viewportSize()!.width / library;
	expect(across).toBeGreaterThan(3);
	expect(across).toBeLessThan(4);
});

test('genres under the rating open their list', async ({ page, request }) => {
	const library = new Library(request);
	const movies = await Promise.all(
		(await library.list('/admin/movies?limit=20')).map((m) =>
			library.get<{ id: string; rating?: number; genres?: string[] }>(`/admin/movies/${m.id}`)
		)
	);
	const movie = movies.find((m) => m.rating && m.genres?.length);
	test.skip(!movie, 'no rated movie with genres');
	await page.goto(`/movies/${movie!.id}`);
	const genres = page.locator('.hero .facts a');
	await expect(genres.first()).toBeVisible();
	// Where the line wraps decides which genre lands under the rating.
	for (let width = 320; width <= 440; width += 20) {
		await page.setViewportSize({ width, height: 844 });
		for (const genre of await genres.all()) await genre.tap({ trial: true, timeout: 2_000 });
	}
	await genres.first().tap();
	await expect(page).toHaveURL(/\/movies\?genre=/);
});
