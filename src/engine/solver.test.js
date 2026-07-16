import test from 'node:test';
import assert from 'node:assert/strict';
import { executeScan } from './solver.js';

const tags = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {
  type: typeof value === 'boolean' ? 'BOOL' : typeof value === 'string' ? 'STRING' : 'DINT', value
}]));

test('NO, NC, coil, set and reset follow scan order', () => {
  const program = [
    { id: 'no', elements: [{ id: 'a', type: 'NO', tag: 'START' }], output: { id: 'o1', type: 'COIL', tag: 'MOTOR' } },
    { id: 'nc', elements: [{ id: 'b', type: 'NC', tag: 'STOP' }], output: { id: 'o2', type: 'SET', tag: 'LATCH' } },
    { id: 'reset', elements: [{ id: 'c', type: 'NO', tag: 'RESET_BUTTON' }], output: { id: 'o3', type: 'RESET', tag: 'LATCH' } }
  ];
  const result = executeScan(program, tags({ START: true, STOP: false, RESET_BUTTON: true, MOTOR: false, LATCH: false }));
  assert.equal(result.updatedTags.MOTOR.value, true);
  assert.equal(result.updatedTags.LATCH.value, false);
  assert.equal(result.powerMap.outputs.no, true);
});

test('CNT counts down per edge and triggers when 0', () => {
  const program = [{ id: 'count', elements: [{ id: 'pulse', type: 'NO', tag: 'PULSE' }], output: { id: 'cnt', type: 'CNT', tag: 'COUNT', pv: '2' } }];
  
  let first = executeScan(program, tags({ PULSE: true, COUNT: false }));
  assert.equal(first.updatedTags.COUNT.value, false); 
  
  let low = executeScan(program, { ...first.updatedTags, PULSE: { type: 'BOOL', value: false } }, first.memory);
  let rising = executeScan(program, { ...low.updatedTags, PULSE: { type: 'BOOL', value: true } }, low.memory);
  assert.equal(rising.updatedTags.COUNT.value, true); // Aktif!

  const downProgram = [{ 
    id: 'cntr-rung', 
    elements: [], 
    output: { id: 'cntr', type: 'CNTR', Output: 'COUNT2', pv: '2', up: 'UP_TAG', down: 'DOWN_TAG', reset: 'RESET_TAG' } 
  }];
  
  let c1 = executeScan(downProgram, tags({ UP_TAG: false, DOWN_TAG: true, RESET_TAG: false, COUNT2: false }));
  assert.equal(c1.updatedTags.COUNT2.value, false); 
  
  let c2 = executeScan(downProgram, { ...c1.updatedTags, DOWN_TAG: { type: 'BOOL', value: false } }, c1.memory);
  let c3 = executeScan(downProgram, { ...c2.updatedTags, DOWN_TAG: { type: 'BOOL', value: true } }, c2.memory);
  assert.equal(c3.updatedTags.COUNT2.value, true); // Aktif!
  
  let c4 = executeScan(downProgram, { ...c3.updatedTags, UP_TAG: { type: 'BOOL', value: true } }, c3.memory);
  assert.equal(c4.updatedTags.COUNT2.value, false); // Mati
});

test('MOVE, comparison, MATCH, and branches execute with typed tags', () => {
  const program = [
    { id: 'move', elements: [{ id: 'cmp', type: 'COMPARE', tag: 'LEVEL >= 10' }], output: { id: 'mov', type: 'MOVE', source: 'SOURCE', target: 'DEST' } },
    { id: 'match', elements: [{ id: 'match-el', type: 'MATCH', tag: 'MESSAGE ~ alarm' }], output: { id: 'alarm-coil', type: 'COIL', tag: 'ALARM' } },
    { id: 'branch', elements: [{ id: 'br', type: 'BRANCH', branches: [[{ id: 'left', type: 'NO', tag: 'A' }], [{ id: 'right', type: 'NO', tag: 'B' }]] }], output: { id: 'branch-out', type: 'COIL', tag: 'OUT' } }
  ];
  const result = executeScan(program, tags({ LEVEL: 10, SOURCE: 42, DEST: 0, MESSAGE: 'alarm active', ALARM: false, A: false, B: true, OUT: false }));
  assert.equal(result.updatedTags.DEST.value, 42);
  assert.equal(result.updatedTags.ALARM.value, true);
  assert.equal(result.updatedTags.OUT.value, true);
});