// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The
// game moves between five screens: title, play, paused, level-clear and escaped.
//
// ?seed=N fixes the maze layout. ?shot=cover|play|exit|win (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, CELL, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_COIN, EVENT_KEY, EVENT_LEVEL, EVENT_SPIKE, EVENT_UNLOCK, EVENT_WIN, EVENT_WISP } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_LEVEL, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, audio.isMuted(), world.state.elapsed);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let lastCell = null;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each event.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    lastCell = null;
    screen = SCREEN_PLAY;
    announce('Playing. Find the ember keys, then reach the green exit.');
  }

  function endRun() {
    screen = SCREEN_WIN;
    if (best === 0 || world.state.totalMs < best) {
      best = world.state.totalMs;
      saveBest(best);
    }
    announce(`Escaped in ${Math.round(world.state.totalMs / 1000)} seconds.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_WIN)) {
      audio.unlock();
      startGame();
    } else if (actions & ACTION_CONFIRM && screen === SCREEN_LEVEL) {
      audio.unlock();
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    const click = input.takeClick();
    if (click !== null && screen === SCREEN_PLAY) {
      audio.unlock();
      const logical = renderer.toLogical(click.x, click.y);
      if (logical !== null) {
        const cell = renderer.cellAt(logical.x, logical.y, world.state);
        if (cell !== null) world.clickTo(cell.c, cell.r);
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { x: 0, y: 0 }, true);
      return;
    }
    const events = world.step(STEP, input.move(), false);
    const cell = `${Math.floor(world.state.player.x / CELL)},${Math.floor(world.state.player.y / CELL)}`;
    if (cell !== lastCell && world.state.player.moving) audio.play('step');
    lastCell = cell;
    if (events & EVENT_COIN) audio.play('coin');
    if (events & EVENT_KEY) {
      audio.play('key');
      announce(`Ember key ${world.state.keysGot} of ${world.state.keysTotal}.`);
    }
    if (events & EVENT_UNLOCK) {
      audio.play('unlock');
      announce('The exit is open. Run for the green door.');
    }
    if (events & EVENT_SPIKE) {
      audio.play('spike');
      renderer.bump(6);
      announce('Spike trap. Five seconds added.');
    }
    if (events & EVENT_WISP) {
      audio.play('wisp');
      renderer.bump(8);
      announce('A wisp caught you. Back to the start, ten seconds added.');
    }
    if (events & EVENT_LEVEL) {
      audio.play('level');
      screen = SCREEN_LEVEL;
      announce('Level clear.');
    } else if (events & EVENT_WIN) {
      audio.play('win');
      endRun();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, audio.isMuted(), world.state.elapsed);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Ember Labyrinth. Press Space or click to play.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
