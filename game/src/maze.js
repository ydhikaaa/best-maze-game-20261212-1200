// Maze generation and pathfinding, with no drawing and no browser in it. A maze is a grid of
// cells where 1 is a wall and 0 is open floor, carved by a recursive backtracker, then opened
// with a few extra loops so there is always more than one route. Keys, the exit, coins, spikes
// and wisps are placed by walking distance from the start, so the far corners of the maze are
// the ones worth reaching. Breadth-first search answers "how do I get there" for the autopilot
// and for click-to-move.

export const WALL = 1;
export const OPEN = 0;

/** The four neighbour steps: north, east, south, west. */
const DIRS = [
  { dc: 0, dr: -1 },
  { dc: 1, dr: 0 },
  { dc: 0, dr: 1 },
  { dc: -1, dr: 0 },
];

function indexOf(cols, c, r) {
  return r * cols + c;
}

/** Carve a perfect maze of `cols` by `rows` cells (both odd) with the seeded random. */
export function generateMaze(cols, rows, random) {
  const grid = new Uint8Array(cols * rows).fill(WALL);
  const stack = [{ c: 1, r: 1 }];
  grid[indexOf(cols, 1, 1)] = OPEN;
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = [];
    for (const d of DIRS) {
      const nc = cell.c + d.dc * 2;
      const nr = cell.r + d.dr * 2;
      if (nc > 0 && nr > 0 && nc < cols - 1 && nr < rows - 1 && grid[indexOf(cols, nc, nr)] === WALL) {
        options.push(d);
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const d = options[Math.floor(random() * options.length)];
    grid[indexOf(cols, cell.c + d.dc, cell.r + d.dr)] = OPEN;
    grid[indexOf(cols, cell.c + d.dc * 2, cell.r + d.dr * 2)] = OPEN;
    stack.push({ c: cell.c + d.dc * 2, r: cell.r + d.dr * 2 });
  }
  // Knock out a few interior walls so the maze has loops: a wrong turn is a detour, not a
  // trap, and there is usually a way around a spike trap.
  const loops = Math.floor((cols * rows) / 45);
  for (let n = 0; n < loops; n += 1) {
    const c = 1 + Math.floor(random() * (cols - 2));
    const r = 1 + Math.floor(random() * (rows - 2));
    if (grid[indexOf(cols, c, r)] !== WALL) continue;
    const horizontal = grid[indexOf(cols, c - 1, r)] === OPEN && grid[indexOf(cols, c + 1, r)] === OPEN;
    const vertical = grid[indexOf(cols, c, r - 1)] === OPEN && grid[indexOf(cols, c, r + 1)] === OPEN;
    if (horizontal !== vertical) grid[indexOf(cols, c, r)] = OPEN;
  }
  return grid;
}

/**
 * Breadth-first distances from (startC, startR) over open cells; -1 where unreachable.
 * Also returns the farthest reachable cell, which is where the exit belongs.
 */
export function bfsDistances(grid, cols, rows, startC, startR) {
  const dist = new Int32Array(cols * rows).fill(-1);
  const queue = [indexOf(cols, startC, startR)];
  dist[queue[0]] = 0;
  let farthest = { c: startC, r: startR, d: 0 };
  for (let head = 0; head < queue.length; head += 1) {
    const at = queue[head];
    const c = at % cols;
    const r = Math.floor(at / cols);
    for (const d of DIRS) {
      const nc = c + d.dc;
      const nr = r + d.dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const ni = indexOf(cols, nc, nr);
      if (grid[ni] !== OPEN || dist[ni] !== -1) continue;
      dist[ni] = dist[at] + 1;
      queue.push(ni);
      if (dist[ni] > farthest.d) farthest = { c: nc, r: nr, d: dist[ni] };
    }
  }
  return { dist, farthest };
}

/**
 * The shortest open-cell path from (fromC, fromR) to (toC, toR), as a list of cells.
 * `blocked(c, r)` names cells the path must avoid (spike traps, for the autopilot):
 * a cell is skipped unless it is the start or the target.
 */
export function bfsPath(grid, cols, rows, fromC, fromR, toC, toR, blocked) {
  if (fromC === toC && fromR === toR) return [{ c: fromC, r: fromR }];
  const prev = new Int32Array(cols * rows).fill(-1);
  const queue = [indexOf(cols, fromC, fromR)];
  prev[queue[0]] = queue[0];
  for (let head = 0; head < queue.length; head += 1) {
    const at = queue[head];
    if (at === indexOf(cols, toC, toR)) break;
    const c = at % cols;
    const r = Math.floor(at / cols);
    for (const d of DIRS) {
      const nc = c + d.dc;
      const nr = r + d.dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const ni = indexOf(cols, nc, nr);
      if (grid[ni] !== OPEN || prev[ni] !== -1) continue;
      if (blocked && (nc !== toC || nr !== toR) && blocked(nc, nr)) continue;
      prev[ni] = at;
      queue.push(ni);
    }
  }
  const target = indexOf(cols, toC, toR);
  if (prev[target] === -1) return [];
  const path = [];
  let at = target;
  while (at !== queue[0]) {
    path.push({ c: at % cols, r: Math.floor(at / cols) });
    at = prev[at];
  }
  path.push({ c: fromC, r: fromR });
  path.reverse();
  return path;
}

/** Is the cell at (c, r) open floor? Anything outside the maze counts as a wall. */
export function isOpen(grid, cols, rows, c, r) {
  if (c < 0 || r < 0 || c >= cols || r >= rows) return false;
  return grid[indexOf(cols, c, r)] === OPEN;
}

/** All open cells, in reading order — handy for scattering coins and spikes. */
export function openCells(grid, cols, rows) {
  const cells = [];
  for (let r = 1; r < rows - 1; r += 1) {
    for (let c = 1; c < cols - 1; c += 1) {
      if (grid[indexOf(cols, c, r)] === OPEN) cells.push({ c, r });
    }
  }
  return cells;
}
