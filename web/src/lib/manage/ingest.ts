import type { Book, IngestQueueGroup } from '#lib/api/types.js';
import type { MetadataResult } from '#lib/api/library.js';
import type { ApplyIngestMetadata } from '#lib/api/ops.js';
import type { Tone } from '@koblibs/ui';

const LABEL: Record<string, string> = {
	pending: 'To review',
	extracting: 'Reading file',
	converting: 'Converting',
	error: 'Failed',
	rejected: 'Rejected',
	approved: 'Approved'
};

export function ingestPill(status: string | null | undefined): { label: string; tone: Tone } {
	const s = status ?? 'pending';
	const tone: Tone =
		s === 'pending'
			? 'want'
			: s === 'error'
				? 'bad'
				: s === 'approved'
					? 'ok'
					: s === 'rejected'
						? 'quiet'
						: 'busy';
	return { label: LABEL[s] ?? s, tone };
}

export function primary(g: IngestQueueGroup): Book {
	return g.items.find((i) => i.id === g.primary_item_id) ?? g.items[0];
}

export function displayTitle(b: Book): string {
	return b.title?.trim() || b.ingest_info?.file_name || 'Untitled';
}

export function byline(b: Book): string {
	const authors = (
		b.authors?.length
			? b.authors.map((a) => a.name)
			: (b.ingest_info?.pending_authors ?? []).map((a) => a.name)
	).join(', ');
	const series = b.series_name ?? b.ingest_info?.pending_series?.name;
	const idx = b.series_index ?? b.ingest_info?.pending_series_index;
	return [authors, series ? `${series}${idx != null ? ` #${idx}` : ''}` : '']
		.filter(Boolean)
		.join(' · ');
}

/** The body apply-metadata takes, from a provider search result. */
/** One approve call per item; unlike batch reject there is no batch endpoint, so
 *  a failure is recorded and the rest still go through. */
export async function approveEach(
	ids: string[],
	approve: (id: string) => Promise<unknown>
): Promise<{ added: number; failed: string[] }> {
	const failed: string[] = [];
	for (const id of ids) {
		try {
			await approve(id);
		} catch {
			failed.push(id);
		}
	}
	return { added: ids.length - failed.length, failed };
}

export function applyPayload(r: MetadataResult): ApplyIngestMetadata {
	return {
		title: r.title,
		authors: r.authors_with_ids?.length
			? r.authors_with_ids.map((a) => ({
					name: a.name,
					...(a.provider_id && r.provider === 'hardcover' ? { hardcover_id: a.provider_id } : {})
				}))
			: r.authors.map((name) => ({ name })),
		isbn: r.isbn,
		description: r.description,
		cover_url: r.cover_url,
		provider: r.provider,
		external_id: r.external_id,
		series: r.series,
		series_hardcover_id: r.series_provider_id,
		series_index: r.series_index,
		page_count: r.page_count,
		subjects: r.subjects,
		rating: r.rating,
		rating_count: r.rating_count
	};
}

export function splitAuthors(text: string): { name: string }[] {
	return text
		.split(/[,;&]/)
		.map((s) => s.trim())
		.filter(Boolean)
		.map((name) => ({ name }));
}
