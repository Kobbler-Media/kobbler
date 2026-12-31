import type { Page } from '@playwright/test';
import { expect, test, WRITES } from './browser.js';
import { Library } from './library.js';

const LISTS = ['/movies', '/tv', '/sports', '/books', '/audiobooks'];

const cards = (page: Page) => page.locator('main .poster');

async function openList(page: Page, path: string) {
	await page.goto(path);
	await page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
	test.skip((await cards(page).count()) === 0, 'nothing in this library to list');
}

test.afterEach(({ problems }) => {
	expect(problems.list).toEqual([]);
});

for (const path of LISTS) {
	test(`${path} keeps its filter through opening a title and coming back`, async ({
		page,
		isMobile
	}) => {
		await openList(page, path);
		const sheet = page.getByRole('button', { name: /^Filter and sort/ });
		if (isMobile) await sheet.click();
		await page.getByRole('button', { name: /^Sort/ }).click();
		await page.getByRole('option', { name: 'Recently added' }).click();
		await expect(page).toHaveURL(/sort=/);
		const url = page.url();
		if (isMobile) await page.getByRole('button', { name: /^Show / }).click();
		await cards(page).first().click();
		await expect(page).not.toHaveURL(url);
		await page.goBack();
		await expect(page).toHaveURL(url);
		await expect(cards(page).first()).toBeVisible();
		await page.reload();
		await expect(page).toHaveURL(url);
	});

	test(`${path} keeps its covers while scrolling down and back`, async ({ page }) => {
		await openList(page, path);
		for (const y of [1, 1, 1, 1, 1, -1, -1, -1]) {
			await page.evaluate((s) => scrollBy(0, s * innerHeight * 1.5), y);
			await page.waitForTimeout(150);
		}
		const blank = () =>
			page.evaluate(
				() =>
					[...document.querySelectorAll<HTMLImageElement>('main .poster img')].filter((i) => {
						const r = i.getBoundingClientRect();
						const seen = r.bottom > 0 && r.top < innerHeight;
						return seen && getComputedStyle(i).opacity !== '1';
					}).length
			);
		await expect.poll(blank, { timeout: 10_000 }).toBe(0);
	});
}

test('search finds a film by name and opens it', async ({ page, request }) => {
	const [film] = await new Library(request).list('/admin/movies?limit=1');
	test.skip(!film, 'no films in this library');
	await page.goto('/');
	await page.waitForLoadState('networkidle', { timeout: 4_000 }).catch(() => {});
	await page.keyboard.press('Control+k');
	const box = page.getByRole('combobox');
	await box.fill(String(film.title));
	const row = page
		.locator('a[role=option]')
		.filter({ hasText: String(film.title) })
		.first();
	await expect(row).toBeVisible();
	await row.click();
	await expect(page.getByRole('dialog', { name: 'Search and ask' })).toBeHidden();
	await expect(page).not.toHaveURL(/\/$/);
});

test('a show opens on the season left when coming back from an episode', async ({
	page,
	request
}) => {
	const library = new Library(request);
	let found: { id: string; season: string } | undefined;
	for (const { id } of await library.list('/admin/tv/shows?limit=20')) {
		const show = await library.get<{
			seasons?: { season_identifier: string; episodes?: unknown[] }[];
		}>(`/admin/tv/shows/${id}`);
		const full = (show.seasons ?? []).filter((s) => s.episodes?.length);
		if (full.length > 1) found = { id, season: full[full.length - 1].season_identifier };
		if (found) break;
	}
	test.skip(!found, 'no show with two seasons');
	await page.goto(`/tv/${found!.id}`);
	const chips = page.getByRole('group', { name: 'Seasons' }).locator('.pick');
	const other = page
		.getByRole('group', { name: 'Seasons' })
		.locator('.pick[aria-pressed=false]')
		.last();
	const name = (await other.innerText()).trim();
	await other.click();
	await expect(page).toHaveURL(/season=/);
	await page.locator('a[href*="/tv/episodes/"]').first().click();
	await expect(page).toHaveURL(/\/tv\/episodes\//);
	await page.goBack();
	await expect(chips.and(page.locator('[aria-pressed=true]'))).toContainText(name);
});

test.describe('changes', () => {
	test.skip(!WRITES, 'set KOBBLER_WRITE=1 to change things');
	test.describe.configure({ mode: 'serial' });

	test('the watchlist takes a film and lets it go', async ({ page, request }) => {
		const film = await new Library(request).first('/admin/movies?limit=1');
		test.skip(!film, 'no films in this library');
		await page.goto(`/movies/${film}`);
		const button = page.getByRole('button', { name: /watchlist/i }).first();
		const before = await button.getAttribute('aria-pressed');
		const after = before === 'true' ? 'false' : 'true';
		await button.click();
		await expect(button).toHaveAttribute('aria-pressed', after);
		await page.reload();
		await expect(button).toHaveAttribute('aria-pressed', after);
		await button.click();
		await expect(button).toHaveAttribute('aria-pressed', before!);
	});

	test('films can be picked and marked watched together', async ({ page, isMobile }) => {
		test.skip(isMobile, 'phones pick with a long press');
		await openList(page, '/movies');
		await cards(page).first().hover();
		await page.getByRole('checkbox').first().click();
		const bar = page.getByRole('toolbar', { name: 'Selected movies' });
		await expect(bar).toContainText('1 selected');
		await bar.getByRole('button', { name: 'Mark watched' }).click();
		await expect(page.getByText(/Marked 1 /)).toBeVisible();
		await expect(bar).toBeHidden();
	});
});
