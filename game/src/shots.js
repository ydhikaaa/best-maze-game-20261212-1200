// The screenshot scenes behind ?shot=cover|play|exit|win. Each one plays the real rules
// forward from a fresh world, steered by an autopilot that walks the shortest open path to
// the nearest ember key (then to the exit), so the frame is what a short game really looks
// like and the same seed always gives the same frame.
import { CELL, STEP } from './config.js';
import { bfsPath } from './maze.js';
import { EVENT_LEVEL, EVENT_WIN } from './world.js';
import { SCREEN_LEVEL, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const COVER_SECONDS = 14;
const PLAY_AFTER_LEVEL_SECONDS = 15;
const EXIT_LIMIT_SECONDS = 180;
const WIN_LIMIT_SECONDS = 300;

/** The autopilot's plan: the path it is walking, and the cell it is walking toward. */
function createPlanner() {
  let path = [];
  let targetKey = null;

  function replan(state) {
    const pc = Math.floor(state.player.x / CELL);
    const pr = Math.floor(state.player.y / CELL);
    let best = null;
    let bestPath = null;
    const candidates = [];
    for (const key of state.keys) if (!key.got) candidates.push(key);
    if (candidates.length === 0 && state.exit.open) candidates.push(state.exit);
    // Walk around spike traps when a way around exists: a shortcut through one costs
    // 5 seconds, which no shortcut saves. But a maze this tight sometimes has only one
    // route to a key, straight over a spike — then take it rather than stand still.
    const spikeAt = (c, r) => state.spikes.some((s) => s.c === c && s.r === r);
    for (const avoid of [spikeAt, null]) {
      for (const at of candidates) {
        const p = bfsPath(state.grid, state.cols, state.rows, pc, pr, at.c, at.r, avoid);
        if (p.length > 0 && (bestPath === null || p.length < bestPath.length)) {
          bestPath = p;
          best = at;
        }
      }
      if (bestPath !== null) break;
    }
    path = bestPath === null ? [] : bestPath.slice(1);
    targetKey = best;
  }

  /** The steering direction for this step: toward the next cell on the planned path. */
  function direction(state) {
    if (path.length === 0) replan(state);
    if (path.length === 0) return { x: 0, y: 0 };
    const next = path[0];
    const cx = (next.c + 0.5) * CELL;
    const cy = (next.r + 0.5) * CELL;
    const dx = cx - state.player.x;
    const dy = cy - state.player.y;
    if (Math.abs(dx) < 4 && Math.abs(dy) < 4) {
      path.shift();
      return direction(state);
    }
    if (Math.abs(dx) > Math.abs(dy)) return { x: dx > 0 ? 1 : -1, y: 0 };
    return { x: 0, y: dy > 0 ? 1 : -1 };
  }

  return { direction, replan };
}

/** Play the world forward for `seconds`, steered by the autopilot; return the events seen. */
function playFor(world, seconds) {
  const planner = createPlanner();
  let events = 0;
  const steps = Math.floor(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    events |= world.step(STEP, planner.direction(world.state), false);
    if (events & (EVENT_LEVEL | EVENT_WIN)) break;
  }
  return events;
}

/**
 * Set `world` to the named scene and return the screen to draw over it and the best time
 * to show. cover: mid-run with keys in hand; play: deeper in, more of the map filled;
 * exit: standing at the open exit; win: the level-clear panel.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'exit' && name !== 'win') {
    playFor(world, COVER_SECONDS);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'play') {
    // Finish level 1 first, then play into level 2: the bigger maze, mid-run, with the
    // minimap already filling in — a fresh level's empty map says nothing about the game.
    playFor(world, WIN_LIMIT_SECONDS);
    playFor(world, PLAY_AFTER_LEVEL_SECONDS);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'exit') {
    const planner = createPlanner();
    for (let i = 0; i < EXIT_LIMIT_SECONDS / STEP; i += 1) {
      const events = world.step(STEP, planner.direction(world.state), false);
      if (events & (EVENT_LEVEL | EVENT_WIN)) break;
      const s = world.state;
      if (s.exit.open) {
        const pc = Math.floor(s.player.x / CELL);
        const pr = Math.floor(s.player.y / CELL);
        if (Math.abs(pc - s.exit.c) + Math.abs(pr - s.exit.r) <= 1) break;
      }
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // win: play until the first level clears, then show its panel.
  const events = playFor(world, WIN_LIMIT_SECONDS);
  if (events & EVENT_WIN) return { screen: SCREEN_WIN, best: world.state.totalMs };
  return { screen: SCREEN_LEVEL, best: 0 };
}
