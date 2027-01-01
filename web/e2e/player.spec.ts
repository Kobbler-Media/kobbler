import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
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
			await page.touchscreen.tap(width * 0.2, height * 0.35);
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

/** Every request to the server so far, as "PATCH /movies/m1/watch-state/position". */
function requests(page: Page) {
	const all: Request[] = [];
	page.on('request', (r) => r.url().includes('/api/v1/admin/') && all.push(r));
	const name = (r: Request) => `${r.method()} ${new URL(r.url()).pathname.split('/admin')[1]}`;
	return {
		of: (what: string) => all.filter((r) => name(r) === what),
		body: (what: string) => all.findLast((r) => name(r) === what)?.postDataJSON()
	};
}

const small = (page: Page) => page.evaluate(() => !!document.pictureInPictureElement);
const clockOf = (page: Page) =>
	page.evaluate(() => {
		const v = document.querySelector('video');
		return v && !v.paused ? v.currentTime : -1;
	});
async function playsOn(page: Page) {
	await expect.poll(() => clockOf(page)).toBeGreaterThan(0);
	const before = await clockOf(page);
	await expect.poll(() => clockOf(page)).toBeGreaterThan(before);
}

test.describe('the small window', () => {
	test.use({ viewport: { width: 1440, height: 900 } });
	const SAVE = 'PATCH /movies/m1/watch-state/position';

	/** Follows a link to a player, as from any page. */
	const follow = (page: Page, href: string) =>
		page.evaluate((href) => {
			history.pushState(history.state, '', location.href);
			const a = Object.assign(document.createElement('a'), { href, textContent: 'Another' });
			document.querySelector('main')!.prepend(a);
			a.click();
		}, href);

	/** Plays the film from its page, or an episode from there, opens the small window and goes
	 *  back to that page. */
	async function browse(page: Page, episode?: string) {
		// Lets a test speak for the server.
		await page.addInitScript(() => {
			class Events extends EventTarget {
				static CLOSED = 2;
				readyState = 1;
				onopen: (() => void) | null = null;
				constructor() {
					super();
					Object.assign(window, { serverEvents: this });
				}
				close() {
					this.readyState = 2;
				}
			}
			Object.assign(window, { EventSource: Events });
		});
		await fakeServer(page);
		await page.goto('/movies/m1');
		const play = page.getByRole('link', { name: 'Play', exact: true });
		await expect(play).toBeVisible();
		await (episode ? follow(page, episode) : play.click());
		await expect.poll(() => clockOf(page), { timeout: 20_000 }).toBeGreaterThan(0);
		await page.evaluate(() => {
			const v = document.querySelector('video')!;
			v.currentTime = 1200;
			v.dataset.same = 'yes';
		});
		await page.mouse.move(400, 400);
		await button(page, 'Picture in picture').click();
		await expect.poll(() => small(page)).toBe(true);
		await page.getByRole('link', { name: /^Back to the/ }).click();
		await expect(page).toHaveURL(/\/movies\/m1$/);
	}
	const finish = (page: Page) =>
		page.evaluate(() => {
			const v = document.querySelector('video')!;
			v.currentTime = v.duration - 0.5;
		});

	test('plays on over other pages', async ({ page }) => {
		await browse(page);
		await expect(page.locator('.player')).toBeHidden();
		expect(await small(page)).toBe(true);
		await playsOn(page);
		await page.getByRole('link', { name: 'Calendar' }).click();
		await expect(page).toHaveURL(/\/calendar/);
		expect(await small(page)).toBe(true);
		await playsOn(page);
	});

	test('keeps saving the place', async ({ page }) => {
		const asked = requests(page);
		await browse(page);
		const before = asked.of(SAVE).length;
		await page.clock.fastForward(31_000);
		await expect.poll(() => asked.of(SAVE).length).toBeGreaterThan(before);
		expect(asked.body(SAVE).position_seconds).toBeGreaterThanOrEqual(1200);
	});

	test('leaves the keyboard to the page', async ({ page }) => {
		await browse(page);
		await page.keyboard.press('Space');
		await page.keyboard.press('Escape');
		await playsOn(page);
		await expect(page).toHaveURL(/\/movies\/m1$/);
	});

	test('goes back to the same player', async ({ page }) => {
		await browse(page);
		await page.evaluate(() => document.exitPictureInPicture());
		await expect(page).toHaveURL(/\/play\/movie\/m1$/);
		await expect(page.locator('.player')).toBeVisible();
		await expect(page.locator('video')).toHaveAttribute('data-same', 'yes');
		await playsOn(page);
		await page.evaluate(() =>
			(window as unknown as { serverEvents: EventTarget }).serverEvents.dispatchEvent(
				new MessageEvent('skip_segments_ready', {
					data: JSON.stringify({
						file_id: 'file',
						segments: [{ segment_type: 'recap', start_seconds: 1100, end_seconds: 1500 }]
					})
				})
			)
		);
		await expect(page.getByRole('button', { name: /Skip recap/ })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page).toHaveURL(/\/movies\/m1$/);
		await expect(page.locator('video')).toHaveCount(0);
	});

	test('returns to the page when its title is opened again', async ({ page }) => {
		await browse(page);
		await page.goForward();
		await expect(page.locator('.player')).toBeVisible();
		await expect.poll(() => small(page)).toBe(false);
		await expect(page.locator('video')).toHaveAttribute('data-same', 'yes');
	});

	test('goes on to the next episode, and stops after the last', async ({ page }) => {
		const asked = requests(page);
		await browse(page, '/play/episode/e2');
		await finish(page);
		await expect.poll(() => asked.body('POST /playback/sessions').media_id).toBe('e3');
		await playsOn(page);
		expect(await small(page)).toBe(true);
		await expect(page.locator('video')).toHaveAttribute('data-same', 'yes');
		await expect(page).toHaveURL(/\/movies\/m1$/);
		expect(asked.of('DELETE /playback/sessions/play')).toHaveLength(1);

		await page.evaluate(() => document.exitPictureInPicture());
		await expect(page).toHaveURL(/\/play\/episode\/e3$/);
		await expect(page.locator('.player')).toBeVisible();
		await playsOn(page);
		await page.mouse.move(400, 400);
		await button(page, 'Picture in picture').click();
		await expect.poll(() => small(page)).toBe(true);
		await page.getByRole('link', { name: 'Back to the episode' }).click();
		await expect(page).toHaveURL(/\/movies\/m1$/);
		await finish(page);
		await expect(page.locator('video')).toHaveCount(0);
		expect(await small(page)).toBe(false);
	});

	test('closes when the last one ends on the player page', async ({ page }) => {
		await browse(page, '/play/episode/e3');
		await page.evaluate(() => document.exitPictureInPicture());
		await expect(page).toHaveURL(/\/play\/episode\/e3$/);
		await page.mouse.move(500, 400);
		await button(page, 'Picture in picture').click();
		await expect.poll(() => small(page)).toBe(true);
		await finish(page);
		await expect(page).toHaveURL(/\/movies\/m1$/);
		await expect(page.locator('video')).toHaveCount(0);
		expect(await small(page)).toBe(false);
	});

	test('stays open from one episode to the next on the player page', async ({ page }) => {
		await fakeServer(page);
		await page.goto('/play/episode/e2?from=1200');
		await expect.poll(() => clockOf(page), { timeout: 20_000 }).toBeGreaterThan(1200);
		await page.mouse.move(400, 400);
		await button(page, 'Picture in picture').click();
		await expect.poll(() => small(page)).toBe(true);
		await page.keyboard.press('Shift+N');
		await expect(page).toHaveURL(/\/play\/episode\/e3/);
		await playsOn(page);
		expect(await small(page)).toBe(true);
	});

	test('saves and stops when it is closed', async ({ page }) => {
		const asked = requests(page);
		await browse(page);
		await page.evaluate(() => {
			document.querySelector('video')!.pause();
			return document.exitPictureInPicture();
		});
		await expect(page.locator('video')).toHaveCount(0);
		await expect(page).toHaveURL(/\/movies\/m1$/);
		expect(asked.body(SAVE).position_seconds).toBeGreaterThanOrEqual(1200);
		expect(asked.of('DELETE /playback/sessions/play')).toHaveLength(1);
	});

	test('gives way to another title', async ({ page }) => {
		const asked = requests(page);
		await browse(page);
		await follow(page, '/play/episode/e2');
		await expect(page).toHaveURL(/\/play\/episode\/e2/);
		await expect(page.locator('video')).toHaveCount(1);
		await expect(page.locator('video')).not.toHaveAttribute('data-same', 'yes');
		expect(await small(page)).toBe(false);
		expect(asked.of('DELETE /playback/sessions/play')).toHaveLength(1);
	});

	test('stops when signing out', async ({ page }) => {
		await browse(page);
		await page.getByRole('button', { name: /Account and manage/ }).click();
		await page.getByRole('menuitem', { name: 'Sign out' }).click();
		await expect(page).toHaveURL(/\/login/);
		await expect(page.locator('video')).toHaveCount(0);
		expect(await small(page)).toBe(false);
	});
});

test.describe('turning a phone', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	async function phone(page: Page) {
		const cdp = await page.context().newCDPSession(page);
		return async (landscape: boolean) => {
			const [width, height] = landscape ? [844, 390] : [390, 844];
			await cdp.send('Emulation.setDeviceMetricsOverride', {
				width,
				height,
				deviceScaleFactor: 1,
				mobile: true,
				screenOrientation: landscape
					? { type: 'landscapePrimary', angle: 90 }
					: { type: 'portraitPrimary', angle: 0 }
			});
		};
	}
	const full = (page: Page) => page.evaluate(() => !!document.fullscreenElement);
	async function play(page: Page) {
		await page.addInitScript(() => {
			const calls: string[] = [];
			Object.assign(window, { calls });
			ScreenOrientation.prototype.lock = async (o) => void calls.push(`lock ${o}`);
			ScreenOrientation.prototype.unlock = () => void calls.push('unlock');
		});
		const turn = await phone(page);
		await turn(false);
		await open(page, '/play/movie/m1');
		await button(page, 'Play').first().tap();
		return turn;
	}
	const calls = (page: Page) =>
		page.evaluate(() => (window as unknown as { calls: string[] }).calls);

	test('goes full screen, and back out', async ({ page }) => {
		const turn = await play(page);
		await turn(true);
		await expect.poll(() => full(page)).toBe(true);
		expect(await calls(page)).not.toContain('lock landscape');
		await turn(false);
		await expect.poll(() => full(page)).toBe(false);
	});

	test('leaves alone what the button did, which holds it in landscape', async ({ page }) => {
		const turn = await play(page);
		await wake(page);
		await button(page, 'Full screen').tap();
		await expect.poll(() => full(page)).toBe(true);
		expect((await calls(page)).at(-1)).toBe('lock landscape');
		await turn(true);
		await turn(false);
		expect(await full(page)).toBe(true);
		await button(page, 'Exit full screen').tap();
		await expect.poll(() => full(page)).toBe(false);
		await expect.poll(async () => (await calls(page)).at(-1)).toBe('unlock');
	});
});

for (const width of [390, 1440]) {
	test(`the next episode shows near an end with no credits marked, at ${width}`, async ({
		page
	}) => {
		await page.setViewportSize({ width, height: 844 });
		const unmarked = { skip_segments: [], chapters: [] };
		await fakeServer(page, {
			answer: (method, path, _query, usual) =>
				path === '/playback/sessions' ? { ...(usual as object), ...unmarked } : undefined
		});
		await page.goto('/play/episode/e2?from=3150');
		await expect.poll(() => clockOf(page), { timeout: 20_000 }).toBeGreaterThan(3140);
		const card = page.getByRole('dialog', { name: 'Next episode' });
		await page.waitForTimeout(3500);
		await expect(card).toBeHidden();
		await page.evaluate(() => (document.querySelector('video')!.currentTime = 3205));
		await expect(card).toBeVisible();
		await page.waitForTimeout(12_000);
		await expect(page).toHaveURL(/\/play\/episode\/e2/);
		await expect(card.getByRole('button', { name: 'Keep watching' })).toBeVisible();
		await page.screenshot({ path: test.info().outputPath('card.png') });
		await page.keyboard.press('Escape');
		await expect(card).toBeHidden();
	});

	test.describe(`streams at ${width}`, () => {
		test.use({ viewport: { width, height: 844 } });

		test('one can be chosen before playing', async ({ page }) => {
			const asked = requests(page);
			await fakeServer(page);
			await page.goto('/movies/m2');
			await button(page, 'Choose a stream').click();
			await page.getByRole('dialog').locator('[data-row]', { hasText: '1080p' }).click();
			await expect(page).toHaveURL(/\/play\/movie\/m2/);
			await expect.poll(() => asked.of('POST /stream/resolve').length).toBe(1);
			expect(asked.body('POST /stream/resolve').release_key).toBe('key-1');
			expect(asked.of('POST /stream/search')).toHaveLength(1);
		});

		test('one can be chosen for a title from Discover', async ({ page }) => {
			const asked = requests(page);
			await fakeServer(page);
			await page.goto('/discover/movie/tmdb/438631');
			await button(page, 'Choose a stream').click();
			await page.screenshot({ path: test.info().outputPath('discover.png') });
			await page.getByRole('dialog').locator('[data-row]', { hasText: '1080p' }).click();
			await expect.poll(() => asked.of('POST /stream/resolve').length).toBe(1);
			expect(asked.body('POST /stream/resolve')).toMatchObject({
				release_key: 'key-1',
				auto_create: { title: 'Dune' }
			});
			await expect(page).toHaveURL(/\/play\/movie\/m2\?debrid=1/);
		});

		test('Stream still picks for itself', async ({ page }) => {
			const asked = requests(page);
			await fakeServer(page);
			await page.goto('/movies/m2');
			await page.getByRole('link', { name: 'Stream', exact: true }).click();
			await expect.poll(() => asked.of('POST /stream/resolve').length).toBe(1);
			expect(asked.body('POST /stream/resolve').release_key).toBe('key-0');
		});

		test('a title with a file has none to choose', async ({ page }) => {
			await fakeServer(page);
			await page.goto('/movies/m1');
			await expect(page.getByRole('link', { name: 'Play', exact: true })).toBeVisible();
			await expect(button(page, 'Choose a stream')).toHaveCount(0);
		});
	});
}

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 620 }, isMobile: true });

	test('a menu with no room under its button stays on the screen', async ({ page }) => {
		await fakeServer(page);
		await page.goto('/movies/m2');
		await button(page, 'More actions').click();
		const menu = await box(page.getByRole('menu'));
		expect(menu.top).toBeGreaterThanOrEqual(0);
		expect(menu.bottom).toBeLessThanOrEqual(620);
	});
});
