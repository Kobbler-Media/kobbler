// Full-cast audiobooks
// Ported from the old web's src/lib/api/client.ts.

import { ApiError, apiFetch, buildQueryString, request } from './client.js';
import type {
  BookCast,
  BookCastCharacterLine,
  BookCastDuplicate,
  BookCastLineSuggestions,
  BookCastPoolVoice,
  BookCastTake,
  BookCastText,
  BookCastUnattributedLine,
  BookCastVoice
} from './types.js';

function castPath(bookId: string, rest = ''): string {
  return `/api/v1/admin/books/${bookId}/cast${rest}`;
}

export async function getBookCast(bookId: string): Promise<BookCast> {
  return request(castPath(bookId));
}

/**
 * No options resumes the analysis; `rerun` runs it again from a pass keeping
 * everything vetted; `fresh` redoes everything from nothing.
 */

export async function startBookCast(
  bookId: string,
  options: { fresh?: boolean; rerun?: 'chapters' | 'bible' } = {}
): Promise<{ job_id: string; job_type: string }> {
  return request(castPath(bookId), { method: 'POST', body: JSON.stringify(options) });
}

export async function startBookCastRender(
  bookId: string
): Promise<{ job_id: string; job_type: string }> {
  return request(castPath(bookId, '/render'), { method: 'POST' });
}

export async function approveAllCastVoices(
  bookId: string
): Promise<{ job_id: string; job_type: string }> {
  return request(castPath(bookId, '/voices/approve-all'), { method: 'POST' });
}

export async function getCastAuditionLines(
  bookId: string,
  characterId: string,
  fromChapter: number
): Promise<{ voice: BookCastVoice; lines: BookCastTake[] }> {
  return request(
    castPath(bookId, `/characters/${characterId}/auditions?from_chapter=${fromChapter}`)
  );
}

export interface CastTakeRequest {
  segment_index: number;
  span_start: number | null;
  seed: number;
  with_cue: boolean;
}

export async function renderCastAudition(
  bookId: string,
  characterId: string,
  fromChapter: number,
  take: CastTakeRequest,
  signal?: AbortSignal
): Promise<Blob> {
  const response = await apiFetch(`${castPath(bookId, `/characters/${characterId}/auditions`)}`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from_chapter: fromChapter, ...take }),
      signal
    }
  );
  if (!response.ok) {
    const msg = await response.text().catch(() => 'audition failed');
    throw new ApiError(response.status, msg);
  }
  return await response.blob();
}

type CastVoices = { voices: BookCastVoice[] };

export async function approveCastVoice(
  bookId: string,
  characterId: string,
  fromChapter: number,
  take: Partial<CastTakeRequest>
): Promise<CastVoices> {
  return request(castPath(bookId, `/characters/${characterId}/voices/${fromChapter}/approval`), {
    method: 'POST',
    body: JSON.stringify(take)
  });
}

export async function unapproveCastVoice(
  bookId: string,
  characterId: string,
  fromChapter: number
): Promise<CastVoices> {
  return request(castPath(bookId, `/characters/${characterId}/voices/${fromChapter}/approval`), {
    method: 'DELETE'
  });
}

/** `preset_id: null` goes back to the designed voice. */

export async function updateCastVoice(
  bookId: string,
  characterId: string,
  fromChapter: number,
  change: { description?: string; preset_id?: string | null }
): Promise<CastVoices> {
  return request(castPath(bookId, `/characters/${characterId}/voices/${fromChapter}`), {
    method: 'PUT',
    body: JSON.stringify(change)
  });
}

export async function addCastVoiceChange(
  bookId: string,
  characterId: string,
  step: { from_chapter: number; change: string; description: string }
): Promise<void> {
  await request(castPath(bookId, `/characters/${characterId}/voices`), {
    method: 'POST',
    body: JSON.stringify(step)
  });
}

export async function removeCastVoiceChange(
  bookId: string,
  characterId: string,
  fromChapter: number
): Promise<void> {
  await request(castPath(bookId, `/characters/${characterId}/voices/${fromChapter}`), {
    method: 'DELETE'
  });
}

export async function getCastCharacterLines(
  bookId: string,
  characterId: string
): Promise<{ lines: BookCastCharacterLine[] }> {
  return request(castPath(bookId, `/characters/${characterId}/lines`));
}

/** Paragraphs `from..=to` of the book (at most 200). */

export async function getCastText(bookId: string, from: number, to: number): Promise<BookCastText> {
  return request(castPath(bookId, `/text${buildQueryString({ from, to })}`));
}

/** Every paragraph of one chapter, with its quotes. */

export async function getCastChapterText(bookId: string, chapter: number): Promise<BookCastText> {
  return request(castPath(bookId, `/text${buildQueryString({ chapter })}`));
}

export async function getCastLineSuggestions(
  bookId: string,
  segmentIndex: number,
  spanStart: number
): Promise<BookCastLineSuggestions> {
  return request(castPath(bookId, `/lines/${segmentIndex}/${spanStart}/suggestions`));
}

/** One answer for one line: a character, narration (`character_id: null`), not said aloud,
 *  a new character by name, or back to open with the first read's speaker (undo). */
export type CastAssign = { segment_index: number; span_start: number } & (
  | { character_id: string | null }
  | { not_speech: true }
  | { new_name: string }
  | { reopen: { speaker: string | null } }
);

export async function assignCastLines(
  bookId: string,
  lines: CastAssign[]
): Promise<{ assigned: number; created: { id: string; name: string }[] }> {
  return request(castPath(bookId, '/lines/assign'), {
    method: 'POST',
    body: JSON.stringify({ lines })
  });
}

export async function getCastDuplicates(bookId: string): Promise<{ duplicates: BookCastDuplicate[] }> {
  return request(castPath(bookId, '/duplicates'));
}

export async function dismissCastDuplicate(bookId: string, from: string, into: string): Promise<void> {
  await request(castPath(bookId, '/duplicates/dismiss'), {
    method: 'POST',
    body: JSON.stringify({ from, into })
  });
}

export async function getCastPool(bookId: string): Promise<{ voices: BookCastPoolVoice[] }> {
  return request(castPath(bookId, '/pool'));
}

/** `off` lists the pool voices left out; pooled speakers take the nearest one still in. */

export async function setCastPool(bookId: string, off: string[]): Promise<{ voices: BookCastPoolVoice[] }> {
  return request(castPath(bookId, '/pool'), { method: 'PUT', body: JSON.stringify({ off }) });
}

export async function updateCastCharacters(
  bookId: string,
  ids: string[],
  patch: { pooled?: boolean; generic?: boolean }
): Promise<void> {
  await request(castPath(bookId, '/characters'), {
    method: 'PATCH',
    body: JSON.stringify({ ids, ...patch })
  });
}

/** Asks the model who says the character's lines (`lines`, or all); poll the job for its suggestions. */

export async function suggestCastSpeakers(
  bookId: string,
  characterId: string,
  lines: { segment_index: number; span_start: number }[] = []
): Promise<{ job_id: string }> {
  return request(castPath(bookId, `/characters/${characterId}/suggest`), {
    method: 'POST',
    body: JSON.stringify({ lines })
  });
}

export async function getUnattributedCastLines(
  bookId: string
): Promise<{ lines: BookCastUnattributedLine[] }> {
  return request(castPath(bookId, '/lines/unattributed'));
}

/** A character's id, `null` for narration, or `'not_speech'` for a quote nobody says. */

export type CastLineSpeaker = string | null | 'not_speech';

export async function reassignCastLine(
  bookId: string,
  segmentIndex: number,
  spanStart: number,
  to: CastLineSpeaker
): Promise<void> {
  const body =
    to === 'not_speech' ? { character_id: null, not_speech: true } : { character_id: to };
  await request(castPath(bookId, `/lines/${segmentIndex}/${spanStart}`), {
    method: 'PUT',
    body: JSON.stringify(body)
  });
}

/** To `character_id`, or else to a new character called `new_name` (the name itself if left out). */

export async function moveCastName(
  bookId: string,
  characterId: string,
  move: { name: string; character_id?: string; new_name?: string }
): Promise<{ id: string }> {
  return request(castPath(bookId, `/characters/${characterId}/names/move`), {
    method: 'POST',
    body: JSON.stringify(move)
  });
}

export async function mergeCastCharacters(
  bookId: string,
  survivorId: string,
  absorbId: string
): Promise<void> {
  await request(castPath(bookId, `/characters/${survivorId}/merge`), {
    method: 'POST',
    body: JSON.stringify({ absorb: absorbId })
  });
}

export async function splitCastCharacter(
  bookId: string,
  characterId: string,
  split: { name: string; aliases: string[]; lines: { segment_index: number; span_start: number }[] }
): Promise<{ id: string }> {
  return request(castPath(bookId, `/characters/${characterId}/split`), {
    method: 'POST',
    body: JSON.stringify(split)
  });
}

/** A character's id, `null` for narration, or `'minor'` for a minor part of its own under the speaker's name. */

export type CastSpeakerTo = string | null | 'minor';

export async function attachCastSpeaker(
  bookId: string,
  speaker: string,
  to: CastSpeakerTo
): Promise<{ attached: number }> {
  const body = to === 'minor' ? { speaker, minor: true } : { speaker, character_id: to };
  return request(castPath(bookId, '/speakers/attach'), {
    method: 'POST',
    body: JSON.stringify(body)
  });
}

/** `bible` is merged into the character's; a field set to null is removed. */

export async function updateCastCharacter(
  bookId: string,
  characterId: string,
  patch: {
    name?: string;
    aliases?: string[];
    bible?: Record<string, unknown>;
    generic?: boolean;
    pooled?: boolean;
  }
): Promise<void> {
  await request(castPath(bookId, `/characters/${characterId}`), {
    method: 'PATCH',
    body: JSON.stringify(patch)
  });
}
