// TTS · Voice Presets
// Ported from the old web's src/lib/api/client.ts.

import { request } from './client.js';
import type { SyncPositionResult } from './audiobooks.js';

export interface TtsVoice {
  id: string;
  name: string;
}

export interface TtsStatus {
  enabled: boolean;
  service_url: string | null;
  voices: TtsVoice[];
  default_voice: string | null;
  /** Backend label — drives engine-specific UI sections in the voice page. */
  engine: 'chatterbox' | 'breeze' | 'kokoro' | 'openai' | 'auto';
  /** Whether the TTS service supports emotion control and voice cloning (chatterbox + breeze). */
  supports_emotion: boolean;
  /** Whether the engine supports word-level forced alignment (read-along
   *  highlight). Breeze only — it is the one engine with an aligner. */
  supports_alignment: boolean;
}

// Read-Along

export interface UserVoicePreset {
  id: string;
  name: string;
  voice: string | null;
  clip_filename: string | null;
  /** Playback rate. Stored here but never sent to the engine, which ignores
   *  it — the player applies it and divides the word timings to match. */
  speed: number;
  temperature: number | null;
  /** Transcript of the reference clip — raises clone fidelity. NULL on
   *  chatterbox presets. */
  ref_text: string | null;
  /** Voice-design description. Only meaningful without a cloned voice. */
  instructions: string | null;
  /** Built-in narrator token "S0".."S9". */
  speaker: string | null;
  seed: number | null;
  top_p: number | null;
  top_k: number | null;
  repetition_penalty: number | null;
  /** 12.5 Hz FRAMES, not audio tokens. */
  max_new_frames: number | null;
  created_at: string;
}

/** List all voice presets for the current user. */

export async function listVoicePresets(): Promise<UserVoicePreset[]> {
  return await request('/api/v1/admin/tts/presets');
}

/**
 * Field shape shared by create + update. The engine-native fields are all
 * optional; absent = use server default. On update, `null` clears to NULL.
 */

export interface VoicePresetWritable {
  name?: string;
  voice?: string | null;
  speed?: number;
  temperature?: number | null;
  ref_text?: string | null;
  instructions?: string | null;
  speaker?: string | null;
  seed?: number | null;
  top_p?: number | null;
  top_k?: number | null;
  repetition_penalty?: number | null;
  max_new_frames?: number | null;
}

/** Create a new voice preset. */

export async function createVoicePreset(
  data: VoicePresetWritable & { name: string }
): Promise<UserVoicePreset> {
  return await request('/api/v1/admin/tts/presets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
}

/** Update an existing voice preset. */

export async function updateVoicePreset(
  presetId: string,
  data: VoicePresetWritable
): Promise<UserVoicePreset> {
  return await request(`/api/v1/admin/tts/presets/${presetId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
}

/**
 * Run the saved clip through STT and return the transcript. Used by the voice
 * page to autofill `ref_text` after a clip lands. No persistence — caller
 * decides whether to save via `updateVoicePreset({ ref_text })`.
 */

export async function transcribePresetClip(presetId: string): Promise<{ text: string }> {
  return await request(`/api/v1/admin/tts/presets/${presetId}/transcribe-clip`, {
    method: 'POST'
  });
}

/** Delete a voice preset. */

export async function deleteVoicePreset(presetId: string): Promise<void> {
  await request(`/api/v1/admin/tts/presets/${presetId}`, { method: 'DELETE' });
}

/** Delete a voice clip from a preset. */

export async function deleteVoiceClip(presetId: string): Promise<void> {
  await request(`/api/v1/admin/tts/presets/${presetId}/clip`, { method: 'DELETE' });
}

/** Get URL for a voice clip audio preview. */

export function getVoiceClipUrl(presetId: string): string {
  return `/api/v1/admin/tts/presets/${presetId}/clip`;
}

/** Get the current user's active voice preset. */

export async function getActivePreset(): Promise<UserVoicePreset | null> {
  return await request('/api/v1/admin/tts/presets/active');
}

/** Set the active voice preset for the current user. */

export async function setActivePreset(presetId: string | null): Promise<void> {
  await request('/api/v1/admin/tts/presets/active', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ preset_id: presetId })
  });
}

export interface AudiobookSummary {
  id: string;
  title: string;
  author?: string | null;
  narrator?: string | null;
  cover_url?: string | null;
}

export interface AudiobookChapterRef {
  index: number;
  title: string;
  file_path: string;
  duration_seconds?: number | null;
}

export interface AudiobookDetail {
  id: string;
  title: string;
  author?: string | null;
  narrator?: string | null;
  chapters: AudiobookChapterRef[];
}

export interface AudiobookClipSuggestion {
  audiobook_id: string;
  chapter_index: number;
  offset_seconds: number;
  duration_seconds: number;
  chapter_total_seconds: number;
}

export async function searchAudiobooks(q: string): Promise<AudiobookSummary[]> {
  const qs = new URLSearchParams({ q });
  return await request(`/api/v1/library/audiobooks?${qs}`);
}

export async function getAudiobook(id: string): Promise<AudiobookDetail> {
  return await request(`/api/v1/library/audiobooks/${encodeURIComponent(id)}`);
}

export async function suggestAudiobookClip(args: {
  audiobookId: string;
  chapterIndex?: number;
  durationSeconds?: number;
}): Promise<AudiobookClipSuggestion> {
  const qs = new URLSearchParams({ audiobook_id: args.audiobookId });
  if (args.chapterIndex != null) qs.set('chapter_index', String(args.chapterIndex));
  if (args.durationSeconds != null) qs.set('duration_seconds', String(args.durationSeconds));
  return await request(`/api/v1/admin/tts/audiobook-clip/suggest?${qs}`);
}

export async function createPresetClipFromAudiobook(
  presetId: string,
  args: {
    audiobookId: string;
    chapterIndex: number;
    offsetSeconds: number;
    durationSeconds: number;
  }
): Promise<UserVoicePreset> {
  return await request(`/api/v1/admin/tts/presets/${presetId}/clip-from-audiobook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audiobook_id: args.audiobookId,
      chapter_index: args.chapterIndex,
      offset_seconds: args.offsetSeconds,
      duration_seconds: args.durationSeconds
    })
  });
}

/** Get cross-format sync position. */

export async function getSyncPosition(
  bookId: string,
  params: { from: 'audio'; seconds: number; fileId?: string } | { from: 'ebook'; cfi: string }
): Promise<SyncPositionResult | null> {
  const searchParams = new URLSearchParams({ from: params.from });
  if (params.from === 'audio') {
    searchParams.set('seconds', String(params.seconds));
    if (params.fileId) searchParams.set('file_id', params.fileId);
  } else {
    searchParams.set('cfi', params.cfi);
  }
  try {
    return await request(`/api/v1/admin/books/${bookId}/sync-position?${searchParams}`);
  } catch {
    return null;
  }
}

// Discover (trending/popular content)
