import type { KobloadQualityProfile, MediaRoot } from '#lib/api/index.js';

export type VideoKind = Extract<MediaRoot['media_type'], 'movie' | 'tv' | 'sport'>;

/** Kobload files sport under TV. */
export const profilesFor = (all: KobloadQualityProfile[], kind: VideoKind) =>
	all.filter((p) => p.media_kind === (kind === 'movie' ? 'movie' : 'tv'));

/** A folder that was turned off is offered only to the title already set to it. */
export const rootsFor = (all: MediaRoot[], kind: VideoKind, current: string | null) =>
	all.filter((r) => r.media_type === kind && (r.enabled || r.id === current));
