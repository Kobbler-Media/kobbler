export type Theme = 'dark' | 'light';
export type ThemeChoice = Theme | 'auto';

/** app.html reads this too, before the app loads, and must agree with what is below. */
export const THEME_KEY = 'kobbler-v2-theme';
export const PREFERS_LIGHT = '(prefers-color-scheme: light)';

/** The page background (--bg) in each, for the browser's own bars. */
export const THEME_COLOR: Record<Theme, string> = { dark: '#24211b', light: '#f7f1e2' };

export const THEMES: { id: ThemeChoice; label: string }[] = [
	{ id: 'dark', label: 'Dark' },
	{ id: 'light', label: 'Light' },
	{ id: 'auto', label: 'Match device' }
];

/** Dark until someone picks, whatever their device prefers. */
export const themeChoice = (saved: string | null): ThemeChoice =>
	THEMES.find((t) => t.id === saved)?.id ?? 'dark';

export const shownTheme = (choice: ThemeChoice, deviceLight: boolean): Theme =>
	choice === 'auto' ? (deviceLight ? 'light' : 'dark') : choice;
