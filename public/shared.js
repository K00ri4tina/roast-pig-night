// 服务器和浏览器共用的常量与地图（烤乳猪之夜）

export const TICK = 30;              // 服务器每秒模拟次数
export const ROUND_TIME = 300;       // 一局时长（秒）
export const HIDE_TIME = 8;          // 开局猪猪混进猪群的时间
export const ROAST_TIME = 10;        // 烤箱需要烤多少秒
export const MAX_PLAYERS = 13;       // 1 名主播 + 12 名观众

export const CHEF_SPEED = 5.2;
export const CARRY_SPEED = 4.2;
export const PIG_SPEED = 4.6;
export const PIG_WALK_SPEED = 2.5;   // 真猪按住 Ctrl 慢走模拟 AI 步速
export const STAMPEDE_SPEED = 6.5;
export const WRONG_TIME_PENALTY = 10; // 抓错假猪扣除剩余时间（秒）
export const MAX_AI_PIGS = 34;
export const ACCEL = 10;
export const GRAVITY = 22;
export const JUMP = 7;
export const GRAB_RANGE = 1.9;
export const BREAD_GOAL = 10;        // 真猪吃满多少个面包获胜
export const BREAD_RESPAWN = 18;     // 被吃掉的面包多少秒后重新烤出来
export const WRONG_STUN = 2;         // 抓错假猪晕多久
export const FACEPLANT = 0.9;        // 飞扑落空趴多久
export const STRUGGLE_PER_MASH = 3.5;
export const STRUGGLE_DECAY = 6;
export const DOOR_PER_MASH = 2.4;
export const DOOR_HOLD_RATE = 9;     // 每个顶门的人每秒压回多少
export const DOOR_FREE_RATE = 25;    // 没人顶门时门每秒被撞开多少
export const THROW_SPEED = 9;
export const MASH_MAX_PER_SEC = 12;
export const CD = { dive: 1.5, fart: 6, stampede: 25 };
export const PIG_R = 0.55;
export const CHEF_R = 0.42;

export function aiPigCount(chefs) {
  return Math.min(30, 10 + 3 * Math.max(1, chefs));
}

export const JOBS = {
  baker:       { name: '面包师',   color: 0xf5f0e6, skill: '擀面杖验猪', cd: 4,  desc: '近身敲猪验真假（不爆面粉）：假猪跑开，真猪冒火星并自动标记' },
  rider:       { name: '外卖骑士', color: 0x2e86de, skill: '外卖箱罩猪', cd: 8,  desc: '电动车高速冲刺，撞到猪会用外卖箱把它定身 3 秒，方便抓捕' },
  manager:     { name: '店长',     color: 0x6c5ce7, skill: '全体立正！', cd: 12, desc: '大喇叭让周围假猪齐刷刷直立敬礼 3.5 秒，还在动的就是真猪' },
  cashier:     { name: '收银员',   color: 0xfd79a8, skill: '撒小饼干',   cd: 10, desc: '扔出饼干把周围假猪吸过来围观，不来吃的猪很可疑' },
  firefighter: { name: '消防员',   color: 0xe17055, skill: '高压灭火器', cd: 7,  desc: '吹飞暴走猪群、扑灭着火油污；浇灭假猪帽尖火苗，真猪真火灭不掉' },
};

export const MAP = {
  minX: -20, maxX: 20, minZ: -14, maxZ: 14,
  walls: [
    { x: 0, z: -14.5, hx: 21, hz: 0.5, h: 3.2, type: 'wall' },
    { x: 0, z: 14.5, hx: 21, hz: 0.5, h: 0.8, type: 'wall' },
    { x: -20.5, z: 0, hx: 0.5, hz: 15, h: 3.2, type: 'wall' },
    { x: 20.5, z: 0, hx: 0.5, hz: 15, h: 3.2, type: 'wall' },
  ],
  boxes: [
    { x: -9, z: 7, hx: 4, hz: 0.6, h: 1.1, type: 'counter', crawlUnder: true },
    { x: 9, z: 7, hx: 4, hz: 0.6, h: 1.1, type: 'counter', crawlUnder: true },
    { x: -14, z: -6, hx: 0.6, hz: 4, h: 2.6, type: 'shelf' },
    { x: 14, z: -6, hx: 0.6, hz: 4, h: 2.6, type: 'shelf' },
    { x: -6, z: -9, hx: 2.5, hz: 0.6, h: 0.9, type: 'table' },
    { x: 6, z: -9, hx: 2.5, hz: 0.6, h: 0.9, type: 'table' },
    { x: -8, z: 0, hx: 1.2, hz: 1.2, h: 1.3, type: 'sacks' },
    { x: 8, z: 0, hx: 1.2, hz: 1.2, h: 1.3, type: 'sacks' },
  ],
  oven: { x: 0, z: -1.5, hx: 1.8, hz: 1.3, h: 2.8, type: 'oven' },
  ovenZone: { x: 0, z: 1.3, r: 2.6 },
  oilSpots: [
    [-5.2, 2.6], [5.5, -2.6], [0, -7.6], [-11, -1.5], [11, -1.5],
    [-12, 3.5], [12, 3.5], [-4.5, -4], [4.5, -4], [-15, -9.5], [15, -9.5], [0, 6.2],
  ],
  roombas: [
    { x: -12, z: 1, vx: 3.2, vz: 2.2 },
  ],
  bread: [
    [-17, -12], [-10, -12], [0, -12], [10, -12], [17, -12],
    [-17, -5], [-11, -5], [11, -5], [17, -5],
    [-17, 2], [-11, 4], [11, 4], [17, 2],
    [-4, -6], [4, -6], [-4, 4], [4, 4],
    [-16, 11], [-8, 10], [0, 9.5], [8, 10], [16, 11],
  ],
  chefSpawns: [
    [-6, 12.5], [-3, 12.5], [0, 12.5], [3, 12.5], [6, 12.5], [9, 12.5],
    [-4.5, 11.2], [-1.5, 11.2], [1.5, 11.2], [4.5, 11.2], [-9, 12.5], [7.5, 11.2],
  ],
};

export const SOLIDS = [...MAP.walls, ...MAP.boxes, MAP.oven];

export function inAnyBox(x, z, r) {
  for (const b of SOLIDS) {
    if (x > b.x - b.hx - r && x < b.x + b.hx + r && z > b.z - b.hz - r && z < b.z + b.hz + r) return true;
  }
  return false;
}
