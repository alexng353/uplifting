import { Glob } from "bun";

// Bun module mocks persist across files. Native-component tests need their own
// process so a screen's mock cannot replace another test's storage or hooks.
const files = [...new Glob("apps/mobile/**/*.test.{ts,tsx}").scanSync(".")].sort();
let failures = 0;
for (const file of files) {
  const child = Bun.spawn([process.execPath, "test", file], {
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await child.exited) !== 0) failures++;
}
console.log(`${files.length} mobile test files; ${failures} failed.`);
process.exitCode = failures ? 1 : 0;
