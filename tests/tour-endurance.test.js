import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeInnerRing } from '../src/inner-ring-city.js';
import { BerlinPlaytest, FIXED_STEP, replayRun } from '../src/game-berlin-playtest.js';

// Two parcels share a single uninterrupted street. There is no riding between
// the two handovers, so completion fatigue is isolated from travel estimates.
const city = decodeInnerRing({
  metadata: { id: 'one-block', schema: 1, crs: 'EPSG:25833', metersPerUnit: 10,
    scope: 'full-city', bounds: { x1: 0, x2: 120, y1: 0, y2: 10 } },
  regions: [{ id: 'mitte', name: 'Mitte', depot: 0, center: [60, 0],
    polygons: [[[[0, 0], [120, 0], [120, 10], [0, 0]]]] }],
  nodes: [[0, 0, 'mitte', 'A', 'Depot'], [120, 0, 'mitte', 'B', 'Door']],
  depot: 0, addressIds: [0, 1], names: ['Street'], edges: [[0, 1, 0, 0, 'B']],
  streets: [[[0, 1], 0, 'street', 'road', true, 0]], boundary: []
});

function advanceUntil(game, reached) {
  for (let i = 0; i < 1800 && !reached(); i++) game.update(FIXED_STEP);
  assert.ok(reached(), 'Expected the next milestone within 30 seconds');
}

test('one projection covers the remaining street and each pending delivery exactly once', () => {
  const game = new BerlinPlaytest({ city, seed: 'DOOR' });
  const [first, second] = game.deliveries, [rider] = game.couriers;
  const accept = job => {
    game.dispatch({ type: 'radio', jobId: job.id, channel: 'open' });
    assert.ok(game.claim(rider, job));
  };
  accept(first);
  assert.equal(rider.phase, 'loading');
  const preview = game.offerConsequences(rider, second);
  assert.deepEqual(preview.itinerary.map(stop => stop.kind), ['pickup', 'pickup', 'dropoff', 'dropoff']);
  accept(second);
  const expected = preview.endurance.projected;
  assert.equal(game.riderTour(rider).endurance.projected, expected);
  game.dispatch({ type: 'pause', paused: false });
  advanceUntil(game, () => rider.x > 20);
  assert.equal(game.riderTour(rider).endurance.projected, expected, 'Includes the untraveled part of the street');
  advanceUntil(game, () => rider.phase === 'handover');
  assert.equal(game.riderTour(rider).endurance.projected, expected, 'One locked and one queued handover');
  advanceUntil(game, () => rider.completed === 1);
  assert.equal(game.riderTour(rider).endurance.projected, expected, 'Only the last handover remains');
  advanceUntil(game, () => rider.completed === 2);
  assert.equal(game.riderEndurance(rider).current, expected);
  assert.equal(game.riderTour(rider).endurance.projected, expected);
});

test('the display clamps near exhaustion without changing acceptance or timing', () => {
  const game = new BerlinPlaytest({ city, seed: 'DOOR' });
  const [first, second] = game.deliveries, [rider] = game.couriers;
  rider.fatigue = .89;
  game.modifiers.fatigue = 1.2;
  game.dispatch({ type: 'radio', jobId: first.id, channel: 'open' });
  assert.ok(game.claim(rider, first));
  const preview = game.offerConsequences(rider, second);
  assert.equal(preview.endurance.projected, 0);
  // Pinned to the v8 planner before correcting the display. Adding completion
  // fatigue to its eligibility check would reject this existing offer.
  assert.ok(Math.abs(preview.finishIn - 20.299553799534632) < 1e-8);
  assert.ok(Math.abs(game.courierChoiceScore(rider, second, false) - 1.9578333333333333) < 1e-8);
  game.dispatch({ type: 'radio', jobId: second.id, channel: 'open' });
  assert.ok(game.claim(rider, second));
});

test('inspecting endurance leaves autonomous choices and saved runs replayable', () => {
  const game = new BerlinPlaytest({ city, seed: 'DOOR' });
  for (const job of game.deliveries) game.dispatch({ type: 'radio', jobId: job.id, channel: 'open' });
  game.dispatch({ type: 'pause', paused: false });
  for (let i = 0; i < 1500; i++) {
    if (i % 20 === 0) for (const rider of game.couriers) {
      for (const job of game.calledDeliveries()) game.offerConsequences(rider, job);
      game.riderTour(rider);
    }
    game.update(FIXED_STEP);
  }
  assert.equal(game.completed, 2);
  const replay = replayRun(game.exportRun(), { city });
  assert.deepEqual(replay.exportRun(), game.exportRun());
  assert.deepEqual(replay.couriers, game.couriers);
  assert.equal(replay.rng.state, game.rng.state);
});

test('changing a live offer estimates a fresh response while leaving ongoing deliberations intact', async () => {
  const { adjustmentForecasts } = await import('../src/broadcast-preview.js');
  const g = new BerlinPlaytest({ city, seed:'DOOR1' });
  const job = g.deliveries[0];
  g.dispatch({type:'radio',jobId:job.id,channel:'open'});
  g.dispatch({type:'pause',paused:false});
  for (let i=0;i<15;i++) g.update(FIXED_STEP);
  g.dispatch({type:'pause',paused:true});
  assert.ok(g.couriers.every(c=>c.deliberation?.deliveryId === job.id));
  const before = g.exportRun();
  const options = adjustmentForecasts(g,job,'open',g.extensionOffer(job));
  const {open, local} = g.broadcastForecasts(job);
  assert.equal(open.rider.name,'Kira');
  for (const [forecast, type, channel] of [[local,'radio','local'],[options.bonus,'bonus','open'],[options.extension,'client-call','open']]) {
    const actual = replayRun(before, {city});
    assert.ok(actual.dispatch({type,jobId:job.id,channel}));
    const changed = actual.broadcastForecast(actual.deliveryById(job.id),channel);
    assert.equal(forecast.rider.id, changed.rider.id);
    assert.equal(forecast.rider.name, 'Brian');
    assert.deepEqual(forecast.rows.map(r=>r.reactionIn),changed.rows.map(r=>r.reactionIn));
  }
  assert.ok(g.couriers.every(c=>c.deliberation?.deliveryId === job.id));
  assert.deepEqual(g.exportRun(),before);
});
