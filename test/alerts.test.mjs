/**
 * glances 自带 /alert 的合并口径：同类型只留一条，留峰值最高那条。
 * 实测 /alert 里 MEMSWAP 首条是 83.47%，89.56% 那条排在后面；按数组首条去重会漏峰值。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAlerts } from '../lib/glances.js';

// 瞬时读数全部在线内，只让 extraAlerts 出条目，免得被阈值告警干扰。
const STATUS = {
  cores: 4,
  cpu: { totalPercent: 1 },
  load: { min1: 0, min5: 0, min15: 0, perCore: 0 },
  mem: { percent: 1 },
  swap: { percent: 1 },
  disks: [],
  temps: [],
  warnings: [],
};
const LOOSE = {
  cpuPercent: 100,
  memPercent: 100,
  swapPercent: 100,
  diskPercent: 100,
  tempCelsius: 200,
  loadPerCore: 99,
};

const glancesIssues = (v) => v.issues.filter((i) => i.metric === 'glances');

test('同类型多条：留峰值最大那条，不按数组顺序取首条', () => {
  // 照 /alert 实返顺序：83.47% 在前，89.56% 在后
  const alerts = [
    { type: 'MEMSWAP', state: 'WARNING', min: 77.47, max: 83.46894633844886, count: 5 },
    { type: 'MEMSWAP', state: 'WARNING', min: 72.61, max: 89.56027816878574, count: 98 },
    { type: 'CPU_TOTAL', state: 'CRITICAL', min: 100, max: 100, count: 1 },
  ];
  const v = evaluateAlerts(STATUS, LOOSE, alerts);
  const g = glancesIssues(v);
  assert.equal(g.length, 2, '同类型只留一条');
  const swap = g.find((i) => i.text.includes('MEMSWAP'));
  assert.ok(swap, 'MEMSWAP 要在');
  assert.equal(swap.value, 89.56027816878574, '留峰值 89.56%，不是首条 83.47%');
  assert.equal(swap.level, 'warn');
  const cpu = g.find((i) => i.text.includes('CPU_TOTAL'));
  assert.ok(cpu, 'CPU_TOTAL 要在');
  assert.equal(cpu.value, 100);
  assert.equal(cpu.level, 'critical', 'state=CRITICAL 记成 critical');
});

test('峰值最大的记录排前面也稳（顺序不敏感）', () => {
  const alerts = [
    { type: 'MEMSWAP', state: 'WARNING', min: 72.61, max: 89.56, count: 98 },
    { type: 'MEMSWAP', state: 'WARNING', min: 77.47, max: 83.47, count: 5 },
  ];
  const g = glancesIssues(evaluateAlerts(STATUS, LOOSE, alerts));
  assert.equal(g.length, 1);
  assert.equal(g[0].value, 89.56);
  assert.equal(g[0].limit, 72.61, 'min 跟峰值那条一起走');
});

test('不同类型各留一条，缺 max 的条目按 value 兜底', () => {
  const alerts = [
    { type: 'MEMSWAP', max: 89.56, count: 98 },
    { name: 'LOAD_1', value: 12.5, count: 3 },
  ];
  const g = glancesIssues(evaluateAlerts(STATUS, LOOSE, alerts));
  assert.equal(g.length, 2);
  assert.equal(g.find((i) => i.text.includes('LOAD_1')).value, 12.5);
});

test('没开开关时 extraAlerts 为空，不多出 glances 条目', () => {
  const v = evaluateAlerts(STATUS, LOOSE, []);
  assert.equal(glancesIssues(v).length, 0);
  assert.equal(v.ok, true);
});
