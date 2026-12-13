// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** One maze cell, in logical pixels. The camera shows about 32 by 18 cells. */
export const CELL = 40;

/** The player walks this many cells a second; diagonal movement is never faster. */
export const PLAYER = {
  radius: 13,
  speed: 7.2,
  stunAfterSpike: 0.45,
};

/** Lantern light: cells nearer than this are fully lit, further ones fall to dark. */
export const LANTERN = { radius: 5.2, softEdge: 2.2 };

/** Levels, in order: maze size in cells, ember keys to find, coins, spike traps, wisps. */
export const LEVELS = [
  { cols: 21, rows: 15, keys: 2, coins: 14, spikes: 4, wisps: 0 },
  { cols: 25, rows: 17, keys: 3, coins: 18, spikes: 8, wisps: 1 },
  { cols: 29, rows: 19, keys: 4, coins: 22, spikes: 12, wisps: 2 },
];

/** Seconds added to the clock for a mistake: a spike step, or a wisp catching you. */
export const PENALTY = { spike: 5, wisp: 10 };

export const SCORE = { coin: 10, key: 50, levelBase: 500, levelPerSecond: 5 };

/** Where the best total time is kept between visits (this browser only). */
export const BEST_KEY = 'ember-labyrinth.best-ms';

/** A wisp drifts this many cells a second and gives chase inside this many cells. */
export const WISP = { speed: 3.4, chaseRadius: 6, touchRadius: 0.7 };

export const PALETTE = {
  backdrop: '#0b0a12',
  floorA: '#221d33',
  floorB: '#1d1930',
  floorLitA: '#3a2f52',
  floorLitB: '#332b4a',
  wallTop: '#5b4a7d',
  wallFace: '#33284f',
  wallEdge: '#171226',
  exitClosed: '#3f6b4f',
  exitOpen: '#7dffb0',
  exitGlow: '#39d98a',
  key: '#ffb347',
  keyGlow: '#ff9d00',
  coin: '#f2c94c',
  spike: '#c9d4e6',
  spikeBase: '#4a4a58',
  wisp: '#b388ff',
  wispEye: '#ffffff',
  player: '#ffd9a0',
  playerCoat: '#e2725b',
  hudPanel: 'rgba(12, 10, 22, 0.72)',
  hudBorder: '#4a3f6b',
  text: '#f2ead8',
  muted: '#a89cc4',
  gold: '#f2c94c',
  danger: '#ff6b6b',
  minimapWall: '#6b5b8f',
  minimapFloor: '#2c2547',
  minimapUnseen: '#0b0a12',
  minimapPlayer: '#ffd9a0',
  minimapExit: '#39d98a',
  minimapKey: '#ffb347',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
