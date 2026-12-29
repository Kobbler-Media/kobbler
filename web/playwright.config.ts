import { defineConfig, devices } from '@playwright/test';

const url = process.env.KOBBLER_URL ?? 'http://localhost:5196';
const session = { storageState: 'e2e/.session.json' };

export default defineConfig({
	testDir: 'e2e',
	outputDir: 'e2e/results',
	fullyParallel: true,
	workers: 4,
	timeout: 45_000,
	reporter: [['list'], ['html', { outputFolder: 'e2e/report', open: 'never' }]],
	use: { baseURL: url, screenshot: 'only-on-failure', trace: 'retain-on-failure' },
	projects: [
		{ name: 'sign in', testMatch: 'session.setup.ts' },
		{
			name: 'player',
			testMatch: 'player.spec.ts',
			use: {
				...devices['Desktop Chrome'],
				hasTouch: true,
				launchOptions: { args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] }
			}
		},
		{
			name: 'desktop',
			testIgnore: ['session.setup.ts', 'player.spec.ts'],
			dependencies: ['sign in'],
			use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 }, ...session }
		},
		{
			name: 'phone',
			testIgnore: ['session.setup.ts', 'player.spec.ts'],
			dependencies: ['sign in'],
			use: { ...devices['Pixel 7'], ...session }
		}
	]
});
