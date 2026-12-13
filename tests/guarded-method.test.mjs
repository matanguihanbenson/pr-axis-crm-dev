import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  checkDeclaredSize,
  guardedRouteFor,
  requestNeedsDeclaredSize,
  routeCoversMethod,
} from "../lib/http/guarded-routes.ts";

test("a page route is guarded for a method its handler does not export", () => {
  const route = guardedRouteFor("/client-preview/example-slug");
  assert.ok(route, "the path must match the table");
  assert.equal(routeCoversMethod(route, "GET"), true);
  assert.equal(routeCoversMethod(route, "POST"), false);
  assert.equal(
    requestNeedsDeclaredSize(route, "POST"),
    true,
    "a POST still carries a body that must be declared",
  );

  const missing = checkDeclaredSize(route, "POST", new Headers());
  assert.equal(missing, "length_required");

  const withBody = checkDeclaredSize(route, "POST", new Headers({ "content-length": "10" }));
  assert.equal(withBody, "too_large", "a page route has no body budget");

  assert.equal(
    checkDeclaredSize(route, "GET", new Headers({ "content-length": "10" })),
    null,
    "a GET is unchanged",
  );
});

test("the API rules are unchanged for the method each route exports", () => {
  const route = guardedRouteFor("/api/n8n/log");
  assert.ok(route);
  assert.equal(checkDeclaredSize(route, "POST", new Headers()), "length_required");
  assert.equal(
    checkDeclaredSize(route, "POST", new Headers({ "content-length": String(65 * 1024) })),
    "too_large",
  );
  assert.equal(checkDeclaredSize(route, "POST", new Headers({ "content-length": "120" })), null);
  assert.equal(
    checkDeclaredSize(route, "POST", new Headers({ "transfer-encoding": "chunked" })),
    "length_required",
  );
  assert.equal(
    guardedRouteFor("/some-unlisted-page"),
    null,
    "a path outside the table is not touched",
  );
});

test("the arrival check uses the method rule instead of a method match", () => {
  const guard = readFileSync("lib/http/route-guard.ts", "utf8");
  assert.match(guard, /requestNeedsDeclaredSize\(route, method\)/);
  assert.match(guard, /checkDeclaredSize\(route, method, headers\)/);
  assert.doesNotMatch(
    guard,
    /guardedRouteFor\(pathname, method\)/,
    "a path must not leave the guard by changing method",
  );

  const proxy = readFileSync("proxy.ts", "utf8");
  assert.match(proxy, /precheckGuardedRoute\(request\.headers, request\.method, pathname\)/);
});
