import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";

// Bun's mock.module is process-wide, so one file's mocks change the next file's
// behaviour: the same gate passes alone and fails in a combined run. Each file
// therefore gets its own process, which is what makes the aggregate result
// trustworthy.
const files = readdirSync("tests")
  .filter((name) => name.endsWith(".test.mjs"))
  .sort();

// A test that touches the dev database waits on a server it does not own. Two
// files (core-crm, trigger-run-id) run past a minute on a good day, and a slow
// photo finish at 60 s turned a passing gate red, so a test limit is 120 s. The
// process gets 60 s more than the test: a file that hangs on startup or in a
// hook still ends, and the run names it instead of stalling.
const TEST_LIMIT_MS = 120_000;
const PROCESS_LIMIT_MS = TEST_LIMIT_MS + 60_000;
// One file at a time. The dev pooler allows 15 session clients and the pool it
// keeps open does not empty while a run is going, so two lanes reached that
// limit partway through and failed files that had no fault of their own
// (EMAXCONNSESSION, then "current transaction is aborted"): a run that had four
// real faults reported thirty. One lane is slower and honest. Raise this only
// with a larger pool, and check a full run twice before believing it. A file
// whose result depends on a figure no other test owns, such as a rate-limit
// count, a mail day limit, a booking cleanup sweep or the call claim, would
// read its neighbour's rows, so those files still run alone after the lane is
// done.
const LANES = 1;
const ALONE = [
  "admin-reports.test.mjs",
  "booking-page-limit.test.mjs",
  "businesses-add.test.mjs",
  "core-crm.test.mjs",
  "login-lockout-pair.test.mjs",
  "login-rate-limit.test.mjs",
  "module-features.test.mjs",
  "n8n-writeback-contact.test.mjs",
  "payments-paymongo.test.mjs",
  "payments-polar.test.mjs",
  "plan-downgrade-lock.test.mjs",
  "request-guard.test.mjs",
  "session-revoke-immediate.test.mjs",
  "support-audit.test.mjs",
  "telephony-webhook.test.mjs",
  "test-message.test.mjs",
  "trigger-run-id.test.mjs",
];

/** A mail file reads and spends the platform's own keys, day limits and reply
 * tokens, so two of them at once read each other's figures. */
const runsAlone = (file) => file.startsWith("mail-") || ALONE.includes(file);

function runFile(file) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      ["test", "--timeout", String(TEST_LIMIT_MS), `tests/${file}`],
      { env: process.env, stdio: ["ignore", "pipe", "pipe"] },
    );

    let output = "";
    let stopped = false;
    const timer = setTimeout(() => {
      stopped = true;
      child.kill("SIGKILL");
    }, PROCESS_LIMIT_MS);

    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.on("data", (chunk) => {
      output += chunk;
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      process.stdout.write(`\n== ${file}\n${output}`);
      if (stopped) {
        process.stdout.write(
          `!! ${file} did not finish in ${PROCESS_LIMIT_MS / 1000} s and was stopped.\n`,
        );
      }
      resolve({ file, ok: code === 0 && !stopped, stopped });
    });
  });
}

const shared = files.filter((file) => !runsAlone(file));
const alone = files.filter((file) => runsAlone(file));
const queue = [...shared];
const failures = [];
const hung = [];

async function lane() {
  for (;;) {
    const file = queue.shift();
    if (!file) return;
    const result = await runFile(file);
    if (!result.ok) failures.push(result.file);
    if (result.stopped) hung.push(result.file);
  }
}

await Promise.all(Array.from({ length: LANES }, lane));

for (const file of alone) {
  const result = await runFile(file);
  if (!result.ok) failures.push(result.file);
  if (result.stopped) hung.push(result.file);
}

failures.sort();
process.stdout.write(
  `\n${files.length - failures.length}/${files.length} test files passed.\n`,
);
if (hung.length > 0) {
  process.stdout.write(`Stopped for running too long: ${hung.join(", ")}\n`);
}
if (failures.length > 0) {
  process.stdout.write(`Failed: ${failures.join(", ")}\n`);
  process.exit(1);
}
