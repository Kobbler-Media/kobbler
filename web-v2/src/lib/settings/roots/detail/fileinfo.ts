import type { MediaRootFile } from '#lib/api/types.js';
import { formatBytes } from '#lib/media/format.js';
import { statusLabel } from './labels.js';

export type InfoRow = [label: string, value: string];

type FieldDef = [key: string, label: string];

const BOOK: FieldDef[] = [
	['source', 'Read from'],
	['title', 'Title'],
	['authors', 'Authors'],
	['isbn', 'ISBN'],
	['series', 'Series'],
	['series_name', 'Series'],
	['series_index', 'Number in series'],
	['publisher', 'Publisher'],
	['language', 'Language'],
	['description', 'Description']
];
const TV: FieldDef[] = [
	['show_name', 'Show'],
	['show_year', 'Year'],
	['season', 'Season'],
	['episode', 'Episode'],
	['episodes', 'Episodes'],
	['episode_title', 'Episode title'],
	['resolution', 'Quality']
];
const MOVIE: FieldDef[] = [
	['movie_title', 'Title'],
	['movie_year', 'Year'],
	['resolution', 'Quality']
];

function fieldsFor(type: unknown): FieldDef[] {
	if (type === 'book' || type === 'audiobook') return BOOK;
	if (type === 'tv' || type === 'sport') return TV;
	if (type === 'movie') return MOVIE;
	return [];
}

function text(v: unknown): string {
	if (v == null || v === '') return '';
	if (Array.isArray(v)) return v.map(text).filter(Boolean).join(', ');
	if (typeof v === 'object') return JSON.stringify(v);
	return String(v);
}

const ENTITY_LABEL: Record<string, string> = {
	movie: 'Movie',
	tv_episode: 'TV episode',
	book: 'Book'
};

export function fileRows(f: MediaRootFile): InfoRow[] {
	return [
		['Location', f.file_path],
		['Size', f.file_size != null ? formatBytes(f.file_size) : 'Unknown'],
		['Status', statusLabel(f.match_status)],
		['On disk', f.available ? 'Yes' : 'No, it was not found at the last scan'],
		...(f.entity_type
			? ([['Matched to', ENTITY_LABEL[f.entity_type] ?? f.entity_type]] as InfoRow[])
			: [])
	];
}

/** What the scanner read from the name and embedded tags. */
export function readRows(f: MediaRootFile): InfoRow[] {
	const i = f.interpretation;
	if (!i) return [];
	const rows: InfoRow[] = [];
	const seen = new Set<string>();
	for (const [key, label] of fieldsFor(i.media_type)) {
		const v = text(i[key]);
		if (!v || seen.has(label + v)) continue;
		seen.add(label + v);
		rows.push([label, v]);
	}
	return rows;
}

export function readNotes(f: MediaRootFile): string[] {
	const i = f.interpretation ?? {};
	const notes: string[] = [];
	if (i.is_title_conflict) {
		const parts = [
			text(i.probe_title) && `the file says "${text(i.probe_title)}"`,
			text(i.interpret_title) && `its name says "${text(i.interpret_title)}"`
		].filter(Boolean);
		notes.push(
			`The title inside the file and the file name disagree${parts.length ? `: ${parts.join(', ')}` : ''}.`
		);
	}
	if (i.is_generic_filename)
		notes.push('The file name says little, so the title came from the folder name.');
	return notes;
}

export function externalIds(f: MediaRootFile): InfoRow[] {
	const ids = f.interpretation?.sidecar_ids;
	if (!ids || typeof ids !== 'object') return [];
	return Object.entries(ids as Record<string, unknown>)
		.filter(([, v]) => v != null && v !== '')
		.map(([k, v]) => [k.replace(/_id$/, '').toUpperCase(), text(v)]);
}

export function sidecarRows(f: MediaRootFile): InfoRow[] {
	const s = f.sidecar_metadata;
	if (!s || typeof s !== 'object') return [];
	return Object.entries(s)
		.filter(([, v]) => v != null && v !== '')
		.map(([k, v]) => {
			const label = k.replace(/_/g, ' ');
			return [label.charAt(0).toUpperCase() + label.slice(1), text(v)];
		});
}
