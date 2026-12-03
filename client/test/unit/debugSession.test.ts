// SPDX-License-Identifier: GPL-3.0-or-later
// GamsDebugSession end to end against a fake `gams` that replays the recorded GAMScom
// transcript of the include model (real GAMS 54.6.1 traffic, paths replaced by the test dir).
import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { GamsDebugSession, splitParameters } from '../../src/debug/debugSession';

// Reads the calls like GAMS: in reads of 255 bytes, one call per read; a call split over two reads is
// recorded as "misaligned" (Studio 1.26.1 pads every packet to 255 bytes to keep the calls aligned).
const READ_CALLS = String.raw`
function onCalls(s, handle) {
  let buf = Buffer.alloc(0);
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 255) {
      const read = buf.subarray(0, 255).toString('utf8'); buf = buf.subarray(255);
      const call = read.replace(/\t+$/, '');
      const ok = !call.includes('\t') && /^(addBP|delBP|run|stepLine|pause|writeGDX|invalidReply)(\n|$)/.test(call);
      handle(ok ? call : 'misaligned:' + call);
    }
  });
}
`;

const FAKE_GAMS = String.raw`#!/usr/bin/env node
const net = require('net'); const fs = require('fs');` + READ_CALLS + String.raw`
const port = Number(process.argv.find((a) => /^DebugPort=/i.test(a)).split('=')[1]);
const W = process.cwd();
const calls = [];
const s = net.connect(port, '127.0.0.1', () => {
  const chunks = [
    'features\n1\n\0',
    'linesMap\n/work/main.gms|!4=4\n/work/data1.inc|0=4|2=6\n\0',
    '|!3=7\n/work/data2.inc|0=7|3=10\n/work/data1.inc|?3=10\n\0',
    '|4=11\n/work/main.gms|?4=11|5=12|!7=14\n\0',
    '/work/bat.inc|0=14|2=16\n/work/main.gms|?7=16|9=18\n\0|10=19|12=21|13=22\n\0linesMapDone\n\0',
  ];
  for (const c of chunks) s.write(c.split('/work').join(W));
});
let bps = []; let runs = 0;
onCalls(s, (call) => {
  calls.push(call);
  const [kw, arg] = call.split('\n');
  if (kw === 'addBP') bps.push(...arg.split('|').map(Number));
  if (kw === 'run' && runs++ === 0) s.write('paused\n' + Math.min(...bps) + '\n\0');
  else if (kw === 'run') { fs.writeFileSync(W + '/calls.json', JSON.stringify(calls)); s.end(); setTimeout(() => process.exit(0), 50); }
  if (kw === 'stepLine') s.write('paused\n19\n\0');
  if (kw === 'writeGDX') { fs.writeFileSync(arg, 'gdx'); s.write('gdxReady\n' + arg + '\n\0'); }
});
`;

// A model where every line is executable (contLN = 10000 + line); pauses at every breakpoint in order.
const FAKE_GAMS_MANY = String.raw`#!/usr/bin/env node
const net = require('net'); const fs = require('fs');` + READ_CALLS + String.raw`
const port = Number(process.argv.find((a) => /^DebugPort=/i.test(a)).split('=')[1]);
const W = process.cwd();
const model = process.argv[2];
const n = fs.readFileSync(model, 'utf8').split('\n').length - 1;
const calls = []; const bps = new Set(); const hits = []; let at = 0; let needGdx = false; let gdxPending = false;
const s = net.connect(port, '127.0.0.1', () => {
  const pairs = Array.from({ length: n }, (_, i) => (i + 1) + '=' + (10001 + i));
  s.write('features\n1\n\0');
  for (let i = 0; i < pairs.length; i += 20) s.write((i ? '' : 'linesMap\n' + model) + '|' + pairs.slice(i, i + 20).join('|') + '\n\0');
  s.write('linesMapDone\n\0');
});
onCalls(s, (call) => {
  calls.push(call);
  const [kw, arg] = call.split('\n');
  if (kw === 'addBP') for (const b of arg.split('|')) bps.add(Number(b));
  if (kw === 'writeGDX') {
    needGdx = false; gdxPending = true;
    // some answers come late: GAMS 49 on Windows hung when a run arrived before it answered
    setTimeout(() => { fs.writeFileSync(arg, 'gdx'); gdxPending = false; s.write('gdxReady\n' + arg + '\n\0'); }, hits.length % 15 ? 0 : 50);
  }
  if (kw !== 'run') return;
  // Studio requests the snapshot of every pause before it continues (real GAMS hung on a run without it)
  if (needGdx) calls.push('run before writeGDX');
  if (gdxPending) calls.push('run before gdxReady');
  needGdx = true;
  const c = [...bps].filter((b) => b > at).sort((a, b) => a - b)[0];
  if (c === undefined) {
    fs.writeFileSync(W + '/calls.json', JSON.stringify({ calls, hits })); s.end(); setTimeout(() => process.exit(0), 50);
    return;
  }
  at = c; hits.push(c);
  s.write('paused\n' + c + '\n\0');
});
`;

type Msg = { type: string; event?: string; command?: string; request_seq?: number; body?: any; success?: boolean };

describe('GamsDebugSession with a replaying fake GAMS', function () {
  if (process.platform === 'win32') return;
  this.timeout(10000);
  let dir: string;
  let sysdir: string;

  before(() => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gamsdbg-')));
    sysdir = path.join(dir, 'sys');
    fs.mkdirSync(sysdir);
    fs.writeFileSync(path.join(sysdir, 'gams'), FAKE_GAMS, { mode: 0o755 });
    for (const f of ['main.gms', 'data1.inc', 'data2.inc', 'bat.inc']) fs.writeFileSync(path.join(dir, f), '* test\n');
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('maps breakpoints, stops, shows the frame and GDX symbols, and runs to the end', async () => {
    const msgs: Msg[] = [];
    const waiters: [(m: Msg) => boolean, (m: Msg) => void][] = [];
    const released: string[] = [];
    const session = new GamsDebugSession((m) => {
      msgs.push(m as Msg);
      for (let i = 0; i < waiters.length; i++) if (waiters[i][0](m as Msg)) waiters.splice(i--, 1)[0][1](m as Msg);
    }, {
      gdx: {
        symbols: async () => [{ index: 1, name: 'p', dim: 1, kind: 'Parameter', records: 2, text: 'param', domain: ['i'] }],
        records: async () => ({ total: 3, records: [{ keys: ['i1'], values: [1.5] }, { keys: ['i2'], values: [2e300] }] }),
        release: async (p) => { released.push(p); },
      },
    });
    const wait = (pred: (m: Msg) => boolean): Promise<Msg> => new Promise((r) => waiters.push([pred, r]));
    let seq = 1;
    const req = (command: string, args?: unknown): Promise<Msg> => {
      const s = seq++;
      const p = wait((m) => m.type === 'response' && m.request_seq === s);
      session.handleMessage({ seq: s, type: 'request', command, arguments: args } as { type: string });
      return p;
    };
    const ev = (e: string) => wait((m) => m.type === 'event' && m.event === e);

    await req('initialize', { adapterID: 'gams' });
    const initialized = ev('initialized');
    const launch = await req('launch', { program: path.join(dir, 'main.gms'), sysdir, parameters: '--a=1' });
    assert.ok(launch.success, JSON.stringify(launch));
    await initialized;

    const bp = await req('setBreakpoints', { source: { path: path.join(dir, 'main.gms') }, breakpoints: [{ line: 6 }] });
    assert.deepStrictEqual(bp.body.breakpoints.map((b: any) => [b.verified, b.line]), [[true, 9]]);
    const other = await req('setBreakpoints', { source: { path: path.join(dir, 'other.gms') }, breakpoints: [{ line: 1 }] });
    assert.strictEqual(other.body.breakpoints[0].verified, false);
    const locs = await req('breakpointLocations', { source: { path: path.join(dir, 'main.gms') }, line: 1, endLine: 10 });
    assert.deepStrictEqual(locs.body.breakpoints, [{ line: 5 }, { line: 9 }, { line: 10 }]);

    const stopped = ev('stopped');
    await req('configurationDone');
    const st = await stopped;
    assert.strictEqual(st.body.reason, 'breakpoint');
    const trace = await req('stackTrace', { threadId: 1 });
    const frame = trace.body.stackFrames[0];
    assert.strictEqual(frame.name, 'main  (LST line: 18)');
    assert.strictEqual(frame.line, 9);
    assert.strictEqual(frame.source.path, path.join(dir, 'main.gms'));

    const scopes = await req('scopes', { frameId: 1 });
    const vars = await req('variables', { variablesReference: scopes.body.scopes[0].variablesReference });
    assert.strictEqual(vars.body.variables[0].name, 'p');
    assert.match(vars.body.variables[0].value, /^Parameter\(i\)\s+\[2 records\]\s+param$/);
    const recs = await req('variables', { variablesReference: vars.body.variables[0].variablesReference });
    assert.deepStrictEqual(recs.body.variables.map((v: any) => [v.name, v.value]).slice(0, 2), [['i1', '1.5'], ['i2', 'NA']]);
    assert.strictEqual(recs.body.variables.length, 3); // "… 1 more record"
    const snap = await req('gamsSnapshot');
    assert.strictEqual(snap.body.gdx, path.join(dir, 'temp' + /temp(\d+)/.exec(snap.body.gdx)![1] + '.gdx'));
    assert.ok(released.includes(snap.body.gdx));

    // a breakpoint change while paused is sent immediately (delBP/addBP)
    await req('setBreakpoints', { source: { path: path.join(dir, 'main.gms') }, breakpoints: [{ line: 10 }] });
    const stepped = ev('stopped');
    await req('next', { threadId: 1 });
    const s2 = await stepped;
    assert.strictEqual(s2.body.reason, 'breakpoint'); // stepLine landed on contLN 19 = main:10
    await req('stackTrace', { threadId: 1 });
    await req('variables', { variablesReference: 1 }); // waits for gdxReady
    const terminated = ev('terminated');
    await req('continue', { threadId: 1 });
    await terminated;
    assert.ok(msgs.some((m) => m.event === 'exited' && m.body.exitCode === 0), msgs.filter((m) => m.event === 'output').map((m) => m.body.output).join(''));

    const calls: string[] = JSON.parse(fs.readFileSync(path.join(dir, 'calls.json'), 'utf8'));
    assert.deepStrictEqual(calls.map((c) => c.replace(dir, '/work')), [
      'addBP\n18', 'run', 'writeGDX\n/work/' + path.basename(snap.body.gdx), 'delBP\n18', 'addBP\n19', 'stepLine',
      'writeGDX\n/work/' + path.basename(snap.body.gdx), 'run',
    ]);
    const out = msgs.filter((m) => m.event === 'output').map((m) => m.body.output).join('');
    assert.match(out, /DebugPort=\d+ --a=1 rf="main\.ref"/);
    // the temp GDX is removed after the session (MainWindow::stopDebugServer)
    await new Promise((r) => setTimeout(r, 400));
    assert.ok(!fs.existsSync(snap.body.gdx));
  });

  it('sends many breakpoints in aligned 255 byte packets and stops at each of them', async () => {
    // Studio 1.26.1: "Fixed GAMS hanging or exiting unexpectedly when debugging with many breakpoints"
    const manyDir = path.join(dir, 'a long directory name to make the paths in the calls longer '.repeat(2).trim());
    const manySys = path.join(dir, 'sysmany');
    fs.mkdirSync(manyDir);
    fs.mkdirSync(manySys);
    fs.writeFileSync(path.join(manySys, 'gams'), FAKE_GAMS_MANY, { mode: 0o755 });
    const program = path.join(manyDir, 'many.gms');
    fs.writeFileSync(program, 'x = x + 1;\n'.repeat(400));
    const msgs: Msg[] = [];
    const waiters: [(m: Msg) => boolean, (m: Msg) => void][] = [];
    let stops = 0;
    const session = new GamsDebugSession((m) => {
      msgs.push(m as Msg);
      for (let i = 0; i < waiters.length; i++) if (waiters[i][0](m as Msg)) waiters.splice(i--, 1)[0][1](m as Msg);
      if ((m as Msg).event === 'stopped' && (m as Msg).body.reason === 'breakpoint') {
        stops++;
        void req('continue', { threadId: 1 });
      }
    }, {});
    const wait = (pred: (m: Msg) => boolean): Promise<Msg> => new Promise((r) => waiters.push([pred, r]));
    let seq = 1;
    const req = (command: string, args?: unknown): Promise<Msg> => {
      const s = seq++;
      const p = wait((m) => m.type === 'response' && m.request_seq === s);
      session.handleMessage({ seq: s, type: 'request', command, arguments: args } as { type: string });
      return p;
    };
    await req('initialize', { adapterID: 'gams' });
    const initialized = wait((m) => m.event === 'initialized');
    assert.ok((await req('launch', { program, sysdir: manySys })).success);
    await initialized;
    const lines = Array.from({ length: 150 }, (_, i) => 2 + i * 2);
    const bp = await req('setBreakpoints', { source: { path: program }, breakpoints: lines.map((line) => ({ line })) });
    assert.ok(bp.body.breakpoints.every((b: any) => b.verified));
    const terminated = wait((m) => m.event === 'terminated');
    await req('configurationDone');
    await terminated;

    const { calls, hits }: { calls: string[]; hits: number[] } = JSON.parse(fs.readFileSync(path.join(manyDir, 'calls.json'), 'utf8'));
    assert.deepStrictEqual(calls.filter((c) => c.startsWith('misaligned') || c === 'run before writeGDX' || c === 'run before gdxReady'), []);
    const addBP = calls.filter((c) => c.startsWith('addBP\n'));
    assert.ok(addBP.length > 1, 'the breakpoints need several packets');
    assert.ok(addBP.every((c) => c.split('\n').length === 2), 'one data line per addBP');
    assert.deepStrictEqual(hits, lines.map((l) => 10000 + l));
    assert.strictEqual(stops, lines.length);
  });

  it('stops a process the launcher left behind when it died', async () => {
    // the launcher starts a child in its process group and aborts (like gams with SIGABRT while gamscmex.out runs on)
    const orphanSys = path.join(dir, 'sysorphan');
    fs.mkdirSync(orphanSys);
    const pidFile = path.join(dir, 'orphan.pid');
    fs.writeFileSync(path.join(orphanSys, 'gams'), `#!/bin/sh\nsleep 60 &\necho $! > '${pidFile}'\nkill -ABRT $$\n`, { mode: 0o755 });
    const msgs: Msg[] = [];
    let done: () => void = () => undefined;
    const terminated = new Promise<void>((r) => (done = r));
    const session = new GamsDebugSession((m) => {
      msgs.push(m as Msg);
      if ((m as Msg).event === 'terminated') done();
    }, {});
    session.handleMessage({ seq: 1, type: 'request', command: 'initialize', arguments: { adapterID: 'gams' } } as { type: string });
    session.handleMessage({ seq: 2, type: 'request', command: 'launch', arguments: { program: path.join(dir, 'main.gms'), sysdir: orphanSys } } as { type: string });
    await terminated;
    const pid = Number(fs.readFileSync(pidFile, 'utf8'));
    const alive = (): boolean => {
      try { process.kill(pid, 0); return true; } catch { return false; }
    };
    for (let i = 0; i < 50 && alive(); i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(!alive(), 'the left-over process was stopped');
    assert.match(msgs.filter((m) => m.event === 'output').map((m) => m.body.output).join(''), /left a process running/);
  });

  it('splits a parameter string', () => {
    assert.deepStrictEqual(splitParameters('a=1  --x="b c" o=\'my file.lst\''), ['a=1', '--x="b c"', "o='my file.lst'"]);
  });
});
