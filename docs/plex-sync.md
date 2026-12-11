# Plex watch-state sync

Kobbler can keep watched marks and resume positions in step with a Plex Media Server, both
ways, for each person in your Plex Home. It is for households where some people stay on Plex
clients: they keep using Plex, and what they watch shows up in kobbler, and the other way round.

Movies and TV episodes sync. Ratings, music, and anything kobbler doesn't have don't.

## Setup

All of it is on **Settings → Integrations → Plex** (admins only).

1. **Connect the server.** Enter its URL (`http://<host>:32400`) and the owner's token. The
   token is `PlexOnlineToken` in the server's `Preferences.xml`. Kobbler checks both before it
   saves them.
2. **Link people.** Each kobbler profile gets a dropdown of the Plex Home users, already picked
   when the names match. People who rename their Plex profile stay linked: links use Plex's ids,
   not names. A PIN-protected profile needs its PIN once, when you link it. Kobbler uses the PIN to
   get that person's own token, then forgets it. Plex keeps watch state per person, so each link
   holds that person's token.
3. **Add the webhook** (needs Plex Pass). Copy the URL the card shows into Plex's
   **Settings → Webhooks**, using an address the Plex server can reach kobbler's API at. Plex
   then tells kobbler as soon as someone pauses, stops or finishes something. Without a webhook,
   Plex changes still arrive, up to ten minutes later.

Linking someone starts their first sync straight away.

## When things sync

- **Plex → kobbler:** when the webhook fires for that person, and in a full sync every ten
  minutes.
- **Kobbler → Plex:** about 30 seconds after the person's last change in kobbler, whatever made
  it (the player, a watched toggle, a bulk mark, history import). While something is playing,
  its position goes over at least every five minutes.
- **Sync now** on the card runs a full sync for everyone.

## How conflicts resolve

Kobbler remembers, per person and title, the state both sides last agreed on.

- A side that differs from that agreement has changed, and its change wins. That is how
  marking something unwatched carries over, rather than the other side's old watch bringing it
  back.
- If both sides changed, the more recent change wins.
- On the first sync there is no agreement yet: a title watched on either side ends up watched
  on both, and the newer resume position wins. **This marks your whole kobbler history watched
  in Plex too**, including history imported from other services.
- Positions within 10 seconds of each other count as the same, and positions under 10 seconds
  count as no position.

## Matching titles

A Plex item matches the kobbler title with the same file path. Kobbler and Plex usually read the
same files. If the paths don't match, movies fall back to their TMDB or IMDb id, and episodes to
their show's TMDB, TVDB or IMDb id plus season and episode number. A multi-episode file matches
each of its episodes.

When Plex has a title more than once (another version, or another library), every copy is kept
in step. The most recently played copy speaks for Plex.

Items with no match, such as recorded TV, are left alone. The card shows each person's last sync
and any error.

## Notes

- Backups include the Plex tokens, and the owner's token controls the whole Plex server.
- Disconnecting the server removes every link. Reconnecting creates a new webhook URL.
- Pointing kobbler at a different Plex server (a different machine id) clears the links too.
