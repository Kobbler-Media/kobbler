import type { IdentifyKind, IdentifyResult, IdentifySource } from '#lib/api/identify.js';
import type { ManualCandidate } from '#lib/api/media-roots.js';

export function resultKey(r: IdentifyResult): string {
	const s = r.sources[0];
	return `${r.kind}:${s?.provider}:${s?.provider_id}`;
}

export const KIND_LABEL: Record<IdentifyKind, string> = {
	movie: 'Movie',
	tv: 'TV show',
	book: 'Book',
	audiobook: 'Audiobook',
	league: 'League'
};

/** Which results are picked, and which of each picked result's sources the person unticked. */
export interface PickState {
	picks: string[];
	dropped: Record<string, string[]>;
	/** Provider whose title, summary and art the title takes. */
	detailsFrom: string | null;
}

export interface LinkedSource extends IdentifySource {
	kind: IdentifyKind;
	byline: string | null;
	authors: string[];
	narrator: string | null;
}

export interface Selection {
	kind: IdentifyKind;
	/** The source the title, summary and art come from. */
	primary: LinkedSource;
	sources: LinkedSource[];
	/** Every provider id of every kept source, plus ISBN, ASIN and IMDb ids the picks share. */
	identifiers: Record<string, string>;
	/** The picks look like different titles. */
	clash: boolean;
	/** A book and its recording linked as one title. */
	bookAndRecording: boolean;
	/** Already in the library, when one of the picks is. */
	libraryId: string | null;
}

function norm(t: string): string {
	return t
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean)
		.filter((w, i, all) => !(i === 0 && all.length > 1 && (w === 'the' || w === 'a' || w === 'an')))
		.join(' ');
}

export function picked(results: IdentifyResult[], s: PickState): IdentifyResult[] {
	return s.picks
		.map((k) => results.find((r) => resultKey(r) === k))
		.filter((r): r is IdentifyResult => !!r);
}

export function keptSources(r: IdentifyResult, s: PickState): IdentifySource[] {
	const dropped = s.dropped[resultKey(r)] ?? [];
	return r.sources.filter((src) => !dropped.includes(src.provider));
}

export function selection(results: IdentifyResult[], s: PickState): Selection | null {
	const rs = picked(results, s);
	const sources: LinkedSource[] = [];
	const ids: Record<string, string> = {};
	for (const r of rs) {
		const kept = keptSources(r, s);
		const keptProviders = new Set(kept.map((k) => k.provider));
		for (const [k, v] of Object.entries(r.identifiers)) {
			const owner = r.sources.find((src) => `${src.provider}_id` === k);
			if (owner && !keptProviders.has(owner.provider)) continue;
			if (!(k in ids)) ids[k] = v;
		}
		for (const src of kept) {
			if (sources.some((x) => x.provider === src.provider && x.provider_id === src.provider_id))
				continue;
			sources.push({
				...src,
				kind: r.kind,
				byline: r.byline,
				authors: r.authors ?? [],
				narrator: r.narrator
			});
			ids[`${src.provider}_id`] ??= src.provider_id;
		}
	}
	if (!sources.length) return null;
	const primary = sources.find((x) => x.provider === s.detailsFrom) ?? sources[0];
	const kinds = new Set(rs.map((r) => r.kind));
	const books = [...kinds].every((k) => k === 'book' || k === 'audiobook');
	const years = rs.map((r) => r.year).filter((y): y is number => y != null);
	const yearsApart = years.length > 1 && Math.max(...years) - Math.min(...years) > 1;
	const titlesApart = new Set(rs.map((r) => norm(r.title))).size > 1;
	const clash = books ? titlesApart || yearsApart : kinds.size > 1 || yearsApart;
	return {
		kind: primary.kind,
		primary,
		sources,
		identifiers: ids,
		clash,
		bookAndRecording: kinds.has('book') && kinds.has('audiobook'),
		libraryId: rs.find((r) => r.library_id)?.library_id ?? null
	};
}

export function toggle(s: PickState, key: string): PickState {
	const on = s.picks.includes(key);
	return { ...s, picks: on ? s.picks.filter((k) => k !== key) : [...s.picks, key] };
}

/** Untick or tick one provider of a picked result. The last kept source stays. */
export function flipSource(s: PickState, r: IdentifyResult, provider: string): PickState {
	const key = resultKey(r);
	if (!s.picks.includes(key)) return s;
	const dropped = s.dropped[key] ?? [];
	const next = dropped.includes(provider)
		? dropped.filter((p) => p !== provider)
		: [...dropped, provider];
	if (next.length >= r.sources.length) return s;
	return { ...s, dropped: { ...s.dropped, [key]: next } };
}

export function sourceList(names: string[]): string {
	if (names.length < 2) return names[0] ?? '';
	return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The match a media folder file takes: the details source's own id, every other source's ids alongside. */
export function manualCandidate(s: Selection): ManualCandidate {
	const identifiers = { ...s.identifiers };
	delete identifiers[`${s.primary.provider}_id`];
	const books = s.kind === 'book' || s.kind === 'audiobook';
	return {
		provider: s.primary.provider,
		provider_id: s.primary.provider_id,
		title: s.primary.title,
		year: s.primary.year,
		identifiers,
		...(books
			? { cover_url: s.primary.art, authors: s.primary.authors }
			: { poster_url: s.primary.art })
	};
}
