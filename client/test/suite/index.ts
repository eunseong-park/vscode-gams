// SPDX-License-Identifier: GPL-3.0-or-later
import * as fs from 'fs';
import * as path from 'path';
import Mocha from 'mocha';
import '../monotonicTimeout';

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
