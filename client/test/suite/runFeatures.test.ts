// SPDX-License-Identifier: GPL-3.0-or-later
import * as assert from 'assert';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { activate, exec, file, open, RUN_GAMS, waitFor, WS } from './helpers';

// Original test model (written for this suite): a two-item LP with a display.
const MODEL = `* integration test model (original, written for the vscode-gams tests)
Set i 'items' / a, b /;
Parameter w(i) 'weight' / a 2, b 3 /;
Variable z 'objective';
Positive Variable x(i) 'amount';
Equation cost 'objective', lim 'limit';
cost.. z =e= sum(i, w(i)*x(i));
lim..  sum(i, x(i)) =g= 4;
Model m / all /;
Solve m using lp minimizing z;
Display x.l;
`;
const NAMES = ['itrw_gdx', 'itrw_own', 'itrw_nogdx', 'itrw_plain', 'itrw_rf', 'itrw_norf', 'itrw_prof', 'itrw_dbg', 'itrw_step'];
const OUTPUTS = ['.gms', '.gdx', '.lst', '.lxi', '.log', '.ref'];

interface ListingState { active: boolean; state?: string; listing?: string; sections: unknown[] }

// These start real GAMS processes (network license, one after another); enable with GAMS_RUN_TESTS=1.
(RUN_GAMS ? suite : suite.skip)('Run with, profiling, debugger, listing view (GAMS_RUN_TESTS=1)', function () {
  this.timeout(180000);
  const run = () => vscode.workspace.getConfiguration('gams.run');
  const ws = vscode.ConfigurationTarget.Workspace;
  const logDoc = (): vscode.TextDocument | undefined => vscode.workspace.textDocuments.find((d) => d.uri.scheme === 'gams-log');
  const out = (name: string, ext: string): string => path.join(WS, name + ext);

  suiteSetup(async () => {
    for (const n of NAMES) fs.writeFileSync(out(n, '.gms'), MODEL);
    fs.rmSync(out('itrw_own_data', '.gdx'), { force: true });
    await activate();
  });

  suiteTeardown(async () => {
    await run().update('createGdx', undefined, ws);
    await run().update('createRf', undefined, ws);
    await run().update('profiling', undefined, ws);
    await exec('gams.profile.clear');
    await exec('workbench.action.closeAllEditors');
    for (const n of NAMES) for (const e of OUTPUTS) fs.rmSync(out(n, e), { force: true });
    fs.rmSync(out('itrw_own_data', '.gdx'), { force: true });
  });

  /** Start `cmd` on `<name>.gms` and wait for the end of this run in the log document. */
  async function runAndWait(name: string, cmd: string, ...args: unknown[]): Promise<string> {
    await open(file(name + '.gms'));
    const before = logDoc();
    const beforeVersion = before?.version;
    await exec(cmd, ...args);
    const doc = await waitFor(`end of ${name}`, () => {
      const d = logDoc();
      if (!d || (d === before && d.version === beforeVersion)) return undefined;
      const t = d.getText();
      return t.includes(`${name}.gms `) && /\*\*\* Process ended/.test(t) ? d : undefined;
    }, 150000);
    return doc.getText();
  }

  test('Run with... (GDX Creation on): GDX=default is added and <stem>.gdx is written', async () => {
    await run().update('createGdx', true, ws);
    await run().update('profiling', false, ws);
    const log = await runAndWait('itrw_gdx', 'gams.runWithOptions', 'lo=3');
    assert.match(log, /Normal completion/);
    assert.match(log, /GDX="?[^\s"]*itrw_gdx\.gdx/i, 'GDX=default resolved to the file stem');
    assert.ok(fs.existsSync(out('itrw_gdx', '.gdx')), 'itrw_gdx.gdx written');
  });

  test('Run with... with a gdx parameter: the given file, no GDX=default', async () => {
    const log = await runAndWait('itrw_own', 'gams.runWithOptions', 'gdx=itrw_own_data.gdx');
    assert.match(log, /Normal completion/);
    assert.ok(fs.existsSync(out('itrw_own_data', '.gdx')), 'the given gdx file is written');
    assert.ok(!fs.existsSync(out('itrw_own', '.gdx')), 'no <stem>.gdx');
  });

  test('Run with... (GDX Creation off): no gdx is written', async () => {
    await run().update('createGdx', false, ws);
    const log = await runAndWait('itrw_nogdx', 'gams.runWithOptions', '');
    assert.match(log, /Normal completion/);
    assert.doesNotMatch(log, /GDX=/i);
    assert.ok(!fs.existsSync(out('itrw_nogdx', '.gdx')));
  });

  test('plain Run is not changed by GDX Creation', async () => {
    await run().update('createGdx', true, ws);
    const log = await runAndWait('itrw_plain', 'gams.run');
    assert.match(log, /Normal completion/);
    assert.doesNotMatch(log, /GDX=/i);
    assert.ok(!fs.existsSync(out('itrw_plain', '.gdx')));
  });

  test('Run with... (Reference File Creation on): RF=default is added and <stem>.ref is written', async () => {
    await run().update('createRf', true, ws);
    const log = await runAndWait('itrw_rf', 'gams.runWithOptions', '');
    assert.match(log, /Normal completion/);
    assert.match(log, /RF="?[^\s"]*itrw_rf\.ref/i, 'RF=default resolved to the file stem');
    assert.ok(fs.existsSync(out('itrw_rf', '.ref')), 'itrw_rf.ref written');
  });

  test('Run with... (Reference File Creation off): no reference file, plain Run still writes one', async () => {
    await run().update('createRf', false, ws);
    const log = await runAndWait('itrw_norf', 'gams.runWithOptions', '');
    assert.match(log, /Normal completion/);
    assert.doesNotMatch(log, /\bRF=/i);
    assert.ok(!fs.existsSync(out('itrw_norf', '.ref')), 'no itrw_norf.ref');
    const plain = await runAndWait('itrw_norf', 'gams.run');
    assert.match(plain, /Normal completion/);
    assert.ok(fs.existsSync(out('itrw_norf', '.ref')), 'plain Run writes the reference file for the language server');
    await run().update('createRf', undefined, ws);
  });

  test('GAMS Listing view: the opened listing is active and shows its .lxi sections', async () => {
    const lst = file('itrw_gdx.lst');
    assert.ok(fs.existsSync(lst.fsPath) && fs.statSync(out('itrw_gdx', '.lxi')).size > 0, 'listing and .lxi of the first run');
    await open(lst);
    const st = await waitFor('listing sections', async () => {
      const s = await exec<ListingState>('gams._test.listingState');
      return s.state === 'ok' && s.listing === lst.fsPath ? s : undefined;
    }, 60000);
    assert.strictEqual(st.active, true);
    const flat = JSON.stringify(st.sections);
    for (const label of ['Equation Listing', 'Column Listing', 'Solution Report']) assert.ok(flat.includes(label), `${label} in ${flat}`);
    // a GAMS source in front: the listing context key is off
    await open(file('itrw_gdx.gms'));
    await waitFor('listing inactive', async () => !(await exec<ListingState>('gams._test.listingState')).active, 10000);
  });

  test('Run with... (Profiling on) runs the profiler and gives per-line results', async () => {
    await run().update('profiling', true, ws);
    const uri = file('itrw_prof.gms');
    const doc = await open(uri);
    // gams.profile profiles the active editor's file
    await waitFor('profiled file active', () => vscode.window.activeTextEditor?.document.uri.fsPath === uri.fsPath, 10000);
    // gams.profile resolves at the end of the profiling run
    await exec('gams.runWithOptions', '');
    const line = doc.lineAt(doc.positionAt(doc.getText().indexOf('Solve m')).line);
    const hovers = await waitFor('profile hover', async () => {
      const h = await exec<vscode.Hover[]>('vscode.executeHoverProvider', uri, line.range.end);
      const md = (h ?? []).flatMap((x) => x.contents.map((c) => (typeof c === 'string' ? c : c.value))).join('\n');
      return md.includes('| statement | time |') ? md : undefined;
    }, 10000);
    assert.match(hovers, /solve/i);
    const written = fs.readdirSync(WS).filter((n) => n.startsWith('itrw_prof'));
    assert.ok(written.includes('itrw_prof.gdx'), `GDX Creation also applies to the profiling run; written: ${written.join(', ')}`);
    await run().update('profiling', false, ws);
    await exec('gams.profile.clear');
  });

  /** Start a debug command on `<name>.gms`; resolves with the session and the DAP events seen until it ended. */
  async function debugRun(name: string, cmd: string, onStopped?: (s: vscode.DebugSession, threadId: number) => void): Promise<{ events: string[]; session: vscode.DebugSession }> {
    await open(file(name + '.gms'));
    const events: string[] = [];
    let session: vscode.DebugSession | undefined;
    let ended: vscode.DebugSession | undefined;
    const subs = [
      vscode.debug.registerDebugAdapterTrackerFactory('gams', {
        createDebugAdapterTracker: () => ({
          onDidSendMessage: (m: { type?: string; event?: string; body?: { threadId?: number } }) => {
            if (m.type !== 'event' || !m.event) return;
            events.push(m.event);
            if (m.event === 'stopped' && session) onStopped?.(session, m.body?.threadId ?? 1);
          },
        }),
      }),
      vscode.debug.onDidStartDebugSession((s) => { if (s.type === 'gams') session = s; }),
      vscode.debug.onDidTerminateDebugSession((s) => { if (s.type === 'gams') ended = s; }),
    ];
    try {
      await exec(cmd);
      const s = await waitFor('debug session start', () => session, 60000);
      await waitFor('debug session end', () => ended === s, 150000);
      return { events, session: s };
    } finally {
      subs.forEach((d) => d.dispose());
    }
  }

  test('F11 (gams.debug) starts a GAMS debug session that runs to the end', async () => {
    const { events, session } = await debugRun('itrw_dbg', 'gams.debug');
    assert.strictEqual(session.type, 'gams');
    assert.ok(!events.includes('stopped'), `no stop without breakpoints: ${events.join(',')}`);
    assert.ok(events.includes('terminated'), events.join(','));
    assert.ok(fs.existsSync(out('itrw_dbg', '.lst')), 'GAMS ran the model');
  });

  test('Shift+F11 (gams.stepDebug) starts paused at the first line; continue lets GAMS finish', async () => {
    let stoppedAt: number | undefined;
    const { events } = await debugRun('itrw_step', 'gams.stepDebug', (s, threadId) => {
      void (async () => {
        const st = (await s.customRequest('stackTrace', { threadId })) as { stackFrames: { line: number; source?: { path?: string } }[] };
        const top = st.stackFrames[0];
        if (stoppedAt === undefined && top?.source?.path?.endsWith('itrw_step.gms')) stoppedAt = top.line;
        await s.customRequest('continue', { threadId });
      })();
    });
    assert.ok(events.includes('stopped'), events.join(','));
    // paused in the model before anything ran (Studio's step start), at a line of the file
    assert.ok(stoppedAt !== undefined && stoppedAt >= 1 && stoppedAt <= MODEL.split('\n').length, `paused in itrw_step.gms, got line ${stoppedAt}`);
    assert.ok(events.includes('terminated'), events.join(','));
  });
});
