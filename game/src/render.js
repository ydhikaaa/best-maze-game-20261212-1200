// Drawing only: the world's state and the current screen in, pixels out. The 1280x720
// playfield is scaled to fit the window and centred, the margin filled with the backdrop
// colour. A camera follows the player through the maze; a lantern glow lights the cells near
// the player while the rest of the maze falls to a readable dim; the minimap fills in as the
// player explores. Text that holds a number is rebuilt only when the number changes, so a
// frame allocates nothing.

import { CELL, FIELD, FONT, LEVELS, PALETTE } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_LEVEL = 'level';
export const SCREEN_WIN = 'win';

/** The panel's width; its height grows with its lines. */
const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const MINIMAP = { width: 208, margin: 16, top: 60 };
const HUD_H = 44;

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

function formatTime(seconds) {
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const t = Math.floor((total % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${t}`;
}

function formatTotalMs(ms) {
  const total = Math.max(0, ms / 1000);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const t = Math.floor((total % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${t}`;
}

/** A stable per-cell shade from its coordinates, so the stonework never looks flat. */
function cellShade(c, r) {
  let h = (c * 374761393 + r * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const camera = { x: 0, y: 0 };
  let shake = 0;
  const timeLabel = cachedLabel('');
  const levelLabel = cachedLabel('LEVEL ');
  const stepsLabel = cachedLabel('STEPS ');
  const scoreLabel = cachedLabel('SCORE ');
  const bestLabel = cachedLabel('Best ');
  const keysLabel = cachedLabel('');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function bump(amount) {
    shake = Math.min(10, shake + amount);
  }

  function updateCamera(state) {
    const mazeW = state.cols * CELL;
    const mazeH = state.rows * CELL;
    const tx = state.player.x - FIELD.width / 2;
    const ty = state.player.y - FIELD.height / 2;
    camera.x = mazeW <= FIELD.width ? (mazeW - FIELD.width) / 2 : Math.max(0, Math.min(mazeW - FIELD.width, tx));
    camera.y = mazeH <= FIELD.height ? (mazeH - FIELD.height) / 2 : Math.max(0, Math.min(mazeH - FIELD.height, ty));
  }

  function drawMaze(state, time) {
    const { cols, rows, grid } = state;
    const c0 = Math.max(0, Math.floor(camera.x / CELL) - 1);
    const c1 = Math.min(cols - 1, Math.ceil((camera.x + FIELD.width) / CELL) + 1);
    const r0 = Math.max(0, Math.floor(camera.y / CELL) - 1);
    const r1 = Math.min(rows - 1, Math.ceil((camera.y + FIELD.height) / CELL) + 1);
    for (let r = r0; r <= r1; r += 1) {
      for (let c = c0; c <= c1; c += 1) {
        const x = c * CELL - camera.x;
        const y = r * CELL - camera.y;
        const shade = cellShade(c, r);
        if (grid[r * cols + c] === 1) {
          context.fillStyle = PALETTE.wallFace;
          context.fillRect(x, y, CELL, CELL);
          // A lit top edge where the wall meets open floor above it: the maze gains depth.
          if (r > 0 && grid[(r - 1) * cols + c] === 0) {
            context.fillStyle = PALETTE.wallTop;
            context.fillRect(x, y, CELL, 7);
          }
          context.fillStyle = 'rgba(255, 255, 255, 0.05)';
          context.fillRect(x, y, CELL, 2);
          context.fillStyle = PALETTE.wallEdge;
          context.fillRect(x, y + CELL - 3, CELL, 3);
        } else {
          context.fillStyle = shade > 0.5 ? PALETTE.floorA : PALETTE.floorB;
          context.fillRect(x, y, CELL, CELL);
          context.fillStyle = `rgba(255, 255, 255, ${0.02 + shade * 0.03})`;
          context.fillRect(x + 3, y + 3, CELL - 6, CELL - 6);
        }
      }
    }
    // The exit's beacon: a tall column of light, visible across the maze so the way out is marked.
    const exit = state.exit;
    const ex = exit.c * CELL + CELL / 2 - camera.x;
    const ey = exit.r * CELL + CELL / 2 - camera.y;
    const beam = context.createLinearGradient(0, ey - 130, 0, ey + 20);
    const beamColor = exit.open ? 'rgba(125, 255, 176, 0.20)' : 'rgba(57, 217, 138, 0.10)';
    beam.addColorStop(0, 'rgba(125, 255, 176, 0)');
    beam.addColorStop(1, beamColor);
    context.fillStyle = beam;
    context.fillRect(ex - 10, ey - 130, 20, 150);
  }

  function drawItems(state, time) {
    const { cols } = state;
    for (const coin of state.coins) {
      if (coin.got) continue;
      const x = coin.c * CELL + CELL / 2 - camera.x;
      const y = coin.r * CELL + CELL / 2 - camera.y;
      const pulse = 0.75 + 0.25 * Math.sin(time * 3 + coin.phase);
      context.fillStyle = PALETTE.coin;
      context.globalAlpha = pulse;
      context.beginPath();
      context.arc(x, y, 6, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
    }
    for (const spike of state.spikes) {
      const x = spike.c * CELL - camera.x;
      const y = spike.r * CELL - camera.y;
      context.fillStyle = PALETTE.spikeBase;
      context.fillRect(x + 6, y + CELL - 12, CELL - 12, 8);
      context.fillStyle = spike.armed ? PALETTE.spike : '#6b7280';
      for (let i = 0; i < 3; i += 1) {
        const bx = x + 6 + i * 10;
        context.beginPath();
        context.moveTo(bx, y + CELL - 10);
        context.lineTo(bx + 5, y + CELL - 24);
        context.lineTo(bx + 10, y + CELL - 10);
        context.closePath();
        context.fill();
      }
    }
    for (const key of state.keys) {
      if (key.got) continue;
      const x = key.c * CELL + CELL / 2 - camera.x;
      const y = key.r * CELL + CELL / 2 - camera.y;
      const glow = context.createRadialGradient(x, y, 2, x, y, 22);
      glow.addColorStop(0, 'rgba(255, 179, 71, 0.55)');
      glow.addColorStop(1, 'rgba(255, 179, 71, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(x, y, 22, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.key;
      context.save();
      context.translate(x, y + Math.sin(time * 2.4) * 2);
      context.rotate(Math.PI / 4);
      context.fillRect(-7, -7, 14, 14);
      context.fillStyle = PALETTE.keyGlow;
      context.fillRect(-3, -3, 6, 6);
      context.restore();
    }
    // The exit door: a locked green gate, or a bright open portal once every key is found.
    const exit = state.exit;
    const ex = exit.c * CELL - camera.x;
    const ey = exit.r * CELL - camera.y;
    if (exit.open) {
      const pulse = 0.7 + 0.3 * Math.sin(time * 4);
      const glow = context.createRadialGradient(ex + CELL / 2, ey + CELL / 2, 4, ex + CELL / 2, ey + CELL / 2, 44);
      glow.addColorStop(0, `rgba(125, 255, 176, ${0.55 * pulse})`);
      glow.addColorStop(1, 'rgba(125, 255, 176, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(ex + CELL / 2, ey + CELL / 2, 44, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.exitOpen;
      context.fillRect(ex + 6, ey + 4, CELL - 12, CELL - 8);
      context.fillStyle = '#0b0a12';
      context.font = `bold 22px ${FONT}`;
      context.textAlign = 'center';
      context.fillText('EXIT', ex + CELL / 2, ey + CELL / 2 + 8);
    } else {
      context.fillStyle = PALETTE.exitClosed;
      context.fillRect(ex + 6, ey + 4, CELL - 12, CELL - 8);
      // A padlock drawn from shapes (no emoji: headless fonts may not carry one).
      const px = ex + CELL / 2;
      const py = ey + CELL / 2;
      context.strokeStyle = PALETTE.exitGlow;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(px, py - 4, 6, Math.PI, 0);
      context.stroke();
      context.fillStyle = PALETTE.exitGlow;
      context.fillRect(px - 8, py - 4, 16, 12);
      context.fillStyle = PALETTE.exitClosed;
      context.beginPath();
      context.arc(px, py + 2, 2.5, 0, Math.PI * 2);
      context.fill();
      context.font = `11px ${FONT}`;
      context.fillStyle = PALETTE.muted;
      context.textAlign = 'center';
      context.fillText(`${state.keysGot}/${state.keysTotal} keys`, ex + CELL / 2, ey + CELL + 14);
    }
    for (const wisp of state.wisps) {
      const x = wisp.x - camera.x;
      const y = wisp.y - camera.y + Math.sin(time * 2 + wisp.seed) * 3;
      const glow = context.createRadialGradient(x, y, 2, x, y, 26);
      glow.addColorStop(0, 'rgba(179, 136, 255, 0.5)');
      glow.addColorStop(1, 'rgba(179, 136, 255, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(x, y, 26, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.wisp;
      context.beginPath();
      context.arc(x, y, 13, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.wispEye;
      context.beginPath();
      context.arc(x - 4, y - 2, 2.5, 0, Math.PI * 2);
      context.arc(x + 4, y - 2, 2.5, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPlayer(state, time) {
    const p = state.player;
    const x = p.x - camera.x;
    const y = p.y - camera.y;
    const bob = p.moving ? Math.sin(time * 14) * 1.5 : 0;
    const glow = context.createRadialGradient(x, y, 8, x, y, 150);
    glow.addColorStop(0, 'rgba(255, 190, 100, 0.30)');
    glow.addColorStop(1, 'rgba(255, 190, 100, 0)');
    context.fillStyle = glow;
    context.beginPath();
    context.arc(x, y, 150, 0, Math.PI * 2);
    context.fill();
    // Blink while stunned after a spike: hidden on every other tenth of a second.
    if (p.stun === 0 || Math.floor(p.stun * 10) % 2 === 1) {
      context.fillStyle = PALETTE.playerCoat;
      context.beginPath();
      context.arc(x, y + bob, 13, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.player;
      context.beginPath();
      context.arc(x, y + bob - 2, 8, 0, Math.PI * 2);
      context.fill();
      // A small lantern dot swinging ahead of the player, in the direction of travel.
      const lx = x + p.dirX * 16;
      const ly = y + bob + p.dirY * 16;
      context.fillStyle = PALETTE.key;
      context.beginPath();
      context.arc(lx, ly, 4, 0, Math.PI * 2);
      context.fill();
    }
  }

  /** The lantern's darkness: far cells fall to a readable dim, never to black. */
  function drawDarkness(state) {
    const x = state.player.x - camera.x;
    const y = state.player.y - camera.y;
    const grad = context.createRadialGradient(x, y, 90, x, y, 430);
    grad.addColorStop(0, 'rgba(11, 10, 18, 0)');
    grad.addColorStop(0.55, 'rgba(11, 10, 18, 0.18)');
    grad.addColorStop(1, 'rgba(11, 10, 18, 0.62)');
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  function drawHud(state, muted) {
    context.fillStyle = PALETTE.hudPanel;
    context.fillRect(0, 0, FIELD.width, HUD_H);
    context.fillStyle = PALETTE.hudBorder;
    context.fillRect(0, HUD_H - 1, FIELD.width, 1);
    context.textBaseline = 'top';
    text(`LEVEL ${state.level} / ${LEVELS.length}`, 20, 12, 24, PALETTE.text, 'left');
    text(timeLabel(formatTime(state.elapsed)), FIELD.width / 2, 10, 28, PALETTE.text, 'center');
    text(stepsLabel(state.steps), FIELD.width - 320, 12, 24, PALETTE.text, 'left');
    text(scoreLabel(state.score), FIELD.width - 180, 12, 24, PALETTE.text, 'left');
    // Ember keys as diamonds: filled for found, hollow for missing.
    const kx = FIELD.width - 340;
    for (let i = 0; i < state.keysTotal; i += 1) {
      const cx = kx - i * 26;
      context.save();
      context.translate(cx, 22);
      context.rotate(Math.PI / 4);
      context.fillStyle = i < state.keysGot ? PALETTE.key : 'rgba(255, 179, 71, 0.25)';
      context.fillRect(-7, -7, 14, 14);
      context.restore();
    }
    context.textBaseline = 'alphabetic';
    text(muted ? 'MUTED (M)' : '', FIELD.width - 20, FIELD.height - 12, 14, PALETTE.muted, 'right');
  }

  function drawMinimap(state) {
    const { cols, rows, grid, visited } = state;
    const scale = MINIMAP.width / (cols * CELL);
    const height = rows * CELL * scale;
    const x0 = FIELD.width - MINIMAP.width - MINIMAP.margin;
    const y0 = FIELD.height - height - MINIMAP.margin;
    context.fillStyle = PALETTE.hudPanel;
    context.fillRect(x0 - 6, y0 - 6, MINIMAP.width + 12, height + 12);
    context.strokeStyle = PALETTE.hudBorder;
    context.lineWidth = 1;
    context.strokeRect(x0 - 6, y0 - 6, MINIMAP.width + 12, height + 12);
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const i = r * cols + c;
        if (!visited[i]) continue;
        const x = x0 + c * CELL * scale;
        const y = y0 + r * CELL * scale;
        const w = CELL * scale + 0.5;
        context.fillStyle = grid[i] === 1 ? PALETTE.minimapWall : PALETTE.minimapFloor;
        context.fillRect(x, y, w, w);
      }
    }
    // The exit is always marked on the map: the way out is never a secret.
    context.fillStyle = PALETTE.minimapExit;
    context.fillRect(x0 + state.exit.c * CELL * scale - 1, y0 + state.exit.r * CELL * scale - 1, CELL * scale + 2, CELL * scale + 2);
    for (const key of state.keys) {
      if (key.got) continue;
      if (!visited[key.r * cols + key.c]) continue;
      context.fillStyle = PALETTE.minimapKey;
      context.fillRect(x0 + key.c * CELL * scale, y0 + key.r * CELL * scale, CELL * scale, CELL * scale);
    }
    context.fillStyle = PALETTE.minimapPlayer;
    context.beginPath();
    context.arc(x0 + (state.player.x / CELL) * CELL * scale, y0 + (state.player.y / CELL) * CELL * scale, 4, 0, Math.PI * 2);
    context.fill();
    context.textBaseline = 'alphabetic';
    text('MAP', x0, y0 - 8, 12, PALETTE.muted, 'left');
  }

  function drawPanel(title, lines, prompt, accent) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = 'rgba(11, 10, 18, 0.82)';
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = accent || PALETTE.hudBorder;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 24, PALETTE.gold, 'center');
  }

  /** Paint one frame: the maze, then the HUD, the minimap and a panel for the screen. */
  function draw(state, screen, best, muted, time) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    updateCamera(state);
    const shx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const shy = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    if (shake > 0) shake = Math.max(0, shake - 0.6);
    context.setTransform(view.scale, 0, 0, view.scale, view.x + shx * view.scale, view.y + shy * view.scale);
    drawMaze(state, time);
    drawItems(state, time);
    drawPlayer(state, time);
    drawDarkness(state);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Find every ember key, unlock the green exit, escape the maze.',
        'Move with WASD or arrow keys — or click a cell to walk there.',
        'Spikes cost 5 seconds. Wisps send you back to the start.',
        '',
        best > 0 ? bestLabel(`Best escape ${formatTotalMs(best)}`) : 'Three levels. One lantern. No map but the one you fill.',
      ];
      drawPanel('EMBER LABYRINTH', lines, 'Press Space or click to play', PALETTE.key);
      return;
    }
    drawHud(state, muted);
    drawMinimap(state);
    context.textBaseline = 'alphabetic';
    text('WASD / arrows move · click to walk · P pause · M mute', 20, FIELD.height - 12, 14, PALETTE.muted, 'left');
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The maze will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_LEVEL) {
      const done = state.lastLevel || { level: state.level - 1, elapsed: state.elapsed, steps: state.steps, coinsGot: state.coinsGot, keysGot: state.keysGot, score: state.score };
      const lines = [
        `Level ${done.level} escaped in ${formatTime(done.elapsed)}`,
        `${done.steps} steps · ${done.coinsGot} coins · ${done.keysGot} ember keys`,
        `Score ${done.score}`,
      ];
      drawPanel('LEVEL CLEAR', lines, state.level < LEVELS.length ? 'Press Space for the next level' : 'Press Space to see your escape', PALETTE.exitGlow);
    } else if (screen === SCREEN_WIN) {
      const lines = [
        `You escaped the Ember Labyrinth in ${formatTotalMs(state.totalMs)}`,
        `Final score ${state.score} · best escape ${formatTotalMs(best)}`,
        '',
      ];
      drawPanel('ESCAPED!', lines, 'Press Space to play again', PALETTE.exitGlow);
    }
  }

  /** Canvas CSS pixels to logical field pixels, or null when the point is outside the field. */
  function toLogical(cssX, cssY) {
    const ratio = window.devicePixelRatio || 1;
    const x = (cssX * ratio - view.x) / view.scale;
    const y = (cssY * ratio - view.y) / view.scale;
    if (x < 0 || y < 0 || x >= FIELD.width || y >= FIELD.height) return null;
    return { x, y };
  }

  /** The maze cell under a logical field point, or null when the point is off the maze. */
  function cellAt(x, y, state) {
    const wx = x + camera.x;
    const wy = y + camera.y;
    const c = Math.floor(wx / CELL);
    const r = Math.floor(wy / CELL);
    if (c < 0 || r < 0 || c >= state.cols || r >= state.rows) return null;
    return { c, r };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, bump, toLogical, cellAt };
}
