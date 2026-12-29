import test from 'node:test';
import assert from 'node:assert/strict';
import { BerlinPlaytest, FIXED_STEP, replayRun } from '../src/game-berlin-playtest.js';
import { postcardFor } from '../src/shift-postcard.js';
import { shiftDebrief } from '../src/shift-debrief.js';

function gameWith(...deliveries) {
  return {
    deliveries, couriers: [{ id: 'c0', name: 'Kira', completed: 1 }],
    fullCity: true, startRegion: 'mitte', ruleset: 'berlin-dispatch-v8', seed: 'SAME-SHIFT',
    mode: 'training', outcome: 'success', completed: 6, config: { target: 6 },
    bestChain: 3, failed: 1, startingCash: 10, cash: 53
  };
}

test('misses are separated by stage and the example uses the highest final fee', () => {
  const game = gameWith(
    { id: 'd0', status: 'failed', failureKind: 'never-called', reward: 18, originalReward: 25 },
    { id: 'd1', status: 'failed', failureKind: 'called-unclaimed', reward: 19 },
    { id: 'd2', status: 'failed', failureKind: 'claimed-late', reward: 20,
      courierId: 'c0', createdAt: 4, firstCalledAt: 21, claimedAt: 30, deadlineAt: 70 },
    { id: 'd3', status: 'failed', failureKind: 'never-called', reward: 12 },
    { id: 'd4', status: 'waiting', reward: 32 },
    { id: 'd5', status: 'completed', reward: 50 }
  );
  const { causes, example } = shiftDebrief(game, postcardFor(game));
  assert.deepEqual(causes.map(c => [c.kind, c.count]), [
    ['never-called', 2], ['called-unclaimed', 1], ['claimed-late', 1]
  ]);
  assert.match(example.title, /D2.*€20/);
  assert.match(example.detail, /17s.*Kira accepted with 40s left/);
});

test('no-call and withdrawn-call examples never report a fictitious broadcast duration', () => {
  const job = { id: 'd1', status: 'failed', failureKind: 'never-called', createdAt: 10, failedAt: 70,
    deadlineAt: 70, firstCalledAt: null, reward: 14, dropoffAddress: 'Torstraße 4' };
  const game = gameWith(job);
  assert.match(shiftDebrief(game).example.detail, /Torstraße 4 expired after 60s without a call/);
  Object.assign(job, { failureKind: 'called-unclaimed', firstCalledAt: 11,
    callHistory: [{ at: 11, channel: 'local' }, { at: 12, channel: null }] });
  const { example } = shiftDebrief(game);
  assert.match(example.detail, /first called 1s.*No rider accepted/);
  assert.doesNotMatch(example.detail, /59s/);
});

test('a clean run highlights the smallest actual deadline buffer and any negotiated time', () => {
  const game = gameWith(
    { id: 'd0', status: 'completed', deadlineAt: 45, completedAt: 25, courierId: 'c0' },
    { id: 'd1', status: 'completed', deadlineAt: 70, completedAt: 69.8, courierId: 'c0',
      dropoffAddress: 'Torstraße 4', extended: true, deadlineAdded: 20, feeConcession: 4 },
    { id: 'd2', status: 'completed', deadlineAt: 100, completedAt: null }
  );
  const { causes, example } = shiftDebrief(game);
  assert.deepEqual(causes, []);
  assert.match(example.title, /D1.*Closest finish/);
  assert.match(example.detail, /Kira delivered to Torstraße 4 with under 1s to spare/);
  assert.match(example.tip, /€4.*20s/);
});

test('the first tick is a valid call time, unavailable timestamps are omitted', () => {
  const job = { id: 'd0', status: 'completed', createdAt: 0, firstCalledAt: 0 };
  const game = gameWith(job);
  assert.equal(shiftDebrief(game).example.tip, 'You called immediately.');
  job.firstCalledAt = null;
  const { example } = shiftDebrief(game);
  assert.equal(example.tip, '');
  assert.doesNotMatch(JSON.stringify(example), /NaN|undefined|spare|Closest finish|0s/);
});

test('signing off with work still waiting is different from missing its deadline', () => {
  const game = gameWith({ id: 'd7', status: 'waiting', deadlineAt: 250 });
  game.outcome = 'team-left';
  const { causes, example } = shiftDebrief(game);
  assert.deepEqual(causes, []);
  assert.match(example.title, /D7.*Still open/);
  assert.equal(shiftDebrief(gameWith()).example, null);
});

test('the previous best is compared only within the exact challenge, without pooling results', () => {
  const game = gameWith();
  const card = postcardFor(game);
  const previous = postcardFor({ ...game, outcome: 'target-missed', completed: 4, bestChain: 0, failed: 2, cash: 5 });
  const before = structuredClone([card, previous]);
  assert.deepEqual(shiftDebrief(game, card, previous).comparison, [
    ['Result', 'Below target', 'Won'], ['Stamps', 1, 3], ['Delivered', 4, 6],
    ['Missed', 2, 1], ['Net', '−€5', '€43']
  ]);
  assert.deepEqual([card, previous], before);
  assert.equal(shiftDebrief(game, card).comparison, null);
  for (const change of [{ seed: 'other' }, { startRegion: 'moabit' }, { mode: 'standard' }, { ruleset: 'berlin-dispatch-v7' }, { fullCity: false }]) {
    assert.equal(shiftDebrief(game, card, postcardFor({ ...game, ...change })).comparison, null);
  }
});

test('a real replay gives identical evidence without changing the shift, riders, routes or RNG', () => {
  const game = new BerlinPlaytest({ seed: 'DEBRIEF' });
  game.dispatch({ type: 'radio', jobId: 'd0', channel: 'open' });
  game.dispatch({ type: 'pause', paused: false });
  for (let i = 0; i < 12000 && !game.gameOver; i++) {
    if (game.upgradePending) game.dispatch({ type: 'upgrade', id: 'legs' });
    game.update(FIXED_STEP);
  }
  assert.ok(game.gameOver && game.completed && game.failed);
  const snapshot = () => JSON.stringify([game.exportRun(), game.couriers, game.deliveries, game.rng, [...game.routeCache]]);
  const initial = snapshot();
  const report = shiftDebrief(game, postcardFor(game));
  assert.equal(report.causes.reduce((sum, cause) => sum + cause.count, 0), game.failed);
  const replay = replayRun(game.exportRun());
  assert.deepEqual(shiftDebrief(replay, postcardFor(replay)), report);
  assert.equal(snapshot(), initial);
});
