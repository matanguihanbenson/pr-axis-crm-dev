import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";

// Bun's mock.module is process-wide, so one file's mocks change the next file's
// behaviour: the same gate passes alone and fails in a combined run. Each file
// therefore gets its own process, which is what makes the aggregate result
// trustworthy.
const files = readdirSync("tests")
  .filter((name) => name.endsWith(".test.mjs"))
  .sort();

const failures = [];

for (const file of files) {
  process.stdout.write(`\n== ${file}\n`);
  const run = spawnSync(
    process.execPath,
    ["test", "--timeout", "60000", `tests/${file}`],
    { stdio: "inherit", env: process.env },
  );
  if (run.status !== 0) failures.push(file);
}

process.stdout.write(
  `\n${files.length - failures.length}/${files.length} test files passed.\n`,
);
if (failures.length > 0) {
  process.stdout.write(`Failed: ${failures.join(", ")}\n`);
  process.exit(1);
}
