import type { RootMediaType } from '../detail/labels.js';

/** Why a name gave no title. */
export type Nameless = 'random' | 'camera' | 'numbered' | 'plain';

/** What a file's name and folders say it is, read here because files the scan could not place carry no match. */
export interface Guess {
	title: string | null;
	year: number | null;
	season: number | null;
	episodes: number[];
	/** Where the title was read. */
	from: 'name' | 'folder' | null;
	nameless: Nameless | null;
	resolution: string;
}

const GENERIC_FOLDER =
	/^(?:downloads?|incoming|incomplete|completed?|torrents?|usenet|nzb|tv|tv ?shows?|shows?|series|movies?|films?|videos?|media|misc|unsorted|to ?sort|sort|new|old|other|stuff|dump|backups?(?: \d+)?|archive|temp|tmp|new folder(?: \(?\d+\)?)?|home movies|camera roll|dcim|data|rips?|library|kids|disc ?\d+|cd ?\d+|dvd ?\d*|video_ts|bdmv|stream|[a-z0-9])$/i;
const SEASON_FOLDER = /^(?:season|series|s)[ ._-]*((?:19|20)\d{2}|\d{1,2})$/i;
const SPECIALS_FOLDER = /^(?:specials?|extras?)$/i;

const CAMERA =
	/^(?:vid|img|dsc[nf]?|mvi|mov|pxl|gopr|gh\d\d|gx\d\d|p\d{2}|wp|screen ?recording|whatsapp video)[ _-]?\d{3,}/i;
const DATE_NAME =
	/^(?:19|20)\d{2}[-_. ]?(?:0[1-9]|1[0-2])[-_. ]?(?:0[1-9]|[12]\d|3[01])(?:[-_ T.]\d{2}[-_.]?\d{2}[-_.]?\d{2})?\b/;
const JUNK =
	/\b(?:2160p|1080[pi]|720p|576p|480p|4k|uhd|hdr10?|dv|blu-?ray|bdrip|brrip|web-?dl|web-?rip|hdtv|pdtv|dvd-?rip|dvdscr|dvd[59]?|xvid|divx|x26[45]|h ?26[45]|hevc|avc|av1|aac|ac3|dts|remux|proper|repack|extended|unrated|remastered|internal|multi|10bit|complete)\b/i;
const RESOLUTION = /\b(2160p|1440p|1080[pi]|720p|576p|480p|4k|uhd)\b/i;

/** Ordered strictest first. Each names its season and episode groups. */
const EPISODE: RegExp[] = [
	/(?:^|[^a-z0-9])s(?<s>(?:19|20)\d{2}|\d{1,2})[ ._-]*e(?<e>\d{1,3})(?<more>(?:[ ._-]*(?:e|-e?)\d{1,3}(?!\d|p))*)/i,
	/(?:^|[^a-z0-9])(?:season|series)[ ._-]*(?<s>(?:19|20)\d{2}|\d{1,2})[ ._,-]*(?:episode|ep)[ ._-]*(?<e>\d{1,3})/i,
	/(?:^|[^a-z0-9])(?<s>\d{1,2})x(?<e>\d{2,3})(?<more>(?:-\d{1,2}x?\d{2,3})*)(?!\d)/i,
	/(?:^|[^a-z0-9])(?:episode|epi|ep|e)[ ._-]*(?<e>\d{1,3})(?!\d)/i
];
/** "peep show 501": only after a title, and never a year or a resolution. */
const THREE_DIGITS = /(?<=[a-z][ ._-]+)(?<s>[1-9])(?<e>\d{2})(?=$|[ ._-])/i;
/** "Show - 07": how anime is numbered. */
const DASH_NUMBER = /(?<=[a-z0-9)!?] - )(?<e>\d{1,3})(?=$|[ ([])/i;

const spaced = (s: string) => s.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
const trimEnds = (s: string) => s.replace(/^[\s\-–,([]+|[\s\-–,([]+$/g, '').trim();

export function normTitle(t: string): string {
	return t
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[\u0300-\u036f'’]/g, '')
		.replace(/&/g, ' and ')
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean)
		.filter((w, i, all) => !(i === 0 && all.length > 1 && /^(?:the|a|an)$/.test(w)))
		.join(' ');
}

export function stem(fileName: string): string {
	return fileName.replace(/\.[a-z0-9]{2,4}$/i, '');
}

export function isRandomName(s: string): boolean {
	const hex = s.replace(/[{}()-]/g, '');
	if (/^[0-9a-f]{8,}$/i.test(hex) && /\d/.test(hex)) return true;
	if (!/^[a-z0-9]{10,}$/i.test(s)) return false;
	const switches = (s.match(/[a-z]\d|\d[a-z]/gi) ?? []).length;
	return switches >= 4;
}

/** "Alien (1979)" or "alien 1979 1080p": the title, and the year when one is given. */
function titleAndYear(raw: string): { title: string | null; year: number | null } {
	let t = spaced(raw.replace(/^\[[^\]]*\]\s*/, ''));
	let year: number | null = null;
	const years = [...t.matchAll(/(?:^|[\s([])((?:19|20)\d{2})(?=$|[\s)\]])/g)];
	// A title can be a year ("1917 2019"), so the last one after some text counts.
	const y = years.filter((m) => trimEnds(t.slice(0, m.index)) !== '').pop();
	if (y) {
		year = Number(y[1]);
		t = t.slice(0, y.index);
	}
	const junk = JUNK.exec(t);
	if (junk) t = t.slice(0, junk.index);
	const title = trimEnds(t);
	return { title: title && /[\p{L}\p{N}]/u.test(title) ? title : null, year };
}

const upper = (t: string) =>
	t === t.toLowerCase() ? t.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) : t;

function readEpisode(
	base: string
): { at: number; season: number | null; episodes: number[] } | null {
	for (const re of EPISODE) {
		const m = re.exec(base);
		if (!m?.groups) continue;
		const first = Number(m.groups.e);
		const rest = [...(m.groups.more ?? '').matchAll(/\d+x(\d+)|(\d+)/g)].map((x) =>
			Number(x[1] ?? x[2])
		);
		const last = rest.length ? rest[rest.length - 1] : first;
		const episodes =
			last > first && last - first < 10
				? Array.from({ length: last - first + 1 }, (_, i) => first + i)
				: [first];
		return { at: m.index, season: m.groups.s ? Number(m.groups.s) : null, episodes };
	}
	const spacedBase = spaced(base);
	const dash = DASH_NUMBER.exec(spacedBase);
	if (dash?.groups) return { at: dash.index, season: null, episodes: [Number(dash.groups.e)] };
	const three = THREE_DIGITS.exec(base);
	if (three?.groups && !/^(?:480|576|720)$/.test(three[0]))
		return { at: three.index, season: Number(three.groups.s), episodes: [Number(three.groups.e)] };
	return null;
}

/** The nearest folder whose name could be a title. */
function folderTitle(folders: string[]): { title: string | null; year: number | null } {
	for (const f of [...folders].reverse()) {
		const name = spaced(f);
		if (SEASON_FOLDER.test(name) || SPECIALS_FOLDER.test(name)) continue;
		if (GENERIC_FOLDER.test(name) || isRandomName(f)) continue;
		const cut = name.replace(/[\s-]+(?:season|series|s)[ ]?(?:(?:19|20)\d{2}|\d{1,2})\b.*$/i, '');
		const r = titleAndYear(cut);
		if (r.title) return r;
	}
	return { title: null, year: null };
}

function folderSeason(folders: string[]): number | null {
	for (const f of [...folders].reverse()) {
		if (SPECIALS_FOLDER.test(f.trim())) return 0;
		const m = /(?:^|[\s._-])(?:season|series|s)[ ._-]*((?:19|20)\d{2}|\d{1,2})$/i.exec(f.trim());
		if (m) return Number(m[1]);
	}
	return null;
}

const COUNTER_WORDS = new Set(
	'disc disk title track t cd dvd vts video file part copy of ep episode e s season'.split(' ')
);

function namelessKind(base: string): Nameless | null {
	if (CAMERA.test(base) || DATE_NAME.test(base)) return 'camera';
	if (isRandomName(base)) return 'random';
	const words = base.toLowerCase().match(/[^\s\d._()-]+/g) ?? [];
	return words.every((w) => COUNTER_WORDS.has(w)) ? 'numbered' : null;
}

const NOTHING_NAME =
	/^(?:new recording|recording|untitled|video|movie|film|sample|asdf+|qwerty|final|test|output|export)\b/i;

export function guessFile(relPath: string, type: RootMediaType): Guess {
	const parts = relPath.split('/');
	const fileName = parts.pop() ?? '';
	const base = stem(fileName);
	const res = RESOLUTION.exec(spaced(base))?.[1].toLowerCase() ?? '';
	const out: Guess = {
		title: null,
		year: null,
		season: null,
		episodes: [],
		from: null,
		nameless: null,
		resolution: res === '2160p' || res === 'uhd' ? '4K' : res === '4k' ? '4K' : res
	};
	const fromFolder = folderTitle(parts);
	const take = (t: { title: string | null; year: number | null }, from: 'name' | 'folder') => {
		if (!t.title) return false;
		out.title = upper(t.title);
		out.year = t.year;
		out.from = from;
		return true;
	};
	const kind = namelessKind(base);
	if (type === 'tv' || type === 'sport') {
		const ep = kind === 'camera' || kind === 'random' ? null : readEpisode(base);
		if (ep) {
			out.episodes = ep.episodes;
			out.season = ep.season ?? folderSeason(parts);
			const before = base.slice(0, ep.at).replace(/^copy of\s*/i, '');
			if (!take(titleAndYear(before), 'name')) take(fromFolder, 'folder');
		} else take(fromFolder, 'folder');
	} else {
		const named =
			kind || NOTHING_NAME.test(base) ? { title: null, year: null } : titleAndYear(base);
		if (!take(named, 'name') || (out.year == null && fromFolder.year != null))
			take(fromFolder, 'folder');
	}
	if (
		out.title &&
		out.year == null &&
		fromFolder.title &&
		normTitle(fromFolder.title) === normTitle(out.title)
	)
		out.year = fromFolder.year;
	if (!out.title) out.nameless = kind ?? 'plain';
	return out;
}

/** Names alike but for their numbers share a shape: "VID_20190108.mp4" and "VID_20200201.mp4". */
export function nameShape(fileName: string): string {
	const base = stem(fileName);
	const kind = namelessKind(base);
	if (kind === 'random') return 'random';
	return spaced(base.toLowerCase()).replace(/\d+/g, '#');
}
