export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderFamily = 'publisher' | 'serif' | 'sans';
export type ReaderWidth = 'narrow' | 'normal' | 'wide';

export interface ReaderSettings {
	theme: ReaderTheme;
	family: ReaderFamily;
	/** Percent of the book's own size, 60–200. */
	size: number;
	/** Line height multiplier, 1.2–2.2. */
	leading: number;
	width: ReaderWidth;
}

export const DEFAULT_SETTINGS: ReaderSettings = {
	theme: 'dark',
	family: 'publisher',
	size: 100,
	leading: 1.6,
	width: 'normal'
};

/** Book pages, not app chrome: the colours are the page the book is printed
 *  on, so they don't follow the app tokens. hl is the read-along highlight. */
export const PAPER: Record<ReaderTheme, { bg: string; fg: string; link: string; hl: string }> = {
	light: { bg: '#fbf8f1', fg: '#1d1b16', link: '#7c5313', hl: '#f3d27a' },
	sepia: { bg: '#f4ecd8', fg: '#5b4636', link: '#7c5313', hl: '#e6c27a' },
	dark: { bg: '#15130f', fg: '#d8d2c6', link: '#d9b985', hl: '#6b5520' }
};

/** CSS custom highlight names; the reader registers ranges under them. */
export const HIGHLIGHT = { word: 'kob-word', passage: 'kob-passage' } as const;

const WIDTH: Record<ReaderWidth, string> = { narrow: '34em', normal: '42em', wide: '56em' };
const FAMILY: Record<ReaderFamily, string | null> = {
	publisher: null,
	serif: "Georgia, 'Iowan Old Style', 'Palatino Linotype', serif",
	sans: "'Inter Variable', system-ui, sans-serif"
};

const KEY = 'kobbler-reader-settings';
// v1 kept only the theme, under its own key; honour it the first time.
const V1_THEME_KEY = 'kobbler-reader-theme';

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function normalize(
	raw: unknown,
	fallbackTheme: ReaderTheme = DEFAULT_SETTINGS.theme
): ReaderSettings {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<ReaderSettings>;
	return {
		theme: r.theme && r.theme in PAPER ? r.theme : fallbackTheme,
		family: r.family && r.family in FAMILY ? r.family : DEFAULT_SETTINGS.family,
		size: clamp(Number(r.size) || DEFAULT_SETTINGS.size, 60, 200),
		leading: clamp(Number(r.leading) || DEFAULT_SETTINGS.leading, 1.2, 2.2),
		width: r.width && r.width in WIDTH ? r.width : DEFAULT_SETTINGS.width
	};
}

export function loadSettings(
	store: Pick<Storage, 'getItem'>,
	appTheme: 'light' | 'dark'
): ReaderSettings {
	try {
		const saved = store.getItem(KEY);
		if (saved) return normalize(JSON.parse(saved), appTheme);
		const v1 = store.getItem(V1_THEME_KEY);
		return normalize({}, v1 === 'light' || v1 === 'sepia' || v1 === 'dark' ? v1 : appTheme);
	} catch {
		return normalize({}, appTheme);
	}
}

export function saveSettings(store: Pick<Storage, 'setItem'>, s: ReaderSettings): void {
	try {
		store.setItem(KEY, JSON.stringify(s));
	} catch {
		// Storage unavailable: settings last for this visit only.
	}
}

/** CSS injected into the book's iframe through foliate's renderer.setStyles. */
export function bookCss(s: ReaderSettings): string {
	const p = PAPER[s.theme];
	const family = FAMILY[s.family];
	return `
html { --theme-bg-color: ${p.bg}; }
html, body { color: ${p.fg} !important; background: ${p.bg} !important; }
body {
	zoom: ${s.size / 100} !important;
	line-height: ${s.leading} !important;
	max-width: ${WIDTH[s.width]} !important;
	margin: 0 auto !important;
}
p, li, blockquote, dd { line-height: inherit !important; }${
		family
			? `
body, p, li, blockquote, dd, div, span { font-family: ${family} !important; }`
			: ''
	}
a, a:visited { color: ${p.link} !important; }
::highlight(${HIGHLIGHT.passage}) { background-color: color-mix(in srgb, ${p.hl} 45%, transparent); }
::highlight(${HIGHLIGHT.word}) { background-color: ${p.hl}; color: ${p.fg}; }`;
}
