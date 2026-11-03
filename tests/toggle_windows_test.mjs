// 工單 16 P7 回歸測試：SpineEventToggleObjects 的開關窗判定。
//
// 資料面：data/lobby_toggles.json 由 Assets 的 dump_lobby_toggles.py 產出
// （toggleObjects 容器→PS 子樹 ＋ .skel 的 EnableObject/DisableObject 事件時間）。
// 引擎面：toggleOpenNow() 用「當前 track 的動畫名＋trackTime%duration」判定窗內外，
// 因為窗是**動畫本地時間**、會隨 loop 重複——不能套用 activation 窗的 director 時鐘。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const s = app.indexOf('function toggleOpenNow(');
assert(s > 0, '找不到 toggleOpenNow');
const e = app.indexOf('\nfunction ', s + 1);
assert(e > s, '找不到 toggleOpenNow 的結尾');
const fnSrc = app.slice(s, e);

const { toggleOpenNow, setTracks } = new Function(`
  let spine = { state: { tracks: [] } };
  ${fnSrc}
  return { toggleOpenNow, setTracks: (t) => { spine = { state: { tracks: t } }; } };
`)();

let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };
const track = (name, dur, t) => ({ animation: { name, duration: dur }, trackTime: t });

// 1. 窗內／窗外（Idle_01 5–13.333）
setTracks([track('Idle_01', 40, 6)]);
ok(toggleOpenNow([['Idle_01', 5, 13.3333]]) === true, 't=6 應在窗內');
setTracks([track('Idle_01', 40, 20)]);
ok(toggleOpenNow([['Idle_01', 5, 13.3333]]) === false, 't=20 應在窗外');

// 2. loop 回繞：trackTime 45 ＝ 本地 5（窗首，含）
setTracks([track('Idle_01', 40, 45)]);
ok(toggleOpenNow([['Idle_01', 5, 13.3333]]) === true, 'trackTime 45 → 本地 5 應開（loop 回繞）');
// 3. 窗尾為開區間：本地 13.3333 應關
setTracks([track('Idle_01', 40, 13.3333)]);
ok(toggleOpenNow([['Idle_01', 5, 13.3333]]) === false, '窗尾（off）應為開區間');

// 4. 動畫名不符（Talk_04_M 沒在播）→ 窗不成立
setTracks([track('Idle_01', 40, 1)]);
ok(toggleOpenNow([['Talk_04_M', 0.4, 4.3333]]) === false, '沒在播的動畫窗不成立');

// 5. 多窗（同一顆粒子在一個 loop 內開兩次）
const two = [['Idle_01', 6.6667, 15.4333], ['Idle_01', 24.5333, 32.8333]];
setTracks([track('Idle_01', 40, 25)]);
ok(toggleOpenNow(two) === true, '第二個窗內應開');
setTracks([track('Idle_01', 40, 20)]);
ok(toggleOpenNow(two) === false, '兩窗之間應關');

// 6. 多 track：背景動畫（BG_Loop_00_R）的窗也要生效
setTracks([track('Idle_01', 40, 0), track('BG_Loop_00_R', 40, 4)]);
ok(toggleOpenNow([['BG_Loop_00_R', 3, 10]]) === true, '背景 track 的窗應生效');

// 7. 沒有 track／duration 0 不得爆
setTracks([]);
ok(toggleOpenNow([['Idle_01', 5, 13.3]]) === false, '無 track 應回 false');
setTracks([track('Idle_01', 0, 5)]);
ok(toggleOpenNow([['Idle_01', 5, 13.3]]) === false, 'duration 0 應回 false');

// 8. 真資料契約
const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_toggles.json'), 'utf8'));
ok(data._meta.n_lobbies === 2, `應 2 廳有 SpineEventToggleObjects（got ${data._meta.n_lobbies}）`);
const ch = data.ch0217_home;
assert(ch, 'ch0217_home 必須在資料裡');
ok(Object.keys(ch.containers).length === 7, `ch0217 應 7 個 toggle 容器（got ${Object.keys(ch.containers).length}）`);
const allPs = new Set(Object.values(ch.containers).flat());
ok(allPs.size === 20, `ch0217 容器底下應 20 顆 PS（got ${allPs.size}）`);
ok(Object.keys(ch.windows).length === 20, `20 顆都應有窗（got ${Object.keys(ch.windows).length}）`);
for (const pid of Object.keys(ch.windows)) {
  ok(allPs.has(pid), `${pid} 的窗必須對應容器內的 PS`);
}
for (const [pid, wins] of Object.entries(ch.windows)) {
  ok(wins.length >= 1, `${pid} 至少要有一個窗`);
  for (const [anim, on, off] of wins) {
    ok(typeof anim === 'string' && anim.length > 0, `${pid} 窗的動畫名不得為空`);
    ok(on >= 0 && off > on, `${pid} 窗區間應 0<=on<off（got ${on},${off}）`);
  }
}
// 9. 7 個容器各自的事件索引都對到窗：Fish_0 只有 Idle_01 的 [5,13.33]
const fish0 = ch.containers.FX_LobbyCH0217_0_Fish;
ok(fish0.length === 2, 'Fish_0 應 2 顆');
ok(JSON.stringify(ch.windows[fish0[0]]) === JSON.stringify([['Idle_01', 5, 13.3333]]),
  'Fish_0 的窗應是 Idle_01 [5, 13.3333]');

console.log(`toggle_windows_test: ${pass} assertions PASS`);
