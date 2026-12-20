import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modelsSrc = fs.readFileSync(path.join(rootDir, 'js', 'projects_proteus.js'), 'utf8');
const simSrc = fs.readFileSync(path.join(rootDir, 'js', 'projects_proteus_sim.js'), 'utf8');

function createProteusSandbox() {
  const sandbox = {
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    JSON,
    ArrayBuffer,
    isFinite,
    phPrGetPinPos: () => ({ x: 0, y: 0 }),
    document: { getElementById: () => null },
    window: {},
  };
  vm.runInNewContext(modelsSrc, sandbox, { filename: 'js/projects_proteus.js' });
  vm.runInNewContext(simSrc, sandbox, { filename: 'js/projects_proteus_sim.js' });
  return sandbox;
}

test('Proteus solver simulates 74LS04 inverter driven high by weak PULL_UP and low by GND', () => {
  const ctx = createProteusSandbox();
  const circuit = {
    nodes: [
      { id: 'pu1', type: 'PULL_UP', x: 0, y: 0, state: { rk: 4.7 } },
      { id: 'u1', type: '74LS04', x: 100, y: 0, state: {} },
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'pu1', pinId: 'OUT' }, to: { nodeId: 'u1', pinId: '1A' } },
    ],
  };
  ctx.phProteusSolveCircuit(circuit, false);
  assert.equal(circuit.pinValues['u1:1A'], 5);
  assert.equal(circuit.pinValues['u1:1Y'], 0);
  assert.equal(circuit.warnings.length, 0);

  // Override weak pull-up cleanly with strong GND without contention
  circuit.nodes.push({ id: 'g1', type: 'GND', x: 0, y: 40, state: {} });
  circuit.wires.push({ id: 'w2', from: { nodeId: 'g1', pinId: 'OUT' }, to: { nodeId: 'u1', pinId: '1A' } });
  ctx.phProteusSolveCircuit(circuit, false);
  assert.equal(circuit.pinValues['u1:1A'], 0);
  assert.equal(circuit.pinValues['u1:1Y'], 1);
  assert.equal(circuit.warnings.length, 0);
});

test('Proteus solver detects direct VCC-to-GND rail short contention', () => {
  const ctx = createProteusSandbox();
  const circuit = {
    nodes: [
      { id: 'v1', type: 'VCC_5V', x: 0, y: 0, state: {} },
      { id: 'g1', type: 'GND', x: 40, y: 0, state: {} },
    ],
    wires: [
      { id: 'w1', from: { nodeId: 'v1', pinId: 'OUT' }, to: { nodeId: 'g1', pinId: 'OUT' } },
    ],
  };
  ctx.phProteusSolveCircuit(circuit, false);
  assert.equal(circuit.pinMeta['v1:OUT'].state, 'ERR');
  assert.equal(circuit.pinMeta['v1:OUT'].railShort, true);
  assert.ok(circuit.warnings.some((w) => w.includes('SHORT CIRCUIT')));
});

test('fast snapshot and deep-clone helpers isolate settleOnly IC states', () => {
  const ctx = createProteusSandbox();
  const srcState = { count: 3, mem: [10, 20, 30], nested: { flag: true } };
  const cloned = ctx.phPrCloneStateFast(srcState);
  cloned.mem[0] = 99;
  cloned.nested.flag = false;
  assert.equal(srcState.mem[0], 10);
  assert.equal(srcState.nested.flag, true);

  const netA = { n1: { state: 'OK', volts: 5, logic: 1, mode: 'vcc', raw: 5, eqR: undefined, railShort: undefined } };
  const snap = ctx.phPrSnapshotNetState(netA);
  assert.equal(ctx.phPrNetStatesEqual(netA, snap), true);
  netA.n1.volts = 0;
  assert.equal(ctx.phPrNetStatesEqual(netA, snap), false);
});
