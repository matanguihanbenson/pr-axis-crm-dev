# Browser checks run on the production build

The dev server leaves every client page on the skeleton in this environment.
Use the production build instead.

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

Sign in as `client.test@pr-axis.dev` / `Pr-Axis-Client-2026`.

## Preview panel caveat

The preview browser pauses timers and animations, so screenshots show a still
frame and can be one step behind. Read the live DOM with `preview_debug`
`evaluate` for the current text, and fetch a page with `fetch()` to see the
server-rendered HTML.

## Network

This machine cannot reach `api.resend.com` or `api.polar.sh`, so a connection
test here always answers "The service could not be reached." That is the
network, not the key.
