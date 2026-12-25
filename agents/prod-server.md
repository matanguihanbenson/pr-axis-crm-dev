# Browser checks run on the production build

Use the production build for browser checks. A skeleton on screen is almost
always the hidden Browser panel, not the server; read "What the loading
skeleton was" below first.

## Start it

```
# 1. Make sure nothing else serves 3000 (a dev server deletes .next when it stops).
MSYS2_ARG_CONV_EXCL='*' netstat -ano | grep ":3000" | grep LISTEN
MSYS2_ARG_CONV_EXCL='*' taskkill /PID <pid> /F /T

# 2. Build with no server running, or the build breaks on locked files.
rm -rf .next
NODE_OPTIONS= npm run build      # about 6 minutes
ls .next/BUILD_ID                # must exist

# 3. Start only after BUILD_ID exists.
"$FREEBUFF_BUN" run start -- --port 3000 --hostname 127.0.0.1
```

Check the start log for `Ready` and `curl http://127.0.0.1:3000/login` for 200.
If the log says `Could not find a production build`, another process removed
`.next`: stop it, rebuild, start again.

Sign in as `client.test@pr-axis.dev` / `PrAxis-Client-2026`. Running
`npm run seed:dev` rewrites the dev logins and prints them in
`.local/dev-accounts.md`; read that file when a sign-in says the password is
incorrect instead of guessing.

When another chat is building, wait for `.next/BUILD_ID` before you start the
server, and use a free port such as `--port 3005` if 3000 is taken.

## What the loading skeleton was

1. The app is fine. The page content arrives in a `<template>` and React swaps it in from `requestAnimationFrame`; when the Browser panel is closed or its window is hidden, Chromium never runs that frame, so the skeleton stays and screenshots fail.
2. So the skeleton means "the browser surface is not on screen", not a damaged build, a blocked script or a broken page: the hosted site showed it too, with no console errors, and `$RV($RB)` in `preview_debug` revealed the full page at once.
3. Keep the Browser panel open and visible before you trust a skeleton; a real failure instead shows an error page, a console error or a failed request.
4. Steps to a painted local server: no other server on 3000, `rm -rf .next`, `NODE_OPTIONS= npm run build`, wait for `.next/BUILD_ID`, `"$FREEBUFF_BUN" run start -- --port 3000 --hostname 127.0.0.1`, sign in, then read the page with the panel visible.
5. Signed-out requests log `[app_context_unavailable] 42501 permission denied for function app_context`; it does not stop a page from painting.

## Network

This machine cannot reach `api.resend.com` or `api.polar.sh`, so a connection
test here always answers "The service could not be reached." That is the
network, not the key.
