// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import {
  detectEquationPattern, EQUATION_SNIPPET, equationSnippetText, escapeSnippetText, findSnippetBody, prefillFirstPlaceholder, SnippetDef,
} from '../../src/edit/snippetCore';

const file = path.resolve(__dirname, '../../../snippets/gams.json');
const defs = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, SnippetDef>;
const prefixes = (d: SnippetDef) => (Array.isArray(d.prefix) ? d.prefix : [d.prefix]);

/** Placeholder numbers of a snippet body (without escaped `\$`), in text order. */
function tabstops(body: string): number[] {
  const out: number[] = [];
  for (const m of body.matchAll(/\\[\s\S]|\$\{(\d+)|\$(\d+)/g)) {
    const n = m[1] ?? m[2];
    if (n !== undefined) out.push(Number(n));
  }
  return out;
}

describe('snippets/gams.json', () => {
  it('has the built-in Studio triggers (76 with the generated Free variants; `..` is offered by the provider)', () => {
    assert.strictEqual(Object.keys(defs).length, 75);
    for (const t of ['Set1', 'Set2', 'Singleton Set1', 'Free Variable1', 'Free Variable2', 'Table2', 'embeddedCode', '$onEcho', '$ifThen', 'solve', 'power']) {
      assert.ok(findSnippetBody(defs, t), t);
    }
  });

  it('triggers are unique case-insensitively and bodies are non-empty', () => {
    const seen = new Set<string>();
    for (const d of Object.values(defs)) {
      assert.ok(d.body.length > 0);
      for (const p of prefixes(d)) {
        assert.ok(!seen.has(p.toLowerCase()), `duplicate ${p}`);
        seen.add(p.toLowerCase());
      }
    }
  });

  it('every body starts its tab stops at 1 and has no unescaped dollar commands', () => {
    for (const d of Object.values(defs)) {
      const body = Array.isArray(d.body) ? d.body.join('\n') : d.body;
      // a literal `$word` would be read as a variable by VS Code
      assert.ok(!/(^|[^\\])\$[A-Za-z_]/.test(body), `unescaped dollar in ${prefixes(d)[0]}`);
      const stops = tabstops(body);
      assert.ok(stops.includes(1), prefixes(d)[0]);
    }
  });

  it('keeps the placeholder order and final positions of Studio', () => {
    assert.strictEqual(findSnippetBody(defs, 'repeat'), 'repeat (\n   ${2:statement};$0\nuntil ${1:condition} );');
    assert.strictEqual(findSnippetBody(defs, 'while'), 'while (${1:condition},\n   ${2:statement};$0\n);');
    assert.strictEqual(findSnippetBody(defs, 'solve'), 'solve ${1:modelName} using ${2:lp} minimizing ${3:objVar};$0');
    assert.strictEqual(findSnippetBody(defs, '$onEcho'), '\\$onEcho > ${1:file}\n${2:output}$0\n\\$offEcho');
    assert.strictEqual(findSnippetBody(defs, 'Alias'), 'Alias (${1:v1}, ${2:v2});$0');
  });

  it('applies Studio\'s [n] substitutions and the Free variants of Variable', () => {
    const t1 = findSnippetBody(defs, 'Table1')!;
    assert.ok(t1.includes('${8:a}') && t1.includes('${12:b}') && !t1.includes('['), t1);
    assert.strictEqual(findSnippetBody(defs, 'Free Variable1'), findSnippetBody(defs, 'Variable1')!.replace(/^Variable/, 'Free Variable'));
    assert.strictEqual(findSnippetBody(defs, 'FREE variable2')?.startsWith('Free Variable'), true); // case-insensitive lookup
    assert.strictEqual(findSnippetBody(defs, 'nonexistent'), undefined);
  });
});

describe('Studio ".." pattern', () => {
  const tpl = EQUATION_SNIPPET;

  it('is not a native snippet (it would only replace the dots)', () => {
    assert.strictEqual(findSnippetBody(defs, '..'), undefined);
  });

  it('the equation snippet is Studio\'s', () => {
    assert.strictEqual(tpl, '${1:eq}.. ${2:stm1} =${3:e}= ${4:stm2};$0');
  });

  it('keeps the typed name and starts at the next placeholder', () => {
    assert.strictEqual(equationSnippetText(tpl, 'balance'), 'balance.. ${1:stm1} =${2:e}= ${3:stm2};$0');
    assert.strictEqual(equationSnippetText(tpl, 'cost(i,j)'), 'cost(i,j).. ${1:stm1} =${2:e}= ${3:stm2};$0');
  });

  it('prefill handles bare tab stops, escapes and special characters in the value', () => {
    assert.strictEqual(prefillFirstPlaceholder('$1 and $2 and ${3} \\$4 $0', 'a$b'), 'a\\$b and $1 and ${2} \\$4 $0');
    assert.strictEqual(escapeSnippetText('a}\\$'), 'a\\}\\\\\\$');
  });

  it('detects name.. and name(args).. at the start of a statement', () => {
    assert.deepStrictEqual(detectEquationPattern('eq..'), { start: 0, name: 'eq' });
    assert.deepStrictEqual(detectEquationPattern('   eq1_a..'), { start: 3, name: 'eq1_a' });
    assert.deepStrictEqual(detectEquationPattern('  cost(i,j)..'), { start: 2, name: 'cost(i,j)' });
    assert.deepStrictEqual(detectEquationPattern('x = 1; balance..'), { start: 7, name: 'balance' });
  });

  it('does not trigger on three dots, qualified names, comments or other contexts', () => {
    assert.strictEqual(detectEquationPattern('eq...'), undefined);
    assert.deepStrictEqual(detectEquationPattern('..'), { start: 0, name: '' });
    assert.deepStrictEqual(detectEquationPattern('x = 1;  ..'), { start: 8, name: '' });
    assert.strictEqual(equationSnippetText(tpl, ''), tpl);
    assert.strictEqual(detectEquationPattern('a.b..'), undefined);
    assert.strictEqual(detectEquationPattern('* eq..'), undefined);
    assert.strictEqual(detectEquationPattern('x = y eq..'), undefined);
    assert.strictEqual(detectEquationPattern('eq.'), undefined);
    assert.strictEqual(detectEquationPattern('eq.. '), undefined);
  });
});
