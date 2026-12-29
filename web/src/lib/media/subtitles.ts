import type { SubtitleSearchResult } from '#lib/api/types.js';
import { joinMeta } from './format.js';

const names = new Intl.DisplayNames(['en'], { type: 'language' });

export function languageName(code: string): string {
	try {
		return names.of(code) ?? code;
	} catch {
		return code;
	}
}

/** In the order the languages were asked for, the most downloaded first within each. */
export function rankSubtitles(
	results: SubtitleSearchResult[],
	asked: string[]
): SubtitleSearchResult[] {
	const place = (r: SubtitleSearchResult) => {
		const code = r.language.toLowerCase();
		const at = asked.findIndex((a) => [code, code.split('-')[0]].includes(a.toLowerCase()));
		return at < 0 ? asked.length : at;
	};
	return results.toSorted(
		(a, b) => place(a) - place(b) || (b.download_count ?? 0) - (a.download_count ?? 0)
	);
}

export function subtitleMeta(r: SubtitleSearchResult): string {
	const n = r.download_count;
	return joinMeta(
		r.format.toUpperCase(),
		r.provider,
		r.is_forced && 'forced',
		r.is_hearing_impaired && 'SDH',
		r.rating ? `rated ${r.rating.toFixed(1)}` : null,
		n ? `${n.toLocaleString('en-GB')} download${n === 1 ? '' : 's'}` : null
	);
}
