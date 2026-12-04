// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { conflictingAssociations, describeConflicts, languageByExtension, withoutPatterns } from '../../src/migrate/associations';

const ROOT = path.join(__dirname, '../../..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const own = languageByExtension(pkg.contributes.languages);

describe('files.associations check', () => {
  it('maps our extensions to our languages', () => {
    assert.strictEqual(own.get('.lst'), 'gams-lst');
    assert.strictEqual(own.get('.gms'), 'gams');
    assert.strictEqual(own.get('.inc'), 'gams-inc');
  });

  it('reports *.lst -> gams, not mappings that agree with ours', () => {
    const c = conflictingAssociations({ '*.lst': 'gams', '*.gms': 'gams', '*.rmd': 'markdown' }, own);
    assert.deepStrictEqual(c, [{ pattern: '*.lst', mapped: 'gams', own: 'gams-lst' }]);
  });

  it('matches the extension case-insensitively and reports other GAMS file types', () => {
    const c = conflictingAssociations({ '*.LST': 'gams', '*.inc': 'gams' }, own);
    assert.deepStrictEqual(c.map((x) => x.pattern), ['*.LST', '*.inc']);
  });

  it('leaves deliberate non-GAMS mappings, globs with folders and unknown extensions alone', () => {
    const c = conflictingAssociations(
      { '*.inc': 'pascal', '**/out/*.lst': 'gams', 'model.lst': 'gams', '*.txt': 'gams', '*.lst': 42 },
      own,
    );
    assert.deepStrictEqual(c, []);
    assert.deepStrictEqual(conflictingAssociations(undefined, own), []);
  });

  it('removes only the given patterns', () => {
    assert.deepStrictEqual(withoutPatterns({ '*.lst': 'gams', '*.gms': 'gams', '*.rmd': 'markdown' }, ['*.lst']), {
      '*.gms': 'gams',
      '*.rmd': 'markdown',
    });
  });

  it('explains the listing consequence', () => {
    const t = describeConflicts([{ pattern: '*.lst', mapped: 'gams', own: 'gams-lst' }], 'user');
    assert.match(t, /"\*\.lst": "gams"/);
    assert.match(t, /GAMS Listing view/);
    assert.match(t, /this mapping\?$/);
  });
});
