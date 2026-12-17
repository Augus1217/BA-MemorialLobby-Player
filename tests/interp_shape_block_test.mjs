// interp_shape_block_test.mjs — 引擎 shape 取樣區塊 vs 參考實作（全 5,849 系統）
//
// 直接抽 spawnParticle 的 shape 區塊（型別取樣＋offset/rotation＋randomPos＋投影），
// 用同一 seed 的 Unity RNG 與 tools/unityref/shape.mjs 逐值比較。
// 這是形狀語意（Box/Sphere/Cone/Circle/Edge/Rectangle…）的硬差分。
import fs from 'node:fs';
import path from 'node:path';
import { extractEngine, extractShapeBlock, readAppSrc } from '../tools/unityref/engine_extract.mjs';
import { sampleShape } from '../tools/unityref/shape.mjs';
import { sysAxes, goProj } from '../tools/unityref/projection.mjs';
import { unityRng } from '../tools/unityref/rng.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const src = readAppSrc(root);
const shapeBlock = extractShapeBlock(src);
const seeds = [12345, 777, 424242];

let checks = 0, bad = 0;
const failures = [];
for (const [lobby, hall] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const def of hall.systems || []) {
    const ax = sysAxes(def, { viewportPx: 800 });
    for (const seed of seeds) {
      let outE;
      try {
        outE = shapeBlock(def, { rng: unityRng(seed) }, ax, goProj);
      } catch (e) {
        failures.push({ lobby, name: def.name, err: 'block: ' + e.message }); bad++; break;
      }
      const rng = unityRng(seed);
      const gI = sampleShape(def, rng, { randomPosMode: 'native' });
      const [oxI, oyI] = goProj(ax, gI[0], gI[1], gI[2], ax.sScale);
      checks += 5;
      const cmp = [
        ['g0', outE.g[0], gI[0]], ['g1', outE.g[1], gI[1]], ['g2', outE.g[2], gI[2]],
        ['ox', outE.ox, oxI], ['oy', outE.oy, oyI],
      ];
      for (const [f, a, b] of cmp) {
        if (!(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)))) {
          bad++;
          if (failures.length < 30) failures.push({ lobby, name: def.name, seed, field: f, engine: a, interp: b, type: def.shape?.type });
          break;
        }
      }
    }
  }
}
console.log(`[interp-shape-block] checks=${checks} bad=${bad}`);
if (failures.length) {
  console.log('--- failures (first 20) ---');
  for (const f of failures.slice(0, 20)) console.log(JSON.stringify(f));
}
process.exit(bad ? 1 : 0);
