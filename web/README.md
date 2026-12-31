# kobbler web

The kobbler web UI rebuilt on the kobapp look: art first, one obvious action per
screen, admin features one click away instead of on the page. SvelteKit 3
(adapter-static SPA), Svelte 5 runes, TypeScript 6, Vite 8, `@koblibs/ui` from
the sibling `koblibs` checkout.

```bash
npm install
npm run dev      # http://localhost:5196, proxies /api to http://localhost:6766
npm run check    # svelte-check, zero errors and zero warnings
npm test         # vitest
npm run build    # SPA in build/, then scripts/check-bundle.mjs
```

`VITE_API_PROXY_TARGET` points the dev proxy at another API.
`scripts/shots.mjs` takes logged-in screenshots of any route at several widths.

**Deploying:** `Dockerfile` builds the image and `nginx.conf` serves it. The same image carries
kobapp's wasm build at `/player/` (`make player` copies it into `static/player`) and the Cast
receiver, `static/cast-receiver/`.

## How it is put together

- **Data comes straight from the API.** There is no mock layer and no fallback
  data. A page's `+page.ts` loads what it needs with `must()` (failures become
  the root error page) or `maybe()` (404 means "none"). Writes call the API and
  show its real result; a control whose endpoint doesn't exist isn't rendered.
- **`src/lib/api/`** is the client, one module per backend area.
  `routes.test.ts` parses the Rust router and fails if any wrapper calls a
  method and path the backend doesn't register.
- **Session** is the httpOnly `kobbler_session` cookie (same origin in dev via the
  Vite proxy, and behind the front nginx in production). `state/auth.svelte.ts`
  loads `/me`; a network failure or 5xx is "server unreachable", never
  "signed out". Kids and member profiles never see admin UI: check
  `auth.canManage` / `auth.isAdmin`.
- **Links** use `resolve()` from `$app/paths` or `link()` from
  `#lib/shell/link.js`. Both are typed against the route manifest, so a link
  to a route that doesn't exist fails `npm run check`. API `link` fields hold
  older addresses; map them with `appLink()`.
- **Old addresses**: `shell/legacy.ts` says where each page of the UI before this one lives now. The root
  `+layout.ts` redirects to it before any page's own gate runs, and search page hits use it too.
- **Live updates**: `state/events.svelte.ts` is the single SSE connection
  (`/api/v1/admin/events`) with reconnect. Subscribe with `on`/`onDebounced`
  and unsubscribe with `off` on destroy.
- **Search, notifications and jobs are layers, not pages.** `state/ui.svelte.ts` says what is
  open. Search is `shell/palette/` everywhere (full screen on phones): its scopes are in
  `scopes.ts`, and "Find new" asks the metadata providers. Top bar panels use
  `shell/Panel.svelte`. `/?search=dune&in=movies` and `/?notifications=1` link to them.

## Design rules

The shared rules, tokens and base classes live with the design system in
[`@koblibs/ui`](../../koblibs/README.md#svelte-package-koblibsui) (tokens, `base.css`, the
generic components). This app adds:

The target is kobapp on a big screen. Reference mocks: `../../redesign/v2-mocks/`.

1. Real artwork everywhere (`ui/Art.svelte`); the flat tint is only a fallback.
   Titles and meta sit inside the art on a bottom scrim. No type chips on posters.
2. Hero and detail pages use the title logo when there is one.
3. Admin work lives in a **Manage** tab on detail pages (`ManageCard`) and in the account
   menu (Downloads, Ingest, Wanted, Activity, Health, Settings). Kids and members never see
   either.
4. Status pills come from `media/status.ts` → `StatusPill`.
5. Rails (`ui/Rail.svelte`) end with an `ui/EndTile.svelte` "See all" tile, not a header link.
6. Tints come from `media/tint.ts`.

## Shared pieces

Names without a path come from `@koblibs/ui`.

| Need                                                            | Use                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hero on a detail page                                           | `ui/DetailHero.svelte` (+ `onDestroy(shell.runArtUnderBar())`)                                                                                                                                                                                                                                                                                                                                                       |
| A movie, show, season, episode or Discover title page           | `ui/TitlePage.svelte` (hero, tabs, panel), with `ui/FactGrid.svelte` for the facts under it                                                                                                                                                                                                                                                                                                                          |
| Episode lists and the season selector                           | `tv/EpisodeRow.svelte` in `tv/EpisodeGrid.svelte`, under `tv/SeasonPicker.svelte`; row states come from `tv/episodeView.ts`                                                                                                                                                                                                                                                                                          |
| Back links                                                      | `onclick={backClick}` from `shell/trail.ts`: steps back in history, so scroll is restored                                                                                                                                                                                                                                                                                                                            |
| Tabs                                                            | `Tabs` (Overview, Episodes/Versions, Manage)                                                                                                                                                                                                                                                                                                                                                                         |
| Poster / wide card, rails                                       | `ui/PosterCard`, `ui/WideCard`, `ui/Rail`, `ui/EndTile` with `media/tile.ts`                                                                                                                                                                                                                                                                                                                                         |
| Cast                                                            | `ui/PeopleRail.svelte`                                                                                                                                                                                                                                                                                                                                                                                               |
| Dialogs                                                         | `Modal`; confirmations via `Confirm`                                                                                                                                                                                                                                                                                                                                                                                 |
| Edit and create forms                                           | `EditorSheet`: artwork column (`ui/ArtUpload` uploads at once, `ui/ArtPick` holds a file until the title exists), fields in a grid (`label.wide` spans it), Save/Cancel footer, throw from `onSubmit` to show an error                                                                                                                                                                                               |
| Find a title across providers (Fix match, Add a title, To sort) | `identify/IdentifyDialog.svelte` around `identify/Identify.svelte`: one search over every enabled provider, results folded into one card per title, ticking several links every provider's id, "Title, summary and art from" picks the details source; `identify/add.ts` creates a title from the pick                                                                                                               |
| Place a file with a title: any source, the library, or by hand  | `identify/FindTitle.svelte` around `Identify` and `identify/LibrarySearch.svelte`                                                                                                                                                                                                                                                                                                                                    |
| Nothing left to do                                              | `EmptyState` (the "All sorted" state)                                                                                                                                                                                                                                                                                                                                                                                |
| A library list page                                             | `library/list/LibraryPage.svelte` with a `Section` (`library/movieList.ts`, `tv/list.ts`, `books/list.ts`): toolbar, rails, letters, selection, and an endless grid both ways that draws only what is near the screen. Everything the list is narrowed or ordered by lives in the URL (`list/query.ts`)                                                                                                              |
| A list that grows as it is scrolled                             | `ui/Endless.svelte` (`more` throws to show "Try again")                                                                                                                                                                                                                                                                                                                                                              |
| Settings pages                                                  | Three levels, all from the catalogue (`api/settings/catalog.json` via `settings/fields.ts`): `/settings`, a group (`settings/SectionCard.svelte`: the fields not marked `advanced`, plus `peeks.ts` for its state) and a topic (`topics.ts` ties its component to the data it loads; a section without an entry shows its catalogue fields). A topic's component is a `TopicPage` holding `Fields` and `SettingRow`s |
| A setting                                                       | `ConfigField` (catalogue) or `SettingField` (stored elsewhere): switches and selects save at once, boxes on Enter or leaving them, a refused change is put back with the reason. Config lives in `settings/config.svelte.ts`; topic loads depend on `TOPIC_DATA` so status lines follow a save                                                                                                                       |
| Settings search                                                 | `settings/find.ts` over the catalogue, rendered live by `SearchResults` in the settings layout                                                                                                                                                                                                                                                                                                                       |
| A page under the profile                                        | `profile/ProfilePage.svelte` with the catalogue id; add its route to `profile/pages.ts` and a `RowLink` on `/profile`                                                                                                                                                                                                                                                                                                |
| Edit a movie, show, book or audiobook                           | `library/editor/TitleEditor.svelte` with an adapter from `editor/videoAdapter.ts` or `editor/bookAdapter.ts`: tabs Details, Cast and crew (or Authors), Art, Fill from sources. Fill from sources is one row per field with a dropdown choosing whose value wins (Yours, each ticked match, or all of them combined for lists) and the chosen value previewed inline                                                 |
| Typed chips with suggestions (genres, other titles, authors)    | `library/editor/ChipsInput.svelte`                                                                                                                                                                                                                                                                                                                                                                                   |
| Cast and crew lists                                             | `library/editor/CreditsEditor.svelte` with `library/PersonPicker.svelte`                                                                                                                                                                                                                                                                                                                                             |
| Select many, act on them                                        | `BulkBar` (sticky bottom bar: two primary buttons, More as a menu or, on phones, `ActionSheet`), `longpress` to start selecting on touch, `ui/SelectDot.svelte` to start it with a mouse, `library/selection.ts` for shift-click runs                                                                                                                                                                                |
| Files of a media folder (To sort, and its page's Files tab)     | `settings/roots/sort/FileBrowser.svelte` over `SortRow`s: folder, title and problem trees in `groups.ts`, titles read from names in `guess.ts`, the episode preview in `plan.ts`                                                                                                                                                                                                                                     |
| Move a file to another title                                    | `library/MoveToTitle.svelte`                                                                                                                                                                                                                                                                                                                                                                                         |
| New title by hand                                               | `library/NewTitleSheet.svelte` (from the Add dialogs' "Add it by hand")                                                                                                                                                                                                                                                                                                                                              |
| Toasts                                                          | `toasts.show()` / `toasts.error(msg, err)`                                                                                                                                                                                                                                                                                                                                                                           |
| Release search / grab                                           | `acquire/ReleaseDialog.svelte`                                                                                                                                                                                                                                                                                                                                                                                       |
| The Live TV guide                                               | `livetv/GuideScreen.svelte` (stage and time grid) on wide screens, `livetv/PhoneGuide.svelte` (time ruler over `Lanes`) on phones, `livetv/IptvBrowse.svelte` for IPTV. Programmes go through `livetv/bundle.ts` first: it untangles overlaps and folds runs of short shows into one card. Stars use `livetv/follows.svelte.ts`                                                                                      |
| Ratings                                                         | `ui/Stars.svelte` (community on its own scale, yours 1–5)                                                                                                                                                                                                                                                                                                                                                            |
| Scores from TMDB, IMDb and Rotten Tomatoes                      | `ui/Scores.svelte`, each beside its `ui/SourceMark.svelte`                                                                                                                                                                                                                                                                                                                                                           |
| Play or Stream on a title page                                  | `player/stream/WatchButton.svelte` over a `StreamOutlook`, which looks for streams while the page is open and hands them to the player                                                                                                                                                                                                                                                                               |
| One pick from a list, in a toolbar or a sheet                   | `ui/Choice.svelte`, not a `<select>`                                                                                                                                                                                                                                                                                                                                                                                 |
| Formatting                                                      | `media/format.ts` (`joinMeta`, `formatRuntime`, `formatLeft`, `episodeLabel`, `dayTag`, `formatBytes`)                                                                                                                                                                                                                                                                                                               |

## Tests

Logic goes in plain `.ts` modules next to the component that uses it, with a
table-driven `*.test.ts`. Bug fixes start with a failing test.
