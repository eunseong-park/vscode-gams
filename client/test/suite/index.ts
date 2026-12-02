// SPDX-License-Identifier: GPL-3.0-or-later
import * as fs from 'fs';
import * as path from 'path';
import Mocha from 'mocha';
import { performance } from 'perf_hooks';

// Mocha measures a test with `new Date()` and fails any test whose wall-clock duration exceeds the timeout. The
// system clock can jump by tens of seconds (WSL2), which failed 50 ms tests as "Timeout of 10000ms exceeded".
// Re-check such a timeout against a monotonic clock; a real timeout (the timer fired) is still reported.
const runnableRun = Mocha.Runnable.prototype.run;
Mocha.Runnable.prototype.run = function (this: Mocha.Runnable, fn: (err?: unknown) => void) {
  const t0 = performance.now();
  return runnableRun.call(this, (err?: unknown) => {
    const elapsed = performance.now() - t0;
    if ((err as { code?: string } | undefined)?.code === 'ERR_MOCHA_TIMEOUT' && !this.timedOut && elapsed < this.timeout()) err = undefined;
    this.duration = Math.round(elapsed);
    fn(err);
  });
} as typeof runnableRun;

export function run(): Promise<void> {
  // 10 s default: a real VS Code (extension host, language server) can be slow to answer; long tests set their own
  const mocha = new Mocha({ ui: 'tdd', color: true, timeout: 10000 });
  // GAMS_TEST_GREP=<regex> runs only the matching tests (e.g. suites that need no GAMS run)
  if (process.env.GAMS_TEST_GREP) mocha.grep(new RegExp(process.env.GAMS_TEST_GREP));
  for (const f of fs.readdirSync(__dirname).filter((n) => n.endsWith('.test.js'))) {
    mocha.addFile(path.resolve(__dirname, f));
  }
  return new Promise((resolve, reject) => {
    mocha.run((failures) => (failures ? reject(new Error(`${failures} tests failed.`)) : resolve()));
  });
}
