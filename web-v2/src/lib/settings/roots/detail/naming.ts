import type { RootMediaType } from './labels.js';

// Mirrors crates/db/src/media_root_naming.rs: the server uses these when a folder has
// no template of its own, and renders placeholders with the same rules.
export const DEFAULT_TEMPLATE: Record<RootMediaType, string> = {
	tv: '{show_title} ({year})/Season {season:02}/{show_title} - S{season:02}E{episode:02} - {episode_title}.{ext}',
	movie: '{title} ({year})/{title} ({year}).{ext}',
	book: '{author}/{title}/{title}.{ext}',
	audiobook: '{author}/{title}/{title} - {track:03}.{ext}',
	sport: '{show_title}/{season}/{show_title} - R{round:02} - {episode_title}.{ext}'
};

export interface Token {
	name: string;
	label: string;
	/** Inserted zero-padded, as {name:02}. */
	pad?: number;
}

const ext: Token = { name: 'ext', label: 'File extension' };
const bookTokens: Token[] = [
	{ name: 'author', label: 'Author' },
	{ name: 'title', label: 'Title' },
	{ name: 'series', label: 'Series' },
	{ name: 'series_index', label: 'Series number', pad: 2 },
	{ name: 'year', label: 'Year' }
];

export const TOKENS: Record<RootMediaType, Token[]> = {
	tv: [
		{ name: 'show_title', label: 'Show' },
		{ name: 'year', label: 'Year' },
		{ name: 'season', label: 'Season', pad: 2 },
		{ name: 'episode', label: 'Episode', pad: 2 },
		{ name: 'episode_title', label: 'Episode title' },
		ext
	],
	movie: [{ name: 'title', label: 'Title' }, { name: 'year', label: 'Year' }, ext],
	book: [...bookTokens, ext],
	audiobook: [...bookTokens, { name: 'track', label: 'Part number', pad: 3 }, ext],
	sport: [
		{ name: 'show_title', label: 'League' },
		{ name: 'season', label: 'Season' },
		{ name: 'round', label: 'Round', pad: 2 },
		{ name: 'episode', label: 'Event number', pad: 2 },
		{ name: 'episode_title', label: 'Event' },
		ext
	]
};

export function tokenText(t: Token): string {
	return t.pad ? `{${t.name}:${String(t.pad).padStart(2, '0')}}` : `{${t.name}}`;
}

export type Sample = { label: string; data: Record<string, string | number> };

export const SAMPLES: Record<RootMediaType, Sample[]> = {
	tv: [
		{
			label: 'With an episode title',
			data: {
				show_title: 'Breaking Bad',
				year: 2008,
				season: 2,
				episode: 5,
				episode_title: 'Breakage',
				ext: 'mkv'
			}
		},
		{
			label: 'Without one',
			data: { show_title: 'Lost', year: 2004, season: 1, episode: 3, ext: 'mkv' }
		}
	],
	movie: [{ label: 'Example', data: { title: 'Inception', year: 2010, ext: 'mp4' } }],
	book: [
		{
			label: 'In a series',
			data: {
				author: 'Brandon Sanderson',
				title: 'The Way of Kings',
				series: 'Stormlight Archive',
				series_index: 1,
				year: 2010,
				ext: 'epub'
			}
		},
		{
			label: 'On its own',
			data: { author: 'Andy Weir', title: 'Project Hail Mary', year: 2021, ext: 'epub' }
		}
	],
	audiobook: [
		{
			label: 'In a series',
			data: {
				author: 'Brandon Sanderson',
				title: 'The Way of Kings',
				series: 'Stormlight Archive',
				series_index: 1,
				year: 2010,
				track: 1,
				ext: 'm4b'
			}
		},
		{
			label: 'On its own',
			data: { author: 'Andy Weir', title: 'Project Hail Mary', year: 2021, track: 1, ext: 'm4b' }
		}
	],
	sport: [
		{
			label: 'With an event name',
			data: {
				show_title: 'Premier League',
				season: 2024,
				round: 12,
				episode: 12,
				episode_title: 'Arsenal vs Chelsea',
				ext: 'mkv'
			}
		},
		{
			label: 'Without one',
			data: { show_title: 'Formula 1', season: 2024, round: 5, episode: 5, ext: 'mkv' }
		}
	]
};

const PLACEHOLDER = /\{([^}]*)\}/g;

export function renderTemplate(template: string, data: Record<string, string | number>): string {
	return template.replace(PLACEHOLDER, (whole, inner: string) => {
		const [field, spec] = inner.split(/:(.*)/s);
		const v = data[field];
		if (v === undefined) return whole;
		if (spec?.startsWith('0')) {
			if (typeof v !== 'number') return whole;
			return String(v).padStart(parseInt(spec.slice(1), 10) || 0, '0');
		}
		return String(v);
	});
}

function stripUnresolved(seg: string): string {
	let s = seg
		.replace(PLACEHOLDER, '')
		.replace(/ {2}/g, ' ')
		.replace(/ \(\)/g, '')
		.replace(/ \[\]/g, '')
		.trim();
	while (s.startsWith(' - ')) s = s.slice(3);
	while (s.startsWith('- ')) s = s.slice(2);
	while (s.endsWith(' -')) s = s.slice(0, -2);
	s = s.replace(/ - \./g, '.').replace(/ \./g, '.').replace(/\.+$/, '');
	return s.trim();
}

function sanitize(seg: string): string {
	return seg
		.replace(/:/g, ' -')
		.replace(/\|/g, '-')
		.replace(/[?*"<>]/g, '')
		.trim();
}

/** Folder and file names the server would produce for this sample. */
export function previewSegments(template: string, data: Record<string, string | number>): string[] {
	return renderTemplate(template, data)
		.split('/')
		.map((seg) => (/\{[^}]*\}/.test(seg) ? stripUnresolved(seg) : seg))
		.filter((seg) => seg !== '')
		.map(sanitize);
}

/** Placeholders the server won't fill for this media type. */
export function unknownTokens(template: string, type: RootMediaType): string[] {
	const known = new Set(TOKENS[type].map((t) => t.name));
	if (type === 'audiobook') known.add('track_number');
	const out: string[] = [];
	for (const m of template.matchAll(PLACEHOLDER)) {
		const field = m[1].split(':')[0];
		if (!known.has(field) && !out.includes(field)) out.push(field);
	}
	return out;
}

/** The template in effect: the folder's own, or the server default. */
export function effectiveTemplate(saved: string | null, type: RootMediaType): string {
	return saved?.trim() ? saved : DEFAULT_TEMPLATE[type];
}

// The update route reads a JSON null as "leave unchanged" (Option<Option<String>>
// without double-option handling), so "back to default" saves the default text.
export function templateToSave(text: string, type: RootMediaType): string {
	return text.trim() || DEFAULT_TEMPLATE[type];
}

export function insertAt(text: string, at: number, token: string): { text: string; caret: number } {
	const i = Math.max(0, Math.min(at, text.length));
	return { text: text.slice(0, i) + token + text.slice(i), caret: i + token.length };
}
