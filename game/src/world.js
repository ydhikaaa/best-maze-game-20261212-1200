// The game's rules and state, with no drawing and no browser in it: the maze, the player's
// lantern-lit position, ember keys, coins, spike traps, wisps, the timed run and the level flow.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react (and play sounds) without the world knowing about screens or sound. Nothing here
// allocates after createWorld returns, except the small path lists click-to-move keeps.

import { CELL, LANTERN, LEVELS, PENALTY, PLAYER, SCORE, WISP } from './config.js';
import { bfsDistances, bfsPath, generateMaze, isOpen, openCells } from './maze.js';

export const EVENT_COIN = 1;
export const EVENT_KEY = 2;
export const EVENT_SPIKE = 4;
export const EVENT_WISP = 8;
export const EVENT_UNLOCK = 16;
export const EVENT_LEVEL = 32;
export const EVENT_WIN = 64;

const START = { c: 1, r: 1 };

function cellCentre(c, r) {
  return { x: (c + 0.5) * CELL, y: (r + 0.5) * CELL };
}

function shuffleInPlace(list, random) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

export function createWorld(random) {
  const state = {
    level: 1,
    cols: 0,
    rows: 0,
    grid: null,
    dist: null,
    player: { x: 0, y: 0, dirX: 0, dirY: 0, stun: 0, moving: false },
    exit: { c: 0, r: 0, open: false },
    keys: [],
    keysGot: 0,
    keysTotal: 0,
    coins: [],
    coinsGot: 0,
    spikes: [],
    wisps: [],
    visited: null,
    visitedCount: 0,
    elapsed: 0,
    steps: 0,
    score: 0,
    totalMs: 0,
    finished: false,
    clickPath: [],
    lastLevel: null,
  };

  function markVisited() {
    const c = Math.floor(state.player.x / CELL);
    const r = Math.floor(state.player.y / CELL);
    const radius = 2;
    for (let dr = -radius; dr <= radius; dr += 1) {
      for (let dc = -radius; dc <= radius; dc += 1) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= state.cols || nr >= state.rows) continue;
        if (Math.abs(dc) + Math.abs(dr) > 3) continue;
        const i = nr * state.cols + nc;
        if (state.grid[i] === 0 && !state.visited[i]) {
          state.visited[i] = 1;
          state.visitedCount += 1;
        }
      }
    }
  }

  /** Build one level from its tuning row and the seeded random. */
  function buildLevel(level) {
    const tune = LEVELS[level - 1];
    const cols = tune.cols;
    const rows = tune.rows;
    const grid = generateMaze(cols, rows, random);
    const { dist, farthest } = bfsDistances(grid, cols, rows, START.c, START.r);
    const start = cellCentre(START.c, START.r);
    state.level = level;
    state.cols = cols;
    state.rows = rows;
    state.grid = grid;
    state.dist = dist;
    state.player.x = start.x;
    state.player.y = start.y;
    state.player.dirX = 0;
    state.player.dirY = 0;
    state.player.stun = 0;
    state.player.moving = false;
    state.exit = { c: farthest.c, r: farthest.r, open: false };
    state.visited = new Uint8Array(cols * rows);
    state.visitedCount = 0;
    state.elapsed = 0;
    state.steps = 0;
    state.keysGot = 0;
    state.keysTotal = tune.keys;
    state.coinsGot = 0;
    state.clickPath = [];

    // Ember keys go to dead ends far from the start, so each one is a real detour.
    const cells = shuffleInPlace(openCells(grid, cols, rows), random);
    const taken = new Set([`${START.c},${START.r}`, `${farthest.c},${farthest.r}`]);
    state.keys = [];
    for (const cell of cells) {
      if (state.keys.length >= tune.keys) break;
      const key = `${cell.c},${cell.r}`;
      if (taken.has(key)) continue;
      if (dist[cell.r * cols + cell.c] < Math.floor(farthest.d * 0.45)) continue;
      taken.add(key);
      state.keys.push({ c: cell.c, r: cell.r, got: false });
    }
    // Any key the distance rule skipped still needs a home: take the farthest free cells.
    for (const cell of cells) {
      if (state.keys.length >= tune.keys) break;
      const key = `${cell.c},${cell.r}`;
      if (taken.has(key)) continue;
      taken.add(key);
      state.keys.push({ c: cell.c, r: cell.r, got: false });
    }

    state.coins = [];
    for (const cell of cells) {
      if (state.coins.length >= tune.coins) break;
      const key = `${cell.c},${cell.r}`;
      if (taken.has(key)) continue;
      taken.add(key);
      state.coins.push({ c: cell.c, r: cell.r, got: false, phase: random() * Math.PI * 2 });
    }

    state.spikes = [];
    for (const cell of cells) {
      if (state.spikes.length >= tune.spikes) break;
      const key = `${cell.c},${cell.r}`;
      if (taken.has(key)) continue;
      // Never a spike on the start cell or on the exit's own cell.
      taken.add(key);
      state.spikes.push({ c: cell.c, r: cell.r, armed: true, cool: 0 });
    }

    state.wisps = [];
    for (let n = 0; n < tune.wisps; n += 1) {
      const cell = cells.find((at) => !taken.has(`${at.c},${at.r}`) && dist[at.r * cols + at.c] > farthest.d / 2);
      if (!cell) break;
      taken.add(`${cell.c},${cell.r}`);
      const at = cellCentre(cell.c, cell.r);
      state.wisps.push({ x: at.x, y: at.y, homeC: cell.c, homeR: cell.r, seed: random() * Math.PI * 2 });
    }
    markVisited();
  }

  function reset() {
    state.totalMs = 0;
    state.score = 0;
    state.finished = false;
    buildLevel(1);
  }

  function levelBonus() {
    return Math.max(0, SCORE.levelBase - Math.floor(state.elapsed) * SCORE.levelPerSecond);
  }

  /** Step onto the exit: only an open door finishes the level. */
  function tryFinish() {
    if (!state.exit.open) return 0;
    const at = cellCentre(state.exit.c, state.exit.r);
    const dx = state.player.x - at.x;
    const dy = state.player.y - at.y;
    if (dx * dx + dy * dy > CELL * CELL * 0.25) return 0;
    state.score += levelBonus();
    state.totalMs += Math.floor(state.elapsed * 1000);
    // Keep the finished level's numbers: buildLevel resets them for the next level.
    state.lastLevel = {
      level: state.level,
      elapsed: state.elapsed,
      steps: state.steps,
      coinsGot: state.coinsGot,
      keysGot: state.keysGot,
      score: state.score,
    };
    if (state.level >= LEVELS.length) {
      state.finished = true;
      return EVENT_WIN;
    }
    buildLevel(state.level + 1);
    return EVENT_LEVEL;
  }

  function stepWisp(wisp, dt, time) {
    const px = state.player.x;
    const py = state.player.y;
    const dx = px - wisp.x;
    const dy = py - wisp.y;
    const d = Math.hypot(dx, dy);
    let tx;
    let ty;
    if (d < WISP.chaseRadius * CELL) {
      tx = px;
      ty = py;
    } else {
      // Drift around its home cell when the player is far away.
      const home = cellCentre(wisp.homeC, wisp.homeR);
      tx = home.x + Math.sin(time * 0.5 + wisp.seed) * CELL * 1.5;
      ty = home.y + Math.cos(time * 0.4 + wisp.seed) * CELL * 1.5;
    }
    const mx = tx - wisp.x;
    const my = ty - wisp.y;
    const md = Math.hypot(mx, my);
    if (md > 1) {
      wisp.x += (mx / md) * WISP.speed * CELL * dt;
      wisp.y += (my / md) * WISP.speed * CELL * dt;
    }
  }

  function collideAxis(dx, dy) {
    const p = state.player;
    const r = PLAYER.radius;
    const nx = p.x + dx;
    const ny = p.y + dy;
    // Move one axis at a time so the player slides along walls instead of sticking.
    if (dx !== 0) {
      const edgeX = nx + (dx > 0 ? r : -r);
      const cellX = Math.floor(edgeX / CELL);
      const top = Math.floor((p.y - r + 1) / CELL);
      const bottom = Math.floor((p.y + r - 1) / CELL);
      let blocked = false;
      for (let cy = top; cy <= bottom; cy += 1) {
        if (!isOpen(state.grid, state.cols, state.rows, cellX, cy)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) p.x = nx;
    }
    if (dy !== 0) {
      const edgeY = ny + (dy > 0 ? r : -r);
      const cellY = Math.floor(edgeY / CELL);
      const left = Math.floor((p.x - r + 1) / CELL);
      const right = Math.floor((p.x + r - 1) / CELL);
      let blocked = false;
      for (let cx = left; cx <= right; cx += 1) {
        if (!isOpen(state.grid, state.cols, state.rows, cx, cellY)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) p.y = ny;
    }
  }

  /**
   * One fixed step. `move` is {x, y} in -1..1 (keyboard, or the autopilot's direction).
   * With `harmless` set (the title screen's backdrop) nothing is picked up and nothing hurts.
   */
  function step(dt, move, harmless) {
    let events = 0;
    if (state.finished) return events;
    state.elapsed += dt;
    const p = state.player;
    if (p.stun > 0) p.stun = Math.max(0, p.stun - dt);

    // Click-to-move: follow the queued path one cell at a time.
    let mx = move.x;
    let my = move.y;
    if (state.clickPath.length > 0 && (mx !== 0 || my !== 0)) state.clickPath = [];
    if (state.clickPath.length > 0) {
      const next = state.clickPath[0];
      const at = cellCentre(next.c, next.r);
      const dx = at.x - p.x;
      const dy = at.y - p.y;
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3) {
        state.clickPath.shift();
      } else if (Math.abs(dx) > Math.abs(dy)) {
        mx = dx > 0 ? 1 : -1;
        my = 0;
      } else {
        mx = 0;
        my = dy > 0 ? 1 : -1;
      }
    }

    const len = Math.hypot(mx, my);
    p.moving = len > 0 && p.stun === 0;
    if (p.moving) {
      const nx = (mx / len) * PLAYER.speed * CELL * dt;
      const ny = (my / len) * PLAYER.speed * CELL * dt;
      const beforeX = Math.floor(p.x / CELL);
      const beforeY = Math.floor(p.y / CELL);
      collideAxis(nx, ny);
      const afterX = Math.floor(p.x / CELL);
      const afterY = Math.floor(p.y / CELL);
      if (afterX !== beforeX || afterY !== beforeY) state.steps += 1;
      p.dirX = mx / len;
      p.dirY = my / len;
    }
    markVisited();

    if (!harmless) {
      const pc = Math.floor(p.x / CELL);
      const pr = Math.floor(p.y / CELL);
      for (const key of state.keys) {
        if (key.got || key.c !== pc || key.r !== pr) continue;
        key.got = true;
        state.keysGot += 1;
        state.score += SCORE.key;
        events |= EVENT_KEY;
        if (state.keysGot >= state.keysTotal && !state.exit.open) {
          state.exit.open = true;
          events |= EVENT_UNLOCK;
        }
      }
      for (const coin of state.coins) {
        if (coin.got || coin.c !== pc || coin.r !== pr) continue;
        coin.got = true;
        state.coinsGot += 1;
        state.score += SCORE.coin;
        events |= EVENT_COIN;
      }
      for (const spike of state.spikes) {
        if (spike.cool > 0) {
          spike.cool -= dt;
          if (spike.cool <= 0) spike.armed = true;
        }
        if (!spike.armed || spike.cool > 0 || spike.c !== pc || spike.r !== pr) continue;
        spike.armed = false;
        spike.cool = 3;
        state.elapsed += PENALTY.spike;
        p.stun = PLAYER.stunAfterSpike;
        events |= EVENT_SPIKE;
      }
      for (const wisp of state.wisps) {
        stepWisp(wisp, dt, state.elapsed);
        const dx = p.x - wisp.x;
        const dy = p.y - wisp.y;
        if (dx * dx + dy * dy < (WISP.touchRadius * CELL) ** 2) {
          state.elapsed += PENALTY.wisp;
          const start = cellCentre(START.c, START.r);
          p.x = start.x;
          p.y = start.y;
          state.clickPath = [];
          events |= EVENT_WISP;
        }
      }
      events |= tryFinish();
    }
    return events;
  }

  /** Point the player at a clicked cell: walk the shortest open path there. */
  function clickTo(c, r) {
    if (!isOpen(state.grid, state.cols, state.rows, c, r)) return;
    const pc = Math.floor(state.player.x / CELL);
    const pr = Math.floor(state.player.y / CELL);
    const path = bfsPath(state.grid, state.cols, state.rows, pc, pr, c, r);
    if (path.length > 1) state.clickPath = path.slice(1);
  }

  /** How bright a cell is: 1 inside the lantern, fading to 0 outside it. */
  function lightAt(c, r) {
    const pc = state.player.x / CELL;
    const pr = state.player.y / CELL;
    const d = Math.hypot(c + 0.5 - pc, r + 0.5 - pr);
    if (d <= LANTERN.radius) return 1;
    if (d >= LANTERN.radius + LANTERN.softEdge) return 0;
    return 1 - (d - LANTERN.radius) / LANTERN.softEdge;
  }

  reset();
  return { state, reset, step, clickTo, lightAt, buildLevel };
}
