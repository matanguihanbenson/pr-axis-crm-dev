#!/usr/bin/env node
/**
 * Prints the time each page takes to send its first byte and to finish, so two
 * runs can be compared without guessing.
 *
 * Usage:
 *   node scripts/time-pages.mjs http://127.0.0.1:3100 [runs]
 *
 * A signed-in session is read from TIME_PAGES_COOKIE (a raw Cookie header
 * value) when set. Public pages are measured without it.
 */
const base = process.argv[2] ?? "http://127.0.0.1:3000";
const runs = Number.parseInt(process.argv[3] ?? "3", 10) || 3;
const cookie = process.env.TIME_PAGES_COOKIE ?? "";

const paths = [
  "/login",
  "/contacts",
  "/companies",
  "/pipeline",
  "/invoices",
  "/quotes",
  "/reports",
  "/follow-ups",
  "/settings",
  "/visits",
];

async function once(url) {
  const start = performance.now();
  const response = await fetch(url, {
    redirect: "manual",
    headers: cookie ? { cookie } : {},
  });
  const headersAt = Math.round(performance.now() - start);
  await response.arrayBuffer();
  const doneAt = Math.round(performance.now() - start);
  return { status: response.status, headersAt, doneAt };
}

for (const path of paths) {
  const samples = [];
  for (let i = 0; i < runs; i += 1) samples.push(await once(`${base}${path}`));
  const first = samples[0];
  const bestHeaders = Math.min(...samples.map((s) => s.headersAt));
  const bestDone = Math.min(...samples.map((s) => s.doneAt));
  console.log(
    `${path.padEnd(14)} ${first.status}  first byte ${String(first.headersAt).padStart(5)} ms` +
      `  done ${String(first.doneAt).padStart(5)} ms` +
      `  best of ${runs}: first byte ${bestHeaders} ms, done ${bestDone} ms`,
  );
}
