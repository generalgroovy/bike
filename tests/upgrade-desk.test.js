import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeInnerRing } from '../src/inner-ring-city.js';
import { BerlinPlaytest, FIXED_STEP, replayRun } from '../src/game-berlin-playtest.js';
import { createUpgradeDesk, upgradeExamples } from '../src/upgrade-desk.js';

const city = decodeInnerRing({
  metadata: { id: 'one-block', schema: 1, crs: 'EPSG:25833', metersPerUnit: 10,
    scope: 'full-city', bounds: { x1: 0, x2: 120, y1: 0, y2: 10 } },
  regions: [{ id: 'mitte', name: 'Mitte', depot: 0, center: [60, 0],
    polygons: [[[[0, 0], [120, 0], [120, 10], [0, 0]]]] }],
  nodes: [[0, 0, 'mitte', 'A', 'Depot'], [120, 0, 'mitte', 'B', 'Door']],
  depot: 0, addressIds: [0, 1], names: ['Street'], edges: [[0, 1, 0, 0, 'B']],
  streets: [[[0, 1], 0, 'street', 'road', true, 0]], boundary: []
});
function shift() {
  const game = new BerlinPlaytest({ city, seed: 'DOOR' });
  game.upgradePending = true;
  game.paused = false;
  return game;
}

for (const id of ['legs', 'rest']) test(`${id} preview matches the live planner after choosing`, () => {
  const game = shift(), rider = game.couriers[0], job = game.deliveries[1];
  game.dispatch({ type: 'radio', jobId: job.id, channel: 'open' });
  assert.ok(game.claim(rider, job));
  const state = () => JSON.stringify([game.exportRun(), game.modifiers, game.couriers, game.deliveries, game.rng]);
  const before = state(), base = game.riderTour(rider);
  const example = upgradeExamples(game)[id];
  assert.equal(state(), before);
  assert.ok(game.dispatch({ type: 'upgrade', id }));
  const actual = game.riderTour(rider);
  assert.ok(example.includes(rider.name));
  assert.ok(example.includes(id === 'legs'
    ? `${Math.ceil(base.tourSeconds)}s → ${Math.ceil(actual.tourSeconds)}s`
    : `${base.endurance.projected} → ${actual.endurance.projected}`));
});

test('waiting jobs are conditional and closed windows can erase the time saving', () => {
  const game = shift(), job = game.deliveries[0];
  game.dispatch({ type: 'radio', jobId: job.id, channel: 'priority' });
  job.deliverAfter = 50;
  const { legs, radio } = upgradeExamples(game);
  assert.match(radio, /2\/3 used · 1 → 2 free · room for Priority/);
  assert.match(legs, /If Kira takes D0 .*either way .*window/);
  assert.equal(job.status, 'waiting');
  game.deliveries = [];
  assert.match(upgradeExamples(game).legs, /60s ride/);
});

test('a call made while comparing upgrades replays on the same tick, before and after the choice', () => {
  const game = new BerlinPlaytest({ city, seed: 'DOOR' });
  game.dispatch({ type: 'pause', paused: false });
  for (let i = 0; i < 3700 && !game.upgradePending; i++) game.update(FIXED_STEP);
  assert.ok(game.upgradePending);
  assert.ok(game.dispatch({ type: 'radio', jobId: game.deliveries[0].id, channel: 'priority' }));
  const pending = replayRun(game.exportRun(), { city });
  assert.ok(pending.upgradePending);
  assert.deepEqual(upgradeExamples(pending), upgradeExamples(game));
  assert.ok(game.dispatch({ type: 'upgrade', id: 'radio' }));
  const restored = replayRun(game.exportRun(), { city });
  assert.equal(restored.radioSlots, 4);
  assert.deepEqual(restored.exportRun(), game.exportRun());
});

test('inspect pauses across renders, updates the comparison on return and resets on a new shift', t => {
  class Control extends EventTarget {
    children = [];
    open = false;
    showModal() { this.open = true; }
    close() { this.open = false; }
    focus() { this.focused = true; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren() { this.children = []; }
    click() { this.dispatchEvent(new Event('click')); }
  }
  const dialog = new Control(), inspect = new Control(), pause = new Control(), list = new Control();
  const controls = { '#upgrade-dialog': dialog, '#inspect-upgrade': inspect, '#pause': pause, '#upgrade-list': list };
  const original = globalThis.document;
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
  globalThis.document = { querySelector: id => controls[id], createElement: () => new Control() };
  let game = shift();
  const render = () => desk.update(game, dialog.open);
  const desk = createUpgradeDesk({ onOpen() {}, render, choose(id) {
    game.dispatch({ type: 'upgrade', id });
    render();
  } });
  desk.update(game, true);
  assert.ok(!dialog.open);
  render();
  assert.ok(dialog.open);
  inspect.click();
  game.update(FIXED_STEP);
  render();
  assert.ok(!dialog.open && pause.focused);
  assert.equal(game.tick, 0);
  assert.deepEqual(game.actions, []);
  game.dispatch({ type: 'radio', jobId: game.deliveries[0].id, channel: 'priority' });
  desk.open();
  assert.ok(dialog.open);
  assert.match(list.children[0].children[2].textContent, /2\/3 used/);
  dialog.dispatchEvent(new Event('cancel'));
  render();
  assert.ok(!dialog.open);
  game = shift();
  render();
  assert.ok(dialog.open);
  list.children[0].click();
  assert.ok(!dialog.open);
  assert.equal(game.radioSlots, 4);
  assert.equal(game.actions.length, 1);
});
