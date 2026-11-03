#!/usr/bin/env node
/*
 * spine_events.js — 用 spine-core 4.2 讀 .skel 的**事件時間軸**，輸出 JSON。
 *
 * 為什麼需要它：`scripts/spine_ref/skel_parser.py` 已經會解析事件（`counts.event`），
 * 但 Assets 端的 dump 腳本（Python、不 import Player 的參考實作）要一份獨立、
 * 與 renderer 同一套 runtime 的答案——這裡用 spine-core 直接讀，避免兩套解析器
 * 對「事件屬於哪個動畫、第幾秒」有不同理解。
 *
 * 用途：工單 16 P7（SpineEventToggleObjects）。C# 端的 Header 寫明語意：
 *   "이벤트명 = EnableObject | int = 아래 오브젝트 번호"（事件名＝EnableObject，
 *   int＝下面 toggleObjects 的索引）；DisableObject 同理。
 *   所以「哪個容器在第幾秒開/關」完全由 skel 的 event timeline 決定，不必反編譯。
 *
 * 用法：node spine_events.js <skel> [--pretty]
 * 輸出：{ "animations": { "<name>": { "duration": 40.0,
 *           "events": [{"t":5.0,"name":"EnableObject","int":0,"str":""}] } } }
 */
'use strict';
const fs = require('fs');
const path = require('path');

const CANDIDATES = [
  path.join(__dirname, '..', '..', 'node_modules/@esotericsoftware/spine-core/dist'),
  path.join(process.cwd(), 'node_modules/@esotericsoftware/spine-core/dist'),
];
let spine = null;
for (const c of CANDIDATES) {
  try { spine = require(c); break; } catch (e) { /* next */ }
}
if (!spine) {
  console.error('找不到 spine-core；請在 BA-MemorialLobby-Player 下執行，或設 NODE_PATH');
  process.exit(2);
}

const skelPath = process.argv[2];
const atlasArg = process.argv[3] && !process.argv[3].startsWith('--') ? process.argv[3] : null;
if (!skelPath) {
  console.error('usage: spine_events.js <skel> [atlas] [--pretty]');
  process.exit(2);
}
const pretty = process.argv.includes('--pretty');

// 同目錄同名 .atlas 是慣例（assets/spine/<Lobby>/<Lobby>.atlas）
const atlasPath = atlasArg || skelPath.replace(/\.skel$/, '.atlas');
const atlas = new spine.TextureAtlas(fs.readFileSync(atlasPath, 'utf8'));
const bin = new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas));
const data = bin.readSkeletonData(new Uint8Array(fs.readFileSync(skelPath)));

const out = { animations: {} };
for (const a of data.animations) {
  const events = [];
  for (const t of a.timelines) {
    if (t.constructor.name !== 'EventTimeline') continue;
    for (const e of t.events) {
      events.push({
        t: Number(e.time.toFixed(4)),
        name: e.data.name,
        int: e.intValue,
        str: e.stringValue || '',
      });
    }
  }
  if (!events.length) continue;
  events.sort((x, y) => x.t - y.t);
  out.animations[a.name] = { duration: Number(a.duration.toFixed(4)), events };
}
process.stdout.write(JSON.stringify(out, null, pretty ? 1 : 0));
