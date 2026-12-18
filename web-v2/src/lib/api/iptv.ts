// IPTV
// Ported from the old web's src/lib/api/client.ts.

import { buildQueryString, request } from './client.js';
import type { IptvGroup, IptvProgrammeWatch, IptvProvider, IptvSource, IptvUnmatchedSource, IptvWatchMatch, PlaybackSessionResponse } from './types.js';

export interface IptvChannelInfo {
  id: string;
  name: string;
  normalized_name: string;
  language: string | null;
  country: string | null;
  category: string | null;
  icon_url: string | null;
  epg_channel_id: string | null;
  enabled: boolean;
  display_order: number;
  /** List responses only; the single-channel GET leaves it out. */
  source_count?: number;
}

export interface IptvProgramme {
  id: string;
  channel_id: string;
  title: string | null;
  description: string | null;
  start_time: string;
  stop_time: string;
  categories: string[];
  episode_info?: Record<string, unknown> | null;
  /** EPG search results only. */
  channel_name?: string;
}

export interface IptvGridChannel {
  id: string;
  name: string;
  icon_url: string | null;
  category: string | null;
  has_catchup: boolean;
  catchup_days: number | null;
}

export interface IptvGrid {
  grid: { channel: IptvGridChannel; programs: IptvProgramme[] }[];
  from: string;
  to: string;
}

export interface IptvFavourite {
  channel_id: string;
  display_order: number;
  created_at: string;
}

export interface IptvHistoryEntry {
  channel_id: string;
  watch_count: number;
  last_watched_at: string;
  duration_secs: number;
}

export interface IptvRecordingInfo {
  id: string;
  channel_id: string;
  epg_id: string | null;
  title: string;
  status: string;
  start_time: string;
  end_time: string;
  pre_padding_secs: number;
  post_padding_secs: number;
  file_path: string | null;
  file_size_bytes: number | null;
  error_message: string | null;
  created_at: string;
  duration_seconds: number | null;
}

export interface IptvSeriesRuleInfo {
  id: string;
  title_pattern: string;
  channel_id: string | null;
  record_new_only: boolean;
  keep_count: number | null;
  pre_padding_secs: number;
  post_padding_secs: number;
  enabled: boolean;
  created_at: string;
}

export interface IptvSeriesRuleInput {
  title_pattern: string;
  channel_id?: string;
  record_new_only?: boolean;
  keep_count?: number;
  pre_padding_secs?: number;
  post_padding_secs?: number;
}
import type { ClientCapabilities } from './capabilities.js';

export async function getIptvProviders(): Promise<IptvProvider[]> {
  return request('/api/v1/admin/iptv/providers');
}

export async function createIptvProvider(input: {
  name: string;
  url: string;
  username: string;
  password: string;
  preferred_format?: string;
  sync_interval_secs?: number;
}): Promise<IptvProvider> {
  return request('/api/v1/admin/iptv/providers', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function updateIptvProvider(
  id: string,
  input: {
    name?: string;
    url?: string;
    username?: string;
    password?: string;
    preferred_format?: string;
    sync_interval_secs?: number;
    enabled?: boolean;
  }
): Promise<void> {
  return request(`/api/v1/admin/iptv/providers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
}

export async function deleteIptvProvider(id: string): Promise<void> {
  return request(`/api/v1/admin/iptv/providers/${id}`, { method: 'DELETE' });
}

export async function syncIptvProvider(id: string): Promise<void> {
  return request(`/api/v1/admin/iptv/providers/${id}/sync`, { method: 'POST' });
}

export async function getIptvChannels(params?: {
  category?: string;
  search?: string;
  language?: string;
  enabled?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{ items: IptvChannelInfo[]; total: number }> {
  return request(`/api/v1/admin/iptv/channels${buildQueryString(params ?? {})}`);
}

export async function getIptvChannel(id: string): Promise<IptvChannelInfo> {
  return request(`/api/v1/admin/iptv/channels/${id}`);
}

export async function getIptvChannelSources(id: string): Promise<IptvSource[]> {
  return request(`/api/v1/admin/iptv/channels/${id}/sources`);
}

export async function toggleIptvChannel(id: string, enabled: boolean): Promise<void> {
  return request(`/api/v1/admin/iptv/channels/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ enabled })
  });
}

export async function getIptvGroups(): Promise<IptvGroup[]> {
  return request('/api/v1/admin/iptv/groups');
}

export async function getIptvEpgGrid(params?: {
  from?: string;
  to?: string;
  enabled_only?: boolean;
  channel_ids?: string;
}): Promise<IptvGrid> {
  const qs: Record<string, string | undefined> = {
    from: params?.from,
    to: params?.to,
    enabled_only: params?.enabled_only != null ? String(params.enabled_only) : undefined,
    channel_ids: params?.channel_ids
  };
  return request(`/api/v1/admin/iptv/epg${buildQueryString(qs)}`);
}

export async function getIptvEpgFavourites(params?: { from?: string; to?: string }): Promise<IptvGrid> {
  const qs: Record<string, string | undefined> = {
    from: params?.from,
    to: params?.to
  };
  return request(`/api/v1/admin/iptv/epg/favourites${buildQueryString(qs)}`);
}

export async function searchIptvEpg(
  query: string,
  params?: { from?: string; to?: string; limit?: number }
): Promise<IptvProgramme[]> {
  return request(`/api/v1/admin/iptv/epg/search${buildQueryString({ query, ...params })}`);
}

export async function getIptvFavourites(): Promise<IptvFavourite[]> {
  return request('/api/v1/admin/iptv/favourites');
}

export async function addIptvFavourite(channelId: string): Promise<void> {
  return request('/api/v1/admin/iptv/favourites', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId })
  });
}

export async function removeIptvFavourite(channelId: string): Promise<void> {
  return request(`/api/v1/admin/iptv/favourites/${channelId}`, { method: 'DELETE' });
}

export async function getIptvHistory(limit?: number): Promise<IptvHistoryEntry[]> {
  return request(`/api/v1/admin/iptv/history${buildQueryString({ limit })}`);
}

export async function recordIptvWatch(channelId: string, durationSecs?: number): Promise<void> {
  return request('/api/v1/admin/iptv/history', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId, duration_secs: durationSecs })
  });
}

export async function createIptvSession(params: {
  channel_id: string;
  source_id?: string;
  capabilities?: ClientCapabilities;
}): Promise<PlaybackSessionResponse> {
  return request('/api/v1/admin/iptv/sessions', {
    method: 'POST',
    body: JSON.stringify(params)
  });
}

export async function getIptvRecordings(status?: string): Promise<IptvRecordingInfo[]> {
  return request(`/api/v1/admin/iptv/recordings${buildQueryString({ status })}`);
}

export async function createIptvRecording(input: {
  channel_id: string;
  title: string;
  start_time: string;
  end_time: string;
}): Promise<IptvRecordingInfo> {
  return request('/api/v1/admin/iptv/recordings', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function recordFromEpg(input: {
  epg_id: string;
  pre_padding_secs?: number;
  post_padding_secs?: number;
}): Promise<IptvRecordingInfo> {
  return request('/api/v1/admin/iptv/recordings/from-epg', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function deleteIptvRecording(id: string): Promise<void> {
  return request(`/api/v1/admin/iptv/recordings/${id}`, { method: 'DELETE' });
}

export async function getIptvSeriesRules(): Promise<IptvSeriesRuleInfo[]> {
  return request('/api/v1/admin/iptv/series-rules');
}

export async function createIptvSeriesRule(input: IptvSeriesRuleInput): Promise<IptvSeriesRuleInfo> {
  return request('/api/v1/admin/iptv/series-rules', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function updateIptvSeriesRule(
  id: string,
  input: Partial<IptvSeriesRuleInput> & { enabled?: boolean }
): Promise<void> {
  return request(`/api/v1/admin/iptv/series-rules/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
}

export async function deleteIptvSeriesRule(id: string): Promise<void> {
  return request(`/api/v1/admin/iptv/series-rules/${id}`, { method: 'DELETE' });
}

export async function getIptvUnmatched(
  limit?: number,
  offset?: number
): Promise<{ items: IptvUnmatchedSource[]; total: number }> {
  return request(`/api/v1/admin/iptv/unmatched${buildQueryString({ limit, offset })}`);
}

export async function assignIptvUnmatched(id: string, channelId: string): Promise<{ source_id: string }> {
  return request(`/api/v1/admin/iptv/unmatched/${id}/assign`, {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId })
  });
}

export async function createChannelFromUnmatched(id: string): Promise<{ channel_id: string; source_id: string }> {
  return request(`/api/v1/admin/iptv/unmatched/${id}/create-channel`, { method: 'POST', body: '{}' });
}

export async function dismissIptvUnmatched(id: string): Promise<void> {
  return request(`/api/v1/admin/iptv/unmatched/${id}/dismiss`, { method: 'POST' });
}

export async function getIptvWatches(): Promise<IptvProgrammeWatch[]> {
  return request('/api/v1/admin/iptv/watches');
}

export async function createIptvWatch(input: {
  title_pattern: string;
  match_mode?: string;
}): Promise<{ id: string }> {
  return request('/api/v1/admin/iptv/watches', {
    method: 'POST',
    body: JSON.stringify(input)
  });
}

export async function deleteIptvWatch(id: string): Promise<void> {
  return request(`/api/v1/admin/iptv/watches/${id}`, { method: 'DELETE' });
}

export async function getIptvWatchMatches(): Promise<IptvWatchMatch[]> {
  return request('/api/v1/admin/iptv/watches/matches');
}

export async function getIptvFavouriteGroups(): Promise<string[]> {
  return request('/api/v1/admin/iptv/favourites/groups');
}

export async function addIptvFavouriteGroup(groupId: string): Promise<void> {
  return request(`/api/v1/admin/iptv/favourites/groups/${groupId}`, {
    method: 'POST'
  });
}

export async function removeIptvFavouriteGroup(groupId: string): Promise<void> {
  return request(`/api/v1/admin/iptv/favourites/groups/${groupId}`, {
    method: 'DELETE'
  });
}

export async function mergeIptvChannels(sourceId: string, targetId: string): Promise<void> {
  return request('/api/v1/admin/iptv/channels/merge', {
    method: 'POST',
    body: JSON.stringify({ source_id: sourceId, target_id: targetId })
  });
}

export async function getIptvSettings(): Promise<Record<string, unknown>> {
  return request('/api/v1/admin/iptv/settings');
}

export async function updateIptvSettings(input: Record<string, unknown>): Promise<void> {
  return request('/api/v1/admin/iptv/settings', {
    method: 'PATCH',
    body: JSON.stringify(input)
  });
}

export async function catchupIptv(
  channelId: string,
  epgId: string
): Promise<PlaybackSessionResponse> {
  return request('/api/v1/admin/iptv/catchup', {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId, epg_id: epgId })
  });
}

// ── Live TV (HDHomeRun tuner) ──
