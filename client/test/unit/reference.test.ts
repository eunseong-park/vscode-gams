// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import * as path from 'path';
import { buildGamsArgs, resolveDefaultFileParams, windowsCommandLine, withReference } from '../../src/run/gamsProcess';

describe('withReference', () => {
  const gms = path.join('/w', 'mini.gms');
  it('appends rf="<stem>.ref" when the user set nothing', () => {
    const base = buildGamsArgs(gms, [], false);
    const r = withReference(base, gms, '/w');
    assert.strictEqual(r.args[r.args.length - 1], 'rf="mini.ref"');
    assert.strictEqual(r.refPath, path.resolve('/w', 'mini.ref'));
  });
  it('keeps a user supplied reference / rf parameter', () => {
    for (const p of ['rf=my.ref', 'Reference=my.ref', 'rf="my"']) {
      const base = buildGamsArgs(gms, [p], false);
      const r = withReference(base, gms, '/w');
      assert.deepStrictEqual(r.args, base);
      assert.strictEqual(r.refPath, path.resolve('/w', path.extname(p) ? 'my.ref' : 'my.ref'));
    }
  });
  it('adds no reference file when told not to (Run with, Reference File Creation off)', () => {
    const base = buildGamsArgs(gms, [], false);
    const r = withReference(base, gms, '/w', [], false);
    assert.deepStrictEqual(r.args, base);
    const own = withReference(buildGamsArgs(gms, ['rf=my.ref'], false), gms, '/w', [], false);
    assert.ok(own.args.includes('rf=my.ref'), 'a given rf parameter is kept');
  });
  it('treats default as <stem>.ref', () => {
    const r = withReference(buildGamsArgs(gms, ['rf=default'], false), gms, '/w');
    assert.strictEqual(r.refPath, path.resolve('/w', 'mini.ref'));
  });
});

describe('resolveDefaultFileParams (Studio analyzeParameters "default" handling)', () => {
  it('replaces default for GDX/RF/PF with <stem>.<ext> and keeps other values', () => {
    const out = resolveDefaultFileParams(['GDX=default', 'RF="default"', 'pf=default', 'gdx2=default', 'lo=3', 'gdx=my.gdx'], 'mini');
    assert.deepStrictEqual(out, ['GDX="mini.gdx"', 'RF="mini.ref"', 'pf="mini.pf"', 'gdx2=default', 'lo=3', 'gdx=my.gdx']);
  });
  it('withReference resolves RF=default and honours filestem', () => {
    const r = withReference(['RF=default', 'filestem=abc', 'GDX=default'], '/w/mini.gms', '/w');
    assert.deepStrictEqual(r.args, ['RF="abc.ref"', 'filestem=abc', 'GDX="abc.gdx"']);
    assert.strictEqual(r.refPath, path.resolve('/w', 'abc.ref'));
  });
});

describe('windowsCommandLine (Studio setNativeArguments on Windows)', () => {
  it('keeps GAMS quoting verbatim instead of C-runtime escaping', () => {
    const cl = windowsCommandLine(['d:\\non-active\\steel-market-model\\gams\\trade.gms', 'logoption=3', 'ide=1', 'rf="trade.ref"']);
    assert.strictEqual(cl, 'd:\\non-active\\steel-market-model\\gams\\trade.gms logoption=3 ide=1 rf="trade.ref"');
  });
  it('quotes paths and values with blanks like Studio', () => {
    const cl = windowsCommandLine(['C:\\My Models\\a b.gms', 'gdx=C:\\out dir\\x.gdx', '--name=two words', 'o="C:\\x y\\a.lst"', '"already quoted"']);
    assert.strictEqual(cl, '"C:\\My Models\\a b.gms" gdx="C:\\out dir\\x.gdx" --name="two words" o="C:\\x y\\a.lst" "already quoted"');
  });
});

describe('gamsconfig.yaml output locations (Studio 038c3801)', () => {
  const gms = path.join('/w', 'mini.gms');
  it('honours a config reference and curdir without appending rf', () => {
    const r = withReference(buildGamsArgs(gms, [], false), gms, '/w', ['curdir=out', 'reference=r.ref', 'gdx=x.gdx']);
    assert.ok(!r.args.some((a) => /^rf=/i.test(a)));
    assert.strictEqual(r.refPath, path.resolve('/w', 'out', 'r.ref'));
    assert.strictEqual(r.paths.gdx, path.resolve('/w', 'out', 'x.gdx'));
  });
  it('lets the command line override the config', () => {
    const r = withReference(buildGamsArgs(gms, ['rf=c.ref', 'gdx=c.gdx'], false), gms, '/w', ['reference=r.ref', 'gdx=x.gdx']);
    assert.strictEqual(r.refPath, path.resolve('/w', 'c.ref'));
    assert.strictEqual(r.paths.gdx, path.resolve('/w', 'c.gdx'));
  });
  it('appends rf next to the config curdir and honours a config filestem', () => {
    const r = withReference(buildGamsArgs(gms, [], false), gms, '/w', ['cdir=out', 'filestem=abc', 'gdx=default']);
    assert.strictEqual(r.refPath, path.resolve('/w', 'out', 'abc.ref'));
    assert.strictEqual(r.paths.gdx, path.resolve('/w', 'out', 'abc.gdx'));
  });
});
