// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import { configSearchDirs, parseConfigParameters, versionInRange } from '../../src/options/gamsConfig';

describe('gamsconfig.yaml reader', () => {
  it('keeps only the parameters that locate output files, in file order', () => {
    const text = 'commandLineParameters:\n  - intVarUp:\n      value: 1\n  - GDX:\n      value: out.gdx\n  - Reference:\n      value: r.ref\n  - curdir:\n      value: sub\nenvironmentVariables:\n  - GDXCOMPRESS:\n      value: 1\n';
    assert.deepStrictEqual(parseConfigParameters(text), ['GDX=out.gdx', 'Reference=r.ref', 'curdir=sub']);
  });
  it('tolerates invalid or empty files', () => {
    assert.deepStrictEqual(parseConfigParameters(': : ['), []);
    assert.deepStrictEqual(parseConfigParameters(''), []);
  });
});

describe('gamsconfig.yaml search directories', () => {
  it('follow the documented standard locations, system directory first', () => {
    assert.deepStrictEqual(configSearchDirs('/opt/g', 'linux', {}, '/home/u'), ['/opt/g', '/etc/xdg/GAMS', '/home/u/.config/GAMS']);
    assert.deepStrictEqual(
      configSearchDirs('/opt/g', 'linux', { XDG_CONFIG_DIRS: '/a:/b', XDG_CONFIG_HOME: '/c' }, '/home/u'),
      ['/opt/g', '/a/GAMS', '/b/GAMS', '/c/GAMS'],
    );
    assert.deepStrictEqual(configSearchDirs('/Applications/G', 'darwin', {}, '/Users/u'), ['/Applications/G', '/Users/u/Library/Preferences/GAMS']);
    assert.deepStrictEqual(
      configSearchDirs('C:\\GAMS\\54', 'win32', { ProgramData: 'C:\\ProgramData', LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, 'C:\\Users\\u'),
      ['C:\\GAMS\\54', 'C:\\ProgramData\\GAMS', 'C:\\Users\\u\\AppData\\Local\\GAMS', 'C:\\Users\\u\\Documents\\GAMS'],
    );
  });
});

describe('gamsconfig.yaml version bounds', () => {
  it('skips entries whose minVersion/maxVersion exclude the GAMS version', () => {
    const text = 'commandLineParameters:\n  - gdx:\n      value: old.gdx\n      maxVersion: 31\n  - gdx:\n      value: new.gdx\n      minVersion: 32\n  - rf:\n      value: x.ref\n      minVersion: 54.6.0\n      maxVersion: 54.6.0\n';
    assert.deepStrictEqual(parseConfigParameters(text, '54.6.0'), ['gdx=new.gdx', 'rf=x.ref']);
    assert.deepStrictEqual(parseConfigParameters(text, '31.1.0'), ['gdx=old.gdx']);
    assert.deepStrictEqual(parseConfigParameters(text), ['gdx=old.gdx', 'gdx=new.gdx', 'rf=x.ref']);
    assert.ok(versionInRange('54.6', 54, undefined) && !versionInRange('54.6', undefined, 54.5));
  });
});
