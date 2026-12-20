// Video Metadata Providers
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, dedup, request } from './client.js';
import type {
	SubtitleProvider,
	SubtitleSearchResult,
	TracksResponse,
	VideoMetadataProvider,
	VideoTitleDetails
} from './types.js';

export async function getVideoMetadataProviders(): Promise<VideoMetadataProvider[]> {
	return request('/api/v1/admin/video-metadata/providers');
}

export async function getVideoMovieDetails(
	providerId: string,
	provider: string
): Promise<VideoTitleDetails> {
	return request(
		`/api/v1/admin/video-metadata/movies/${encodeURIComponent(providerId)}${buildQueryString({ provider })}`
	);
}

export async function getVideoTvDetails(
	providerId: string,
	provider: string
): Promise<VideoTitleDetails> {
	return request(
		`/api/v1/admin/video-metadata/tv/${encodeURIComponent(providerId)}${buildQueryString({ provider })}`
	);
}

export interface ProviderEpisode {
	episode_number: number;
	title: string | null;
	air_date: string | null;
	runtime: number | null;
	still_url: string | null;
	description: string | null;
}

export async function getVideoTvSeason(
	providerId: string,
	season: number,
	provider: string
): Promise<{ episodes: ProviderEpisode[] }> {
	return request(
		`/api/v1/admin/video-metadata/tv/${encodeURIComponent(providerId)}/season/${season}${buildQueryString({ provider })}`
	);
}

export async function updateVideoMetadataProvider(
	id: string,
	data: {
		enabled?: boolean;
		priority?: number;
		config?: Record<string, unknown>;
	}
): Promise<void> {
	return request(`/api/v1/admin/video-metadata/providers/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(data)
	});
}

export async function getSubtitleProviders(): Promise<SubtitleProvider[]> {
	return request('/api/v1/admin/subtitle-providers');
}

export async function updateSubtitleProvider(
	id: string,
	data: {
		enabled?: boolean;
		priority?: number;
		config?: Record<string, unknown>;
	}
): Promise<void> {
	return request(`/api/v1/admin/subtitle-providers/${id}`, {
		method: 'PATCH',
		body: JSON.stringify(data)
	});
}

export async function searchMovieSubtitles(
	movieId: string,
	data: { languages: string[]; forced_only?: boolean }
): Promise<SubtitleSearchResult[]> {
	return request(`/api/v1/admin/movies/${movieId}/subtitles/search`, {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export async function searchEpisodeSubtitles(
	episodeId: string,
	data: { languages: string[]; forced_only?: boolean }
): Promise<SubtitleSearchResult[]> {
	return request(`/api/v1/admin/tv/episodes/${episodeId}/subtitles/search`, {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export async function downloadSubtitle(data: {
	provider: string;
	subtitle_id: string;
	movie_file_id?: string;
	episode_file_id?: string;
	language?: string;
	is_forced?: boolean;
	is_hearing_impaired?: boolean;
}): Promise<{ id: string; file_path: string }> {
	return request('/api/v1/admin/subtitles/download', {
		method: 'POST',
		body: JSON.stringify(data)
	});
}

export async function getMovieTracks(movieId: string): Promise<TracksResponse> {
	return dedup(`movieTracks:${movieId}`, () => request(`/api/v1/admin/movies/${movieId}/tracks`));
}

export async function getEpisodeTracks(episodeId: string): Promise<TracksResponse> {
	return dedup(`episodeTracks:${episodeId}`, () =>
		request(`/api/v1/admin/tv/episodes/${episodeId}/tracks`)
	);
}

// Movies
