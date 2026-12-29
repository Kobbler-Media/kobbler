Self-hosted media library (books, movies, TV). Kobo sync, Kindle delivery, web EPUB reader, optional automated acquisition via Kobload. API prefix `/api/v1/admin/` is historical — normal authenticated endpoints.

Machine-specific notes (your build box, your deployment hosts, your paths) do not belong here — put them in `CLAUDE.local.md` / `AGENTS.local.md`, which are gitignored.

## Session artifacts stay out of the tree

This tree is code plus real documentation. Handoff notes, results, prompts, findings and
investigation/status writeups (`HANDOFF-*`, `RESULTS-*`, `PROMPT-*`, `FINDINGS-*`, `PERF-*`,
`DISCUSSION-*`) are scratch — keep them outside the repo. Genuine reference docs (READMEs,
`docs/`, PORT-SPEC/API/RUNBOOK specs) stay in-repo.

## Build

- `make deps` — one-time setup for a fresh clone (npm install, ruff venv).
- `make` — fmt, lint, check, build, tests. Required before done.
- `make quick` — No tests. Use during dev.
- `make web` — Frontend only.
- `make sqlx-prepare` — Regenerate `.sqlx` cache after query/migration changes.

Warnings are errors (`lint-api` denies them). `--cfg tokio_unstable` is required and
`.cargo/config.toml` sets it for every cargo run — don't set `RUSTFLAGS` yourself: any other flag
set is a second full build of every dependency in `target/`.
Clippy `collapsible_if`: use let-chains, not nested `if let`.

`make` is expensive — use `make quick` during dev, `make` once at the end.

## Build requires Docker

`sqlx-check` starts the test DB via Docker. Stale cache → `make sqlx-prepare`.

`.sqlx/` holds 9 `job_status` entries owned by koblibs' `nats-jobs`, a dependency rather than a
workspace member. They are not stale — do not "prune" them. `sqlx-prepare`/`sqlx-check` pass
`--all` so the dep is force-recompiled and re-emits them every run; drop that flag and they vanish
and reappear at random.

A *failed* `sqlx-prepare` leaves `.sqlx` truncated — sqlx-cli empties the directory before it
compiles. Fix the build and re-run; never commit the wreckage.

## `config/kobbler.toml` is untracked instance state

It is live config, not source: compose bind-mounts `./config:/config` and the Settings UI rewrites
it on every save, so a tracked copy would carry each machine's hostnames and keys into the repo.
The template is `config/kobbler.toml.example` — add new keys there, never real values.

If `config/kobbler.toml` is missing, the API writes one from `FileConfig::default()` and boots
(`FileConfig::load_or_create`). On a fresh checkout still run
`cp config/kobbler.toml.example config/kobbler.toml` — the generated file has no comments.

## Nav sync (2 places)

New pages need `web-v2/src/lib/shell/nav.ts` (or a link from the page they belong to) and
`crates/search/src/static_pages.rs` → `get_static_pages()`. Bump `SEARCH_SCHEMA_VERSION` if search
fields changed.

## Patterns

- Tests in `api/tests/integration/`, one test binary: add a module and its `mod` line in `main.rs`, never a new top-level `api/tests/*.rs`. Filter with `cargo test --test integration <module>::`. Happy path + error + auth.
- Bug fixes are test-first: a failing test that reproduces the bug, then the fix.
- INSERT/UPDATE/DELETE via `crates/db/src/repositories/`.
- Jobs via `crates/jobs/src/handlers/`, not `tokio::spawn`. Use `enqueue_with_context()` for UI visibility.
- HTTP via `kobbler_core::http::new_client()`.
- sqlx: prefer `query!`/`query_as!` macros. Runtime `sqlx::query()` only for dynamic SQL.
- Backup: new tables → update `crates/acquire/src/backup.rs` `BACKUP_TABLES`.
- Schema changes: update `web-v2/src/lib/api/types.ts` and the area's client beside it.
- Frontend: `svelte-check` zero warnings.
- Comments are for non-obvious *why*, not for restating what the code does.

## Layout

- `api/` — the server binary: middleware, NATS workers and startup, plus the integration tests.
- `crates/` — the backend itself, in layers (below).
- `kobo-proxy/` — Kobo sync protocol proxy.
- `libs/stk-client/` — shared client crate.
- `web-v2/` — SvelteKit frontend, its image and nginx config, and the Cast receiver (`static/cast-receiver/`).
- `plugins/calibre/send_to_kobbler/` — Calibre "Send to Kobbler" plugin (Python).
- `docker/`, `docker-compose*.yml` — service definitions, including the optional GPU sidecars.
- `scripts/` — dev/ops helpers.

### Backend crates

Each crate may use only the ones above it; cargo rejects a cycle. Crates on the same line build
side by side.

| Crate | Holds |
|---|---|
| `core` | config, shared types and events, HTTP client, GPU lock, small helpers. No database. |
| `db` | `repositories/`, `migrations/`, the job queue (`queue`), types that queries return |
| `metadata` | TMDB, Hardcover and other providers, sidecars, ebook files, enrichment, LLM client |
| `media` | ffmpeg, streaming decisions, skip detection, analysis cache, TTS, audiobooks |
| `livetv` | tuners, guide, recording, IPTV sources |
| `search` | search backends and indexing, settings catalogue, Discover and For You lists |
| `acquire` | wanting and finding things: kobload, watcher, trackers, Plex, Kobo, notifications, backup |
| `app` | `AppState`, request auth, and operations that need them: playback, live sessions, ingest, deletion |
| `catalog` · `jobs` · `routes` | library and wanting endpoints · job handlers · every other endpoint |
| `chatbot` | the assistant and its endpoints; calls `catalog` handlers |
| `fixtures` | test data several crates share; dev-dependency only |

- Code goes in the highest crate that has what it needs. Something two crates need goes in the
  nearest crate below both, not in a re-export.
- Below `app`, take the pool, publisher or config as arguments. `AppState` starts at `app`.
- A job's payload type sits with whoever enqueues it, in `db::queue::payloads` if that is below `jobs`.
- A type and its trait impls must share a crate (`IntoResponse for X` lives beside `X`).
- Each endpoint crate registers its own endpoints in `router.rs`; `api` only merges them. An async
  body compiles where it is boxed, so routes listed in `api` would all compile there, one after another.
- Versions and features of every dependency live in the root `[workspace.dependencies]`; crates
  write `name.workspace = true`. A feature added in one crate alone rebuilds shared dependencies.
- Run cargo with `--workspace`, not `-p`: unchanged crates are free, while `-p` selects different
  dependency features and builds another copy of them.
- Past about 50k lines a crate is worth splitting: compile memory follows crate size.
- New crates log under their own name, so filter with `RUST_LOG=kobbler=debug` (a prefix), not `api=`.

## Related projects

kobbler (this), kobload, koblibs, koblem. All optional except koblibs, which supplies shared Rust
crates (`nats-jobs`, `kob-ffmpeg`, `kob-audio-norm`, `kob-gpu-gate`, `kob-ebook`) and the
`@koblibs/ui` npm package.
