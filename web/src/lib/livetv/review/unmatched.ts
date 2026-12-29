import { getIptvChannel, getIptvUnmatched } from '#lib/api/iptv.js';
import { maybe } from '#lib/api/load.js';
import type { IptvUnmatchedSource } from '#lib/api/types.js';
import { joinMeta } from '#lib/media/format.js';

export const UNMATCHED_PAGE = 20;

export interface UnmatchedPage {
	items: IptvUnmatchedSource[];
	total: number;
	/** Names of the suggested channels, by id. */
	suggested: Record<string, string>;
}

export async function loadUnmatched(): Promise<UnmatchedPage> {
	const page = await getIptvUnmatched(UNMATCHED_PAGE, 0);
	const ids = [
		...new Set(page.items.map((s) => s.suggested_channel_id).filter((id): id is string => !!id))
	];
	const names = await Promise.all(
		ids.map(async (id) => [id, (await maybe(getIptvChannel(id)))?.name] as const)
	);
	return {
		...page,
		suggested: Object.fromEntries(names.filter((n): n is readonly [string, string] => !!n[1]))
	};
}

/** How sure the matcher was, in words; null without a suggestion. */
export function matchLabel(confidence: number | null): string | null {
	if (confidence === null) return null;
	if (confidence >= 0.9) return 'Close match';
	if (confidence >= 0.6) return 'Likely match';
	return 'Possible match';
}

export function streamMeta(s: IptvUnmatchedSource, providerName: string | undefined): string {
	return joinMeta(
		providerName,
		s.remote_category_name,
		s.language?.toUpperCase(),
		s.stream_type === 'live' ? null : s.stream_type
	);
}
