// Public barrel for the kobbler API client, ported from the old web's
// src/lib/api/client.ts (~7,300 lines, 797 declarations split into one module
// per area by /tmp/split-client.mjs).
//
// Transport: client.ts (base URL, bearer/session auth, error normalization).
// Config seam: config.ts (runtime + env). types.ts mirrors the backend.
//
// The old client redeclared a few shapes that also exist in types.ts under the
// same name (different fields). The client's declaration wins the public barrel;
// types.ts keeps its own shape for internal cross-module use.
export type { AuthorInput } from './books.js';
export type { MetadataProvider } from './settings.js';
export type {
  DownloadMediaInfo,
  EnrichedDownload,
  EnrichedDownloadsResponse
} from './wanted.js';
export type { DirectoryEntry } from './media-roots.js';
export type { NotificationTrigger } from './notifications.js';

export { setUnauthorizedHandler } from './config.js';

export {
  ApiError,
  apiFetch,
  buildQueryString,
  dedup,
  optionalString,
  request
} from './client.js';

export type { ClientCapabilities, HdrFormat } from './capabilities.js';
export { detectCapabilities } from './capabilities.js';

export { playbackClientId, playbackClient } from './playback-identity.js';

// Backend types (types.ts shapes; the client-shape winners above shadow these
// names in this barrel).
export * from './types.js';

export * from './auth.js';
export * from './home.js';
export * from './library.js';
export * from './books.js';
export * from './kobo.js';
export * from './chat.js';
export * from './users.js';
export * from './ops.js';
export * from './settings.js';
export * from './wanted.js';
export * from './search.js';
export * from './kindle.js';
export * from './providers.js';
export * from './movies.js';
export * from './people.js';
export * from './tv.js';
export * from './media-roots.js';
export * from './identify.js';
export * from './playback.js';
export * from './sports.js';
export * from './notifications.js';
export * from './audiobooks.js';
export * from './voices.js';
export * from './discover.js';
export * from './iptv.js';
export * from './livetv.js';
export * from './stream.js';
export * from './cast.js';
export * from './plex.js';
