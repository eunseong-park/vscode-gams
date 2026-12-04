// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import { flagsFromBits, flagsToBits, runWithFromText, withRunFlags } from '../../src/options/runFlags';

describe('run flags', () => {
  const all = { gdx: true, ref: true, profile: true };
  it('adds Studio defaults', () => {
    assert.deepStrictEqual(withRunFlags(['lo=3'], all, false), ['GDX=default', 'RF=default', 'Profile=300', 'lo=3']);
  });
  it('does not override user keys', () => {
    assert.deepStrictEqual(withRunFlags(['gdx=a.gdx', 'RF=x', 'profile=1'], all, false), ['gdx=a.gdx', 'RF=x', 'profile=1']);
  });
  it('compile has no profile', () => {
    assert.deepStrictEqual(withRunFlags([], all, true), ['GDX=default', 'RF=default']);
  });
  it('bits', () => {
    assert.strictEqual(flagsToBits(flagsFromBits(5)), 5);
    assert.deepStrictEqual(flagsFromBits(2), { gdx: false, ref: true, profile: false });
  });
  it('Run with from a parameter text (prompt or command argument)', () => {
    const f = { gdx: true, ref: false, profile: false };
    assert.deepStrictEqual(runWithFromText('  lo=3  --x=1 ', f, false), { params: ['GDX=default', 'lo=3', '--x=1'], profile: false, reference: false });
    assert.deepStrictEqual(runWithFromText('gdx=out.gdx', f, false), { params: ['gdx=out.gdx'], profile: false, reference: false });
    assert.deepStrictEqual(runWithFromText('', { ...f, gdx: false }, false), { params: [], profile: false, reference: false });
    // profiling runs the profiler (which adds Profile=300 itself), not a parameter of a normal run
    assert.deepStrictEqual(runWithFromText('lo=3', { ...f, profile: true }, false), { params: ['GDX=default', 'lo=3'], profile: true, reference: false });
    assert.deepStrictEqual(runWithFromText('lo=3', { gdx: false, ref: true, profile: true }, true), { params: ['RF=default', 'lo=3'], profile: false, reference: true });
  });
});
