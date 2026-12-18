// System Config · Metadata Providers · Sync Provider Settings
// Ported from the old web's src/lib/api/client.ts.

import { ApiError, apiFetch, request } from './client.js';
import type { MigrationService } from './types.js';

export interface SystemConfig {
  public_url: string | null;
  public_proxy_url: string;
  kobo_storeapi_base_url: string;
  kobo_mode: 'merge' | 'passthrough' | 'local';
  proxy_logging_enabled: boolean;
  proxy_log_retention_days: number;
  blob_capture_enabled: boolean;
  rewrite_kobo_urls: boolean;
  kobo_sync_batch_size: number;
  default_entitlement_mode: string;
  activity_limit: number;
  default_page_size: number;
  max_page_size: number;
  watcher_enabled: boolean;
  watcher_scan_interval_seconds: number;
  media_root_scan_interval_seconds: number;
  metadata_providers_enabled: boolean;
  book_title_suggestions_enabled: boolean;
  metadata_cache_days: number;
  wanted_default_provider: string | null;
  wanted_min_score: number | null;
  kobload_base_url: string | null;
  kobload_api_key: string | null;
  kobload_ingest_url: string | null;
  kobload_communication_mode: string | null;
  meili_url: string | null;
  meili_master_key: string | null;
  semantic_search_enabled: boolean;
  semantic_search_ratio: number;
  koblem_service_url: string | null;
  koblem_api_key: string | null;
  /** Server-side opt-in (KOBLEM_UI_ENABLED env var), not a stored setting — read-only here. */
  koblem_ui_enabled: boolean;
  chat_enabled: boolean;
  chat_llm_provider: string | null;
  chat_llm_base_url: string | null;
  chat_llm_api_key: string | null;
  chat_llm_model: string | null;
  chat_llm_thinking: string | null;
  ebook_convert_path: string | null;
  ebook_meta_path: string | null;
  sonarr_url: string | null;
  sonarr_api_key: string | null;
  radarr_url: string | null;
  radarr_api_key: string | null;
  video_storage_root: string | null;
  transcode_cache_dir: string | null;
  cache_dir: string | null;
  transcript_mode: string;
  stt_service_url: string | null;
  job_concurrency: Record<string, number> | null;
  tts_enabled: boolean;
  tts_service_url: string | null;
  tts_service_type: string;
  tts_default_voice: string | null;
  tts_default_temperature: number | null;
  enrichment_enabled: boolean;
  hw_encoder: string | null;
  gpu_preempt_tts: boolean;
  /// When true, kobbler routes vision/TTS/STT through koblem's priority GPU lock.
  /// When false, kobbler's local GpuLock handles gating (standalone mode).
  route_gpu_via_koblem: boolean;
  skip_detect_mode: string;
  /// Image embedding server (EmbeddingGemma-2), or koblem; also serves text when
  /// `text_embedding_service_url` is unset.
  vision_service_url: string | null;
  text_embedding_service_url: string | null;
  iptv_language_filter: string[];
  iptv_auto_create_channels: boolean;
  iptv_health_check_enabled: boolean;
  debrid_cache_dir: string | null;
  debrid_cache_ttl_secs: number;
  debrid_cache_max_bytes: number;
  preferred_audio_language: string;
  preferred_subtitle_language: string;
  mkv_cue_trim_enabled: boolean;
  discover_region: string;
  discover_streaming_services: Array<{ id: number; name: string }>;
  cast_receiver_app_id: string | null;
  livetv_guide_source: string;
  livetv_buffer_policy: string;
  livetv_buffer_cap_hours: number;
  livetv_buffer_thumbnails: boolean;
  livetv_clash_policy: string;
  livetv_ad_posture: string;
  livetv_ad_disable_genres: string[];
  livetv_ad_train_from_corrections: boolean;
  livetv_recording_path: string | null;
  livetv_deinterlace_web: boolean;
  livetv_transcode_height: number;
}

export interface SystemConfigUpdate {
  public_url?: string;
  public_proxy_url?: string;
  kobo_storeapi_base_url?: string;
  kobo_mode?: string;
  proxy_logging_enabled?: boolean;
  proxy_log_retention_days?: number;
  blob_capture_enabled?: boolean;
  rewrite_kobo_urls?: boolean;
  kobo_sync_batch_size?: number;
  default_entitlement_mode?: string;
  activity_limit?: number;
  default_page_size?: number;
  max_page_size?: number;
  watcher_enabled?: boolean;
  watcher_scan_interval_seconds?: number;
  media_root_scan_interval_seconds?: number;
  metadata_providers_enabled?: boolean;
  book_title_suggestions_enabled?: boolean;
  metadata_cache_days?: number;
  wanted_default_provider?: string | null;
  wanted_min_score?: number | null;
  kobload_base_url?: string | null;
  kobload_api_key?: string | null;
  kobload_ingest_url?: string | null;
  kobload_communication_mode?: string | null;
  meili_url?: string | null;
  meili_master_key?: string | null;
  semantic_search_enabled?: boolean;
  semantic_search_ratio?: number;
  koblem_service_url?: string | null;
  koblem_api_key?: string | null;
  chat_enabled?: boolean;
  chat_llm_provider?: string | null;
  chat_llm_base_url?: string | null;
  chat_llm_api_key?: string | null;
  chat_llm_model?: string | null;
  chat_llm_thinking?: string | null;
  ebook_convert_path?: string | null;
  ebook_meta_path?: string | null;
  sonarr_url?: string | null;
  sonarr_api_key?: string | null;
  radarr_url?: string | null;
  radarr_api_key?: string | null;
  video_storage_root?: string | null;
  transcode_cache_dir?: string | null;
  cache_dir?: string | null;
  transcript_mode?: string;
  stt_service_url?: string | null;
  job_concurrency?: Record<string, number> | null;
  tts_enabled?: boolean;
  tts_service_url?: string | null;
  tts_service_type?: string;
  tts_default_voice?: string | null;
  tts_default_temperature?: number | null;
  enrichment_enabled?: boolean;
  hw_encoder?: string | null;
  gpu_preempt_tts?: boolean;
  route_gpu_via_koblem?: boolean;
  skip_detect_mode?: string;
  vision_service_url?: string | null;
  text_embedding_service_url?: string | null;
  iptv_language_filter?: string[];
  iptv_auto_create_channels?: boolean;
  iptv_health_check_enabled?: boolean;
  debrid_cache_dir?: string | null;
  debrid_cache_ttl_secs?: number;
  debrid_cache_max_bytes?: number;
  preferred_audio_language?: string;
  preferred_subtitle_language?: string;
  mkv_cue_trim_enabled?: boolean;
  discover_region?: string;
  discover_streaming_services?: Array<{ id: number; name: string }>;
  cast_receiver_app_id?: string | null;
  livetv_guide_source?: string;
  livetv_buffer_policy?: string;
  livetv_buffer_cap_hours?: number;
  livetv_buffer_thumbnails?: boolean;
  livetv_clash_policy?: string;
  livetv_ad_posture?: string;
  livetv_ad_disable_genres?: string[];
  livetv_ad_train_from_corrections?: boolean;
  livetv_recording_path?: string | null;
  livetv_deinterlace_web?: boolean;
  livetv_transcode_height?: number;
}

export async function getSystemConfig(): Promise<SystemConfig> {
  return request('/api/v1/admin/config');
}

export async function updateSystemConfig(updates: SystemConfigUpdate): Promise<SystemConfig> {
  return request('/api/v1/admin/config', {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
}

// Job concurrency

export type ConfigFieldType = 'string' | 'secret' | 'integer' | 'boolean' | 'url';

export type Capability =
  | 'isbn_lookup'
  | 'title_search'
  | 'author_search'
  | 'cover_fetch'
  | 'series_info'
  | 'subject_info'
  | 'descriptions'
  | 'page_count'
  | 'publisher_info'
  | 'publish_date'
  | 'language_info';

export interface ConfigField {
  key: string;
  label: string;
  field_type: ConfigFieldType;
  required: boolean;
  description: string | null;
  help_url: string | null;
  default: string | null;
  current_value: unknown | null;
}

export interface MetadataProvider {
  id: string;
  provider_type: string;
  enabled: boolean;
  priority: number;
  // From static ProviderInfo
  display_name: string;
  description: string;
  website: string;
  capabilities: Capability[];
  // Dynamic config
  config_fields: ConfigField[];
}

export interface MetadataProviderUpdate {
  enabled?: boolean;
  priority?: number;
  config?: Record<string, unknown>;
}

export async function getMetadataProviders(): Promise<MetadataProvider[]> {
  return request('/api/v1/admin/metadata/providers');
}

export async function updateMetadataProvider(
  providerId: string,
  updates: MetadataProviderUpdate
): Promise<void> {
  return request(`/api/v1/admin/metadata/providers/${providerId}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
}

// Jobs

export interface SyncProviderSettings {
  provider_type: string;
  enabled: boolean;
  has_api_key: boolean;
}

export interface UpdateSyncProviderSettings {
  enabled?: boolean;
  api_key?: string;
}

export async function getSyncProviders(): Promise<SyncProviderSettings[]> {
  return request('/api/v1/admin/me/sync-providers');
}

export async function updateSyncProvider(
  providerType: string,
  settings: UpdateSyncProviderSettings
): Promise<void> {
  return request(`/api/v1/admin/me/sync-providers/${providerType}`, {
    method: 'PUT',
    body: JSON.stringify(settings)
  });
}

// Book Linking

// Sonarr and Radarr import (api/src/routes/admin/migration.rs)

// types.ts's MigrationPreviewItem predates will_want and the import_status union.
export interface MigrationCandidate {
  title: string;
  year: number | null;
  tmdb_id: string | null;
  tvdb_id: string | null;
  imdb_id: string | null;
  monitored: boolean;
  has_files: boolean;
  will_want: boolean;
  source_status: string | null;
  import_status: 'new' | 'exists';
  kobbler_id: string | null;
  source_id: number;
  episode_stats: { total: number; with_file: number; monitored: number } | null;
}

export interface MigrationRootFolder {
  path: string;
  suggested_media_root_id: string | null;
  suggested_media_root_name: string | null;
}

export interface MigrationPreview {
  service: MigrationService;
  summary: { total: number; new: number; existing: number; no_tmdb_id: number };
  items: MigrationCandidate[];
  root_folders: MigrationRootFolder[];
}

export interface MigrationImportResult {
  imported: number;
  skipped: number;
  wants_enqueued: number;
  skipped_reasons: { title: string; reason: string }[];
  /** Media roots whose review files are being resolved against the imported titles. */
  scans_triggered: string[];
}

/** Saves the address and key on the server when the test passes. */
export async function testMigrationConnection(
  service: MigrationService,
  url: string,
  api_key: string
): Promise<{ ok: boolean; version: string | null }> {
  return request('/api/v1/admin/migration/test', {
    method: 'POST',
    body: JSON.stringify({ service, url, api_key })
  });
}

export async function previewMigration(service: MigrationService): Promise<MigrationPreview> {
  return request('/api/v1/admin/migration/preview', {
    method: 'POST',
    body: JSON.stringify({ service })
  });
}

export async function importMigration(body: {
  service: MigrationService;
  tmdb_ids: string[];
  root_mapping: Record<string, string>;
  want_missing: boolean;
}): Promise<MigrationImportResult> {
  return request('/api/v1/admin/migration/import', {
    method: 'POST',
    body: JSON.stringify(body)
  });
}

// Audio and speech settings. The voices.ts and audiobooks.ts versions of these
// put the raw JSON error body into ApiError.message, so the UI showed
// '{"error":"TTS is not enabled"}'.

async function audioApiError(res: Response, fallback: string): Promise<ApiError> {
  const text = await res.text().catch(() => '');
  let message = text.trim() || fallback;
  try {
    const body = JSON.parse(text);
    if (typeof body?.error === 'string') message = body.error;
    else if (typeof body?.message === 'string') message = body.message;
  } catch {
    // Plain-text error body: use it as is.
  }
  return new ApiError(res.status, message);
}

export interface SpeechParams {
  voice?: string;
  speed?: number;
  temperature?: number;
  top_p?: number;
  top_k?: number;
  repetition_penalty?: number;
  seed?: number;
  instructions?: string;
  speaker?: string;
  max_new_frames?: number;
}

/** NDJSON stream of the read; feed the body to parseKobblerNdjson. With
 *  book_id, the book's approved full cast reads it. */
export async function streamSpeech(
  text: string,
  params: { voice?: string; temperature?: number; speed?: number; book_id?: string },
  signal?: AbortSignal
): Promise<ReadableStream<Uint8Array>> {
  const res = await apiFetch('/api/v1/admin/tts/synthesize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, ...params }),
    signal
  });
  if (!res.ok) throw await audioApiError(res, 'Speech failed');
  if (!res.body) throw new ApiError(res.status, 'The speech service sent no audio.');
  return res.body;
}

export async function renderSpeechSample(
  text: string,
  params: SpeechParams,
  signal?: AbortSignal
): Promise<{ blob: Blob; speedApplied: number }> {
  const res = await apiFetch('/api/v1/admin/tts/preview-sample', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, ...params }),
    signal
  });
  if (!res.ok) throw await audioApiError(res, 'Sample failed');
  const speed = Number(res.headers.get('x-speed-applied'));
  return { blob: await res.blob(), speedApplied: Number.isFinite(speed) && speed > 0 ? speed : 1 };
}

export async function uploadPresetClip(presetId: string, file: File): Promise<void> {
  const form = new FormData();
  form.append('clip', file);
  const res = await apiFetch(`/api/v1/admin/tts/presets/${presetId}/clip`, { method: 'POST', body: form });
  if (!res.ok) throw await audioApiError(res, 'Upload failed');
}

export async function fetchAudiobookClip(args: {
  audiobookId: string;
  chapterIndex: number;
  offsetSeconds: number;
  durationSeconds: number;
}): Promise<Blob> {
  const qs = new URLSearchParams({
    audiobook_id: args.audiobookId,
    chapter_index: String(args.chapterIndex),
    offset_seconds: String(args.offsetSeconds),
    duration_seconds: String(args.durationSeconds)
  });
  const res = await apiFetch(`/api/v1/admin/tts/audiobook-clip?${qs}`);
  if (!res.ok) throw await audioApiError(res, 'Could not load the audiobook clip');
  return await res.blob();
}

// Device books. kobo.ts's getDeviceBooks types rows as { book_id, title,
// author_sort }; the handler (admin/devices.rs list_device_books) sends { id, title }.

export interface DeviceBook {
  id: string;
  title: string;
}

export async function listDeviceBooks(deviceId: string): Promise<DeviceBook[]> {
  return request(`/api/v1/admin/devices/${deviceId}/books`);
}

export async function removeDeviceBook(deviceId: string, bookId: string): Promise<void> {
  return request(`/api/v1/admin/devices/${deviceId}/books/${bookId}`, { method: 'DELETE' });
}

export function bookCoverUrl(bookId: string): string {
  return `/api/v1/library/books/${bookId}/cover`;
}
