import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BerlinPlaytest, FIXED_STEP } from '../src/game-berlin-playtest.js';
import { decodeInnerRing } from '../src/inner-ring-city.js';
import { offerInsight } from '../src/offer-insight.js';

const city = decodeInnerRing(JSON.parse(readFileSync(new URL('../generated/berlin-city.json', import.meta.url))));
const gruenau = () => new BerlinPlaytest({ city, mode: 'standard', startRegion: 'gruenau',
  ruleset: 'berlin-freight-v1', seed: 'CHALLENGE-2027-03-10' });
const snapshot = game => JSON.stringify([game.exportRun(), game.couriers, game.deliveries, game.radioUsed(),
  game.cash, game.rng, game.runStats, [...game.routeCache]]);
const inspect = (game, job, expanded = true) => offerInsight(game, job, game.broadcastForecasts(job),
  'open', game.extensionOffer(job), expanded);

test('Grünau freight shows an affordable, real recovery without committing to it', () => {
  const game = gruenau(), release = game.opportunities[0].jobs.at(-1);
  game.dispatch({ type: 'pause', paused: false });
  while (!release.jobId && game.tick < 960) game.update(FIXED_STEP);
  const job = game.deliveryById(release.jobId);
  assert.equal(job.weightKg, 24);
  assert.equal(game.broadcastForecast(job).rider, null);
  const before = snapshot(game);
  const closed = inspect(game, job, false);
  const { advice, changes, invitations } = inspect(game, job);
  assert.equal(closed.advice, advice);
  assert.deepEqual(closed.invitations, []);
  assert.match(advice, /\+20s.*Brian.*€65 → €52/);
  assert.deepEqual(invitations.map(row => row.outcome), ['Wrong bike for cargo', 'Max 12 kg', 'Tour won’t fit']);
  assert.equal(changes.bonus?.rider, null);
  assert.equal(snapshot(game), before);
  assert.equal(game.dispatch({ type: 'client-call', jobId: job.id }), true);
  assert.equal(job.reward, 52);
  assert.equal(changes.extension.rider.name, 'Brian');
  assert.deepEqual(game.broadcastForecast(job), changes.extension);
  assert.equal(inspect(game, job, false).advice, '');
});

test('free invitations compare every rider and surface the largest buffer before spending', () => {
  const game = gruenau(), [first, job] = game.deliveries;
  assert.equal(game.dispatch({ type: 'radio', channel: 'priority', jobId: first.id }), true);
  assert.equal(game.broadcastForecast(job).rider, null);
  const before = snapshot(game);
  const { advice, invitations } = inspect(game, job);
  assert.match(advice, /inviting Kira/);
  assert.deepEqual(invitations.map(row => row.outcome), ['Kira +1:09', 'Mauro +1:05', 'Brian +1:00']);
  assert.equal(inspect(game, job, false).advice, advice);
  assert.equal(snapshot(game), before);
  assert.equal(game.dispatch({ type: 'prefer', jobId: job.id, riderId: game.couriers[0].id }), true);
  assert.equal(game.broadcastForecast(job).rider.name, 'Kira');
  assert.equal(inspect(game, job).invitations[0].outcome, 'Still Kira +1:09');
  assert.equal(job.called, false);
});

test('opening comparisons does not interrupt deliberation or reset a live call', () => {
  const game = gruenau(), [first, job] = game.deliveries;
  game.dispatch({ type: 'radio', channel: 'open', jobId: first.id });
  game.dispatch({ type: 'pause', paused: false });
  for (let n = 0; n < 20; n++) game.update(FIXED_STEP);
  assert.ok(game.couriers.every(rider => rider.deliberation?.deliveryId === first.id));
  const before = snapshot(game);
  assert.equal(inspect(game, first).advice, '');
  const result = inspect(game, job);
  assert.ok(result.invitations.every(row => row.outcome === 'D0 first'));
  assert.match(result.advice, /D0.*after that call/);
  assert.equal(snapshot(game), before);
});

test('inactive states, full radio and a closed panel with a likely rider skip all extra probes', () => {
  const game = { logistics: true, broadcastForecast: () => assert.fail('Unexpected probe') };
  const job = { status: 'waiting' };
  const blocked = { open: { available: false, rider: null } };
  const clear = { open: { available: true, rider: { name: 'Kira' } } };
  for (const [g, d, signals] of [[game, job, null], [game, null, blocked], [game, { status: 'claimed' }, blocked],
    [{ logistics: false }, job, blocked], [game, job, clear]]) {
    const result = offerInsight(g, d, signals, 'open');
    assert.equal(result.advice, '');
    assert.deepEqual(result.invitations, []);
  }
  assert.match(offerInsight(game, job, blocked, 'open').advice, /radio space/);
  assert.match(offerInsight(game, job, { ...clear, priority: blocked.open }, 'priority').advice, /All riders.*Kira.*1 slot/);
});
