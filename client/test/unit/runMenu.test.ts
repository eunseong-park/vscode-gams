// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import { withRunFlags } from '../../src/options/runFlags';

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../package.json'), 'utf8'));
const c = pkg.contributes;

describe('run menu (Studio menu_GAMs)', () => {
  it('GDX=default only when no gdx parameter is given', () => {
    const f = { gdx: true, ref: false, profile: false };
    assert.deepStrictEqual(withRunFlags(['lo=3'], f, false), ['GDX=default', 'lo=3']);
    assert.deepStrictEqual(withRunFlags(['GDX=x'], f, true), ['GDX=x']);
    assert.deepStrictEqual(withRunFlags(['lo=3'], { ...f, gdx: false }, false), ['lo=3']);
  });

  it('dropdown order and groups follow Studio', () => {
    const items: Array<{ command: string; group: string; when?: string }> = c.menus['editor/title/run'].filter((i: { command: string }) => i.command !== 'gams.runConnect');
    const order = items
      .slice()
      .sort((a, b) => {
        const [ga, na] = [a.group.split('@')[0], Number(a.group.split('@')[1])];
        const [gb, nb] = [b.group.split('@')[0], Number(b.group.split('@')[1])];
        const rank = (g: string) => (g === 'navigation' ? '' : g);
        return rank(ga) < rank(gb) ? -1 : rank(ga) > rank(gb) ? 1 : na - nb;
      })
      .map((i) => i.command);
    assert.deepStrictEqual(order, [
      'gams.run', 'gams.compile', 'gams.debug', 'gams.stepDebug',
      'gams.runWithOptions', 'gams.compileWithOptions', 'gams.toggleCreateGdx', 'gams.toggleCreateRf',
      'gams.toggleProfiling', 'gams.runNeos', 'gams.interrupt', 'gams.stop', 'gams.showListing',
    ]);
    for (const k of ['gams.interrupt', 'gams.stop']) {
      assert.ok(items.find((i) => i.command === k)!.when!.includes('gams.running'));
    }
  });

  it('toggles are checkable commands backed by settings', () => {
    for (const [cmd, key] of [['gams.toggleCreateGdx', 'gams.run.createGdx'], ['gams.toggleCreateRf', 'gams.run.createRf'], ['gams.toggleProfiling', 'gams.run.profiling']]) {
      const def = c.commands.find((x: { command: string }) => x.command === cmd);
      assert.strictEqual(def.toggled, `config.${key}`);
      assert.strictEqual(c.configuration.properties?.[key]?.type ?? flat(c.configuration)[key]?.type, 'boolean');
    }
  });

  it('F11 / Shift+F11 are bound for the debugger only outside debug sessions', () => {
    for (const [cmd, key] of [['gams.debug', 'f11'], ['gams.stepDebug', 'shift+f11']]) {
      const kb = c.keybindings.find((k: { command: string }) => k.command === cmd);
      assert.strictEqual(kb.key, key);
      assert.ok(kb.when.includes('!inDebugMode'));
    }
    assert.ok(!c.keybindings.some((k: { key: string }) => /f12/.test(k.key)));
  });
});

function flat(cfg: unknown): Record<string, { type?: string }> {
  const out: Record<string, { type?: string }> = {};
  for (const sec of Array.isArray(cfg) ? cfg : [cfg]) Object.assign(out, (sec as { properties?: object }).properties ?? {});
  return out;
}
