# kobbler web-v2

The kobbler web UI rebuilt on the kobapp look: art first, one obvious action per
screen, admin features one click away instead of on the page. SvelteKit 3
(adapter-static SPA), Svelte 5 runes, TypeScript 6, Vite 8, `@koblibs/ui` from
the sibling `koblibs` checkout. It replaces `web/` once it reaches parity.

```bash
npm install
npm run dev      # http://localhost:5196, proxies /api to http://localhost:6766
npm run check    # svelte-check, zero errors and zero warnings
npm test         # vitest
npm run build    # SPA in build/, then scripts/check-bundle.mjs
```

`VITE_API_PROXY_TARGET` points the dev proxy at another API.
`scripts/shots.mjs` takes logged-in screenshots of any route at several widths.

**Deploying:** there's no image of its own. `web/Dockerfile` builds this app beside
the classic one, and `web/nginx.conf` serves whichever the `kobbler_ui` cookie picks
(`v2` gets this app; anything else gets the classic one). Each app's profile page
has the switch. Cutover means flipping the map's default in `web/nginx.conf`.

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
  to a route that doesn't exist fails `npm run check`. Never hand-build
  `/v2/...` paths. API `link` fields hold web v1 paths; map them with
  `appLink()`.
- **Live updates**: `state/events.svelte.ts` is the single SSE connection
  (`/api/v1/admin/events`) with reconnect. Subscribe with `on`/`onDebounced`
  and unsubscribe with `off` on destroy.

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

| Need                                                            | Use                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hero on a detail page                                           | `ui/DetailHero.svelte` (+ set `shell.overArt = true`, `shell.reset()` on destroy)                                                                                                                                                                                                                                                                                    |
| Tabs                                                            | `Tabs` (Overview, Episodes/Versions, Manage)                                                                                                                                                                                                                                                                                                                         |
| Poster / wide card, rails                                       | `ui/PosterCard`, `ui/WideCard`, `ui/Rail`, `ui/EndTile` with `media/tile.ts`                                                                                                                                                                                                                                                                                         |
| Cast                                                            | `ui/PeopleRail.svelte`                                                                                                                                                                                                                                                                                                                                               |
| Dialogs                                                         | `Modal`; confirmations via `Confirm`                                                                                                                                                                                                                                                                                                                                 |
| Edit and create forms                                           | `EditorSheet`: artwork column (`ui/ArtUpload` uploads at once, `ui/ArtPick` holds a file until the title exists), fields in a grid (`label.wide` spans it), Save/Cancel footer, throw from `onSubmit` to show an error                                                                                                                                               |
| Find a title across providers (Fix match, Add a title, To sort) | `identify/IdentifyDialog.svelte` around `identify/Identify.svelte`: one search over every enabled provider, results folded into one card per title, ticking several links every provider's id, "Title, summary and art from" picks the details source; `identify/add.ts` creates a title from the pick                                                               |
| Nothing left to do                                              | `EmptyState` (the "All sorted" state)                                                                                                                                                                                                                                                                                                                                |
| Settings pages                                                  | `SectionCard {...section(id)}` (wording from the catalogue via `settings/fields.ts`), `SettingRow`, `Switch`, `ActionRow`, `ConfigSection` for catalogue fields; `SettingsSearch {...settingsSearch}`                                                                                                                                                                |
| Edit a movie, show, book or audiobook                           | `library/editor/TitleEditor.svelte` with an adapter from `editor/videoAdapter.ts` or `editor/bookAdapter.ts`: tabs Details, Cast and crew (or Authors), Art, Fill from sources. Fill from sources is one row per field with a dropdown choosing whose value wins (Yours, each ticked match, or all of them combined for lists) and the chosen value previewed inline |
| Typed chips with suggestions (genres, other titles, authors)    | `library/editor/ChipsInput.svelte`                                                                                                                                                                                                                                                                                                                                   |
| Cast and crew lists                                             | `library/editor/CreditsEditor.svelte` with `library/PersonPicker.svelte`                                                                                                                                                                                                                                                                                             |
| Select many, act on them                                        | `BulkBar` (sticky bottom bar: two primary buttons, More as a menu or, on phones, `ActionSheet`), `longpress` to start selecting on touch, `library/selection.ts` for shift-click runs                                                                                                                                                                                |
| Move a file to another title                                    | `library/MoveToTitle.svelte`                                                                                                                                                                                                                                                                                                                                         |
| New title by hand                                               | `library/NewTitleSheet.svelte` (from the Add dialogs' "Add it by hand")                                                                                                                                                                                                                                                                                              |
| Toasts                                                          | `toasts.show()` / `toasts.error(msg, err)`                                                                                                                                                                                                                                                                                                                           |
| Release search / grab                                           | `acquire/ReleaseDialog.svelte`                                                                                                                                                                                                                                                                                                                                       |
| Ratings                                                         | `ui/Stars.svelte` (community on its own scale, yours 1–5)                                                                                                                                                                                                                                                                                                            |
| Formatting                                                      | `media/format.ts` (`joinMeta`, `formatRuntime`, `formatLeft`, `episodeLabel`, `dayTag`, `formatBytes`)                                                                                                                                                                                                                                                               |

## Tests

Logic goes in plain `.ts` modules next to the component that uses it, with a
table-driven `*.test.ts`. Bug fixes start with a failing test.
