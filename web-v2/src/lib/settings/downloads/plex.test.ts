import { describe, expect, it } from 'vitest';
import type { PlexHomeUser, PlexLink, PlexStatus } from '#lib/api/plex.js';
import type { UserSummary } from '#lib/api/types.js';
import { linkLine, needsPin, personName, plexUserLabel, rowAction, suggestChoice, timeAgo } from './plex.js';

const user = (id: string, email: string, display_name: string | null = null) => ({ id, email, display_name, role: 'viewer', is_kids: false }) as UserSummary;
const plexUser = (id: number, title: string, o: Partial<PlexHomeUser> = {}): PlexHomeUser => ({ id, title, admin: false, protected: false, ...o });
const link = (o: Partial<PlexLink> = {}): PlexLink => ({ user_id: 'u1', plex_user_id: 7, plex_account_id: 7, plex_title: 'Danny', last_synced_at: null, last_error: null, ...o });
const now = new Date('2026-12-17T12:00:00Z');

describe('suggestChoice', () => {
  const status: PlexStatus = { server: null, links: [link()], plex_users: [plexUser(7, 'Danny'), plexUser(8, 'Kids')] };
  it.each([
    ['linked wins', user('u1', 'kids@x', 'Kids'), '7'],
    ['matches display name', user('u2', 'k@x', 'kids'), '8'],
    ['matches email when no name', user('u3', 'Danny'), '7'],
    ['nothing', user('u4', 'nobody@x'), '']
  ])('%s', (_n, u, want) => expect(suggestChoice(u, status)).toBe(want));
  it('names fall back to email', () => expect(personName(user('u', 'a@b'))).toBe('a@b'));
});

describe('timeAgo', () => {
  it.each([
    ['2026-12-17T11:59:30Z', 'just now'],
    ['2026-12-17T11:59:00Z', '1 minute ago'],
    ['2026-12-17T11:15:00Z', '45 minutes ago'],
    ['2026-12-17T09:00:00Z', '3 hours ago'],
    ['2026-12-16T12:00:00Z', '1 day ago'],
    ['2026-12-18T12:00:00Z', 'just now']
  ])('%s', (iso, want) => expect(timeAgo(iso, now)).toBe(want));
});

describe('linkLine', () => {
  it.each<[string, PlexLink | undefined, string, boolean]>([
    ['not linked', undefined, 'Not linked', false],
    ['error', link({ last_error: 'token expired' }), 'token expired', true],
    ['never synced', link(), 'Linked to Danny, waiting for the first sync', false],
    ['synced', link({ last_synced_at: '2026-12-17T10:00:00Z' }), 'Linked to Danny, synced 2 hours ago', false]
  ])('%s', (_n, l, text, error) => expect(linkLine(l, now)).toEqual({ text, error }));
});

describe('rowAction and PIN', () => {
  it.each<[string, string, PlexLink | undefined, string]>([
    ['pick to link', '8', undefined, 'link'],
    ['change link', '8', link(), 'link'],
    ['same as linked', '7', link(), 'none'],
    ['cleared choice unlinks', '', link(), 'unlink'],
    ['nothing', '', undefined, 'none']
  ])('%s', (_n, choice, l, want) => expect(rowAction(choice, l)).toBe(want));

  it.each<[string, PlexHomeUser | undefined, PlexLink | undefined, boolean]>([
    ['protected user', plexUser(8, 'Kids', { protected: true }), undefined, true],
    ['already linked to them', plexUser(7, 'Danny', { protected: true }), link(), false],
    ['owner never', plexUser(1, 'Owner', { protected: true, admin: true }), undefined, false],
    ['open user', plexUser(8, 'Kids'), undefined, false],
    ['nothing picked', undefined, undefined, false]
  ])('%s', (_n, p, l, want) => expect(needsPin(p, l)).toBe(want));

  it('marks the owner', () => expect(plexUserLabel(plexUser(1, 'Me', { admin: true }))).toBe('Me (owner)'));
});
