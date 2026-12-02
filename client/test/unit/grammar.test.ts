// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';

// The `compile-vars` rules of the generated TextMate grammar (gen_tmlanguage.rs), checked with JS regular
// expressions: these rules use no Oniguruma-only syntax apart from a leading `(?i)`.
describe('TextMate grammar: compile-time variables', () => {
  const g = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../syntaxes/gams.tmLanguage.json'), 'utf8')) as {
    repository: Record<string, { patterns?: Array<{ name?: string; match?: string }> }>;
  };
  const rules = g.repository['compile-vars'].patterns!.map((p) => {
    const ci = p.match!.startsWith('(?i)');
    return { name: p.name!, re: new RegExp(ci ? p.match!.slice(4) : p.match!, ci ? 'iy' : 'y') };
  });
  /** The `[text, scope]` matches at each `%` of `line`, first rule wins (like TextMate at one position). */
  const scan = (line: string): Array<[string, string]> => {
    const out: Array<[string, string]> = [];
    for (let i = 0; i < line.length; i++) {
      if (line[i] !== '%') continue;
      for (const r of rules) {
        r.re.lastIndex = i;
        const m = r.re.exec(line);
        if (m) {
          out.push([m[0], r.name]);
          i += m[0].length - 1;
          break;
        }
      }
    }
    return out;
  };
  const user = 'variable.other.compile-time.gams';

  it('named parameters need the closing %', () => {
    assert.deepStrictEqual(scan('Set k / %lbl% /;'), [['%lbl%', user]]);
    assert.deepStrictEqual(scan('Set k / %lbl /;'), []);
  });
  it('positional parameters take all digits and have no closing % (Studio 1.26.1)', () => {
    assert.deepStrictEqual(scan('Set k / %1 /;'), [['%1', user]]);
    assert.deepStrictEqual(scan('Set k / %34 /;'), [['%34', user]]);
    assert.deepStrictEqual(scan("$call 'run%2%system.dirsep%x'"), [
      ['%2', user],
      ['%system.dirsep%', 'support.variable.system.compile-time.gams'],
    ]);
  });
});
