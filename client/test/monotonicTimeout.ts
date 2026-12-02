// SPDX-License-Identifier: GPL-3.0-or-later
// Mocha measures a test with `new Date()` and fails any test whose wall-clock duration exceeds the timeout. The
// system clock can jump by tens of seconds (WSL2), which failed 50 ms tests as "Timeout of 10000ms exceeded".
// Re-check such a timeout against a monotonic clock; a real timeout (the timer fired) is still reported.
// Loaded by the integration runner (suite/index.ts) and with `mocha --require` for the unit tests.
import Mocha from 'mocha';
import { performance } from 'perf_hooks';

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
