import { expect, test as setup } from '@playwright/test';

const email = process.env.KOBBLER_EMAIL ?? 'admin@localhost';
const password = process.env.KOBBLER_PASSWORD ?? 'kob-dev-password';

setup('sign in', async ({ page, context, baseURL }) => {
	await context.addCookies([{ name: 'kobbler_ui', value: 'v2', url: baseURL! }]);
	await page.goto('/login');
	await page.getByLabel('Email').fill(email);
	await page.getByLabel('Password').fill('not the password');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await expect(page.getByRole('alert')).toBeVisible();

	await page.getByLabel('Password').fill(password);
	await page.getByRole('button', { name: 'Sign in' }).click();
	// The server makes the attempt after a wrong password wait.
	await expect(page).not.toHaveURL(/login/, { timeout: 30_000 });
	await context.storageState({ path: 'e2e/.session.json' });
});
