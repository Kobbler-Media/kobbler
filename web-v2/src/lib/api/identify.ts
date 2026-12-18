// Identify: one search across every metadata provider, the same title from
// several providers folded into one result.

import { buildQueryString, request } from './client.js';

export type IdentifyDomain = 'video' | 'books';
export type IdentifyKind = 'movie' | 'tv' | 'book' | 'audiobook';

export interface IdentifyProvider {
  id: string;
  label: string;
}

export interface IdentifySource {
  provider: string;
  provider_id: string;
  title: string;
  year: number | null;
  description: string | null;
  art: string | null;
}

export interface IdentifyResult {
  kind: IdentifyKind;
  title: string;
  year: number | null;
  description: string | null;
  art: string | null;
  byline: string | null;
  authors?: string[];
  narrator: string | null;
  duration_seconds: number | null;
  page_count: number | null;
  identifiers: Record<string, string>;
  sources: IdentifySource[];
  /** Another result has the same title: maybe the same thing listed apart. */
  related: boolean;
  library_id: string | null;
}

export interface IdentifySearch {
  providers: IdentifyProvider[];
  results: IdentifyResult[];
}

export async function identifySearch(params: {
  q: string;
  domain: IdentifyDomain;
  type?: IdentifyKind;
  year?: number;
  sources?: string[];
}): Promise<IdentifySearch> {
  const qs = buildQueryString({
    q: params.q,
    domain: params.domain,
    type: params.type,
    year: params.year,
    sources: params.sources?.length ? params.sources.join(',') : undefined
  });
  return request(`/api/v1/admin/identify/search${qs}`);
}
