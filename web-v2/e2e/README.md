# Browser checks

Opens every page of the new web UI in a real browser, on a desktop and a phone screen, and tries
the everyday actions.

```bash
npx playwright install chromium   # once
KOBBLER_EMAIL=… KOBBLER_PASSWORD=… make smoke-web-v2 KOBBLER_URL=https://kobbler.example
```

By default nothing on the server changes: every request that could write is stopped in the browser,
so it is safe to point at a library in use. `KOBBLER_WRITE=1` adds the checks that mark things
watched, change the watchlist, and open the player and reader; use it on a test server.

`player.spec.ts` checks how far a thumb has to reach in the player at five phone and tablet sizes. It
answers the server's requests itself, so it needs no account and only a running web UI:

```bash
KOBBLER_URL=http://localhost:5196 npx playwright test --project=player
```

Pages are found by reading `src/routes`, so a new page with an id in its address fails until
`library.ts` says where to find one. A page the library has nothing for is skipped and says why.
The report, with a screenshot and trace of each failure, is in `e2e/report`.
