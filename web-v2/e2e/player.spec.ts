import { expect, test, type Locator, type Page } from '@playwright/test';
import { reach, type Box } from '../src/lib/player/ui/thumb.js';
import { fakeServer } from './playerServer.js';

/** How far a thumb may have to go from the button it pressed, in CSS pixels. */
const OPTION = 120;
const IN_USE = 200;
const CLOSE = 160;
const SET_TO_SAVE = 200;

const SIZES = [
	{ width: 640, height: 360 },
	{ width: 780, height: 360 },
	{ width: 844, height: 390 },
	{ width: 915, height: 412 },
	{ width: 960, height: 600 }
];
const isTablet = (s: { height: number }) => s.height >= 600;

async function box(l: Locator): Promise<Box> {
	const b = await l.boundingBox();
	if (!b) throw new Error(`not on screen: ${l}`);
	return { left: b.x, top: b.y, right: b.x + b.width, bottom: b.y + b.height };
}

const button = (page: Page, name: string | RegExp) =>
	page.getByRole('button', { name, exact: true });

async function open(page: Page, path: string) {
	await page.addInitScript(() => localStorage.setItem('kobbler-player-drag-hint', '1'));
	await fakeServer(page);
	await page.goto(path);
	await expect(page.locator('.player.controls, .player.picture')).toBeVisible({ timeout: 30_000 });
	await wake(page);
}

/** Paused, the controls stay. */
async function wake(page: Page) {
	const pause = button(page, 'Pause').first();
	await expect(async () => {
		if (await page.locator('.player.picture').count()) {
			const { width, height } = page.viewportSize()!;
			await page.touchscreen.tap(width * 0.4, height * 0.35);
		}
		await pause.tap({ timeout: 1000 });
	}).toPass({ timeout: 20_000 });
}

/** Only what can be seen without scrolling is under a thumb. */
async function seen(items: Locator, inside: Box): Promise<Box[]> {
	const boxes = await Promise.all((await items.all()).map((i) => box(i)));
	return boxes.filter((b) => b.bottom > inside.top + 24 && b.top < inside.bottom - 24);
}

const nearest = (from: Box, to: Box[]) => Math.min(...to.map((b) => reach(from, b)));

const row = async (page: Page) => {
	const all = await page.locator('button[data-menu]').all();
	return Promise.all(all.map(async (b) => [await b.getAttribute('data-menu'), await box(b)]));
};

for (const size of SIZES) {
	test.describe(`${size.width}x${size.height}`, () => {
		test.use({ viewport: size });

		for (const [path, menus] of [
			['/play/episode/e2?from=1200', ['Subtitles and sound', 'Speed and picture', 'More']],
			['/play/channel/c0', ['Picture']]
		] as const) {
			test(`menus open at the thumb and move nothing: ${path}`, async ({ page }) => {
				await open(page, path);
				for (const name of menus) {
					const pressed = button(page, name);
					const from = await box(pressed);
					const before = await row(page);
					await pressed.tap();
					const menu = page.getByRole('dialog');
					await expect(menu).toBeVisible();
					const frame = await box(menu);
					const options = await seen(menu.getByRole('button').or(menu.getByRole('radio')), frame);
					expect(nearest(from, options), `${name}: nearest option`).toBeLessThanOrEqual(OPTION);
					const used = await seen(menu.locator('[aria-checked="true"]'), frame);
					if (used.length)
						expect(nearest(from, used), `${name}: in use`).toBeLessThanOrEqual(IN_USE);
					expect(await row(page), `${name}: the row while open`).toEqual(before);
					const choice = menu.locator('[role="radio"][aria-checked="false"]').last();
					if (await choice.count()) {
						await choice.tap();
						expect(await row(page), `${name}: the row after choosing`).toEqual(before);
					}
					await pressed.tap();
					await expect(menu).toBeHidden();
				}
			});
		}

		test('chapters open over their button', async ({ page }) => {
			await open(page, '/play/episode/e2?from=1200');
			const pressed = button(page, 'Chapters');
			const from = await box(pressed);
			const before = await row(page);
			await pressed.tap();
			const strip = page.getByRole('listbox', { name: 'Chapters' });
			await expect(strip).toBeVisible();
			const chapters = await seen(strip.getByRole('option'), await box(strip));
			expect(nearest(from, chapters)).toBeLessThanOrEqual(OPTION);
			expect(await row(page)).toEqual(before);
		});

		for (const [path, name] of [
			['/play/episode/e2?from=1200', 'Episodes'],
			['/play/channel/c0', 'Channels']
		] as const) {
			test(`${name} has a row and Close under the thumb`, async ({ page }) => {
				await open(page, path);
				const from = await box(button(page, name).first());
				await button(page, name).first().tap();
				const rows = page.locator('.panel [data-row]');
				await expect(rows.first()).toBeVisible();
				const list = await box(page.locator('.panel .body'));
				expect(nearest(from, await seen(rows, list)), 'nearest row').toBeLessThanOrEqual(OPTION);
				expect(reach(from, await box(button(page, 'Close'))), 'Close').toBeLessThanOrEqual(
					isTablet(size) ? 200 : CLOSE
				);
			});
		}

		test('finding subtitles starts where it was opened', async ({ page }) => {
			await open(page, '/play/episode/e2?from=1200');
			await button(page, 'Subtitles and sound').tap();
			const pressed = button(page, 'Find more');
			const from = await box(pressed);
			await pressed.tap();
			const close = button(page, 'Close');
			await expect(close).toBeVisible();
			expect(reach(from, await box(close))).toBeLessThanOrEqual(isTablet(size) ? 300 : CLOSE);
		});

		test('the skip editor keeps Save near Set here', async ({ page }) => {
			await open(page, '/play/episode/e2?from=1200');
			await button(page, 'More').tap();
			await page.getByRole('dialog').getByText('Edit skip points').tap();
			const save = button(page, 'Save');
			await expect(save).toBeVisible();
			const from = await box(button(page, 'Set here'));
			expect(reach(from, await box(save))).toBeLessThanOrEqual(SET_TO_SAVE);
		});
	});
}
