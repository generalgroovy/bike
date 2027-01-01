import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { BerlinPlaytest, FIXED_STEP, replayRun } from '../src/game-berlin-playtest.js';
import { decodeInnerRing } from '../src/inner-ring-city.js';
import { ADVANCED_SHIFTS, CLASSIC_ADVANCED_SHIFTS } from '../src/advanced-shifts.js';
import { dailyChallenge } from '../src/daily-shift.js';
import { readOffer } from '../tools/customer-strategy.mjs';
import { remainingOffers } from '../src/shift-opportunities.js';
import { rewindRun } from '../src/puzzle-rewind.js';
import { canAdvance, advanceToEvent } from '../src/desk-advance.js';

const city = decodeInnerRing(JSON.parse(readFileSync(new URL('../generated/berlin-city.json', import.meta.url))));
const desk = ({ mode = 'training', seed = 'BERLIN-1', district = 'mitte', ruleset } = {}) =>
  new BerlinPlaytest({ city, startRegion: district, mode, ruleset, seed });

function play(g, include = () => true) {
  g.dispatch({ type: 'pause', paused: false });
  for (let step = 0; !g.gameOver; step++) {
    assert.ok(step < 33000, 'shift finishes within nine minutes');
    if (g.upgradePending) g.dispatch({ type: 'upgrade', id: 'legs' });
    if (step % 60 === 0) for (const d of g.activeDeliveries()) {
      if (d.status === 'waiting' && !d.called && g.radioUsed() < g.radioSlots && include(d))
        g.dispatch({ type: 'radio', jobId: d.id, channel: 'open' });
    }
    g.update(FIXED_STEP);
  }
  return g;
}

test('the previous nine-minute replay still reproduces its recorded riders, ledger, actions and RNG', () => {
  const g = play(desk({ mode:'standard', ruleset:'berlin-dispatch-v8' }));
  assert.equal(g.opportunities, undefined);
  // Captured on 0.25 before changing demand or introducing special offers.
  const snapshot = { run:g.exportRun(), rng:g.rng.state, couriers:g.couriers, deliveries:g.deliveries };
  assert.equal(createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'),
    '37a9ee3bdf977afbbeb1b92aedd0447b085a063beecf2cdac028f441185123a6');
});

test('training offers one light return after the first success and remains winnable without it', () => {
  const g = desk();
  assert.equal(g.opportunities.length, 0);
  assert.equal(g.dispatch({type:'pass',jobId:g.deliveries[0].id}), false);
  play(g, d => !d.specialRun);
  assert.equal(g.outcome,'success');
  assert.equal(g.config.target,6);
  assert.equal(g.opportunities.length,1);
  const run = g.opportunities[0], [out,back] = run.jobs;
  assert.ok(run.at >= 34 && g.deliveries.some(d => d.completedAt < run.at));
  assert.equal(out.pickupId,back.dropoffId);
  assert.equal(out.dropoffId,back.pickupId);
  assert.ok(out.at < back.at && back.at < g.config.arrivals);
  assert.deepEqual(run.jobs.map(j => j.weightKg),[3,2]);
  assert.ok(run.jobs.every(j => g.deliveryById(j.jobId).status === 'passed'));
  assert.equal(g.failed, g.deliveries.filter(j => !j.specialRun && j.status === 'failed').length);
  assert.equal(g.shiftReview().optionalCompleted,0);
});

test('waiting specials release radio space but never refund a bonus or cost reputation', () => {
  const g = desk(ADVANCED_SHIFTS[1]);
  const [early,late] = g.opportunities[0].jobs;
  const jobId = early.jobId, start = g.reputation;
  assert.equal(g.paused,true);
  assert.deepEqual(remainingOffers(g),[late]);
  assert.ok(early.weightKg > 12 && early.weightKg + late.weightKg > 30 && late.fee > early.fee);
  assert.equal(g.dispatch({type:'bonus',jobId}),true);
  assert.equal(g.dispatch({type:'radio',jobId,channel:'open'}),true);
  assert.equal(g.radioUsed(),1);
  assert.equal(g.dispatch({type:'pass',jobId}),true);
  assert.equal(g.dispatch({type:'pass',jobId}),false);
  assert.equal(g.radioUsed(),0);
  assert.equal(g.cash,g.startingCash-5);
  assert.equal(g.reputation,start);
  assert.deepEqual(replayRun(g.exportRun(),{city}).exportRun(),g.exportRun());
});

test('event advance can leave optional work on the table and stops at the advertised pickup', () => {
  const g = desk(ADVANCED_SHIFTS[0]);
  const [solo,out,back] = g.opportunities[0].jobs;
  assert.equal(canAdvance(g),false);
  for (const d of g.activeDeliveries().filter(d => !d.specialRun))
    g.dispatch({type:'radio',jobId:d.id,channel:'open'});
  g.dispatch({type:'radio',jobId:out.jobId,channel:'open'});
  assert.equal(canAdvance(g),true);
  let stop;
  for (let i=0; i<12 && !back.jobId; i++) stop = advanceToEvent(g);
  assert.ok(stop && back.jobId);
  assert.equal(stop.newJob,back.jobId);
  assert.ok(g.paused && g.elapsed >= back.at && g.elapsed < back.at + .02);
  assert.equal(g.deliveryById(solo.jobId).called,false);
  assert.equal(g.deliveryById(back.jobId).reward,back.fee);
  assert.equal(g.deliveryById(out.jobId).status,'claimed');
  assert.equal(g.dispatch({type:'pass',jobId:out.jobId}),false);
});

test('each 0.26 advanced desk rewards deliberate routing while keeping its normal delivery queue', () => {
  for (const shift of CLASSIC_ADVANCED_SHIFTS) {
    const all = play(desk(shift));
    const select = play(desk(shift), d => !['single','early'].includes(d.leg));
    assert.equal(all.outcome,'target-missed',shift.name);
    assert.equal(select.outcome,'success',shift.name);
    assert.ok(select.shiftReview().profit > all.shiftReview().profit);
    assert.equal(select.shiftReview().netTarget,shift.goal);
    assert.equal(select.opportunities.length,5);
    assert.ok(select.deliveries.some(d => !d.specialRun && d.status === 'completed'));
    assert.ok(select.opportunities.every(run => run.jobs.every(j => j.jobId && j.at < 240 && j.due <= 300)));
  }
});

test('rewind replays ordinary jobs up to an ignored daily offer, before decisions on that tick', () => {
  const shift = dailyChallenge(city.regions, new Date('2027-01-01T12:00:00Z'));
  const g = play(desk(shift), d => !d.specialRun);
  const run = g.opportunities[1], record = g.exportRun();
  assert.equal(rewindRun(g, 900, city), null);
  const retry = rewindRun(g,run.id,city);
  assert.equal(retry.seed,shift.seed);
  assert.equal(retry.tick,run.tick);
  assert.equal(retry.paused,true);
  assert.equal(retry.selectedDeliveryId,run.jobs[0].jobId);
  assert.deepEqual(retry.actions.slice(0,run.actionCount),g.actions.slice(0,run.actionCount));
  assert.equal(retry.deliveryById(retry.selectedDeliveryId).status,'waiting');
  assert.equal(retry.opportunities.at(-1).jobs.at(-1).jobId,undefined);
  assert.equal(retry.dispatch({type:'pass',jobId:retry.selectedDeliveryId}),true);
  assert.deepEqual(replayRun(retry.exportRun(),{city}).exportRun(),retry.exportRun());
  assert.deepEqual(g.exportRun(),record);
  assert.equal(rewindRun(g,1,city).tick,0);
});

test('a sparse depot has a reachable opening and advanced rules reject ambiguous starts', () => {
  const shift = dailyChallenge(city.regions, new Date('2027-01-14T12:00:00Z'));
  assert.equal(shift.district,'grunewald');
  const g = desk(shift);
  assert.equal(g.opportunities.length,1);
  const [,out,back] = g.opportunities[0].jobs;
  assert.ok(out.due > 29 && back.due > 47);
  assert.ok(g.deliveryFeasibility(g.deliveryById(out.jobId)).best);
  assert.throws(() => desk({...shift,district:'citywide'}),/one starting locality/);
  assert.throws(() => desk({...shift,mode:'training'}),/one starting locality/);
});

test('0.26 full and advanced replay snapshots retain the original economy, routes and decisions', () => {
  for (const [shift,hash] of [
    [{mode:'standard', ruleset:'berlin-dispatch-v9'}, '8eaf8a0ae11ae18485523b541d8efa2ef2e9c72ee60a9067f998a2d46ab0e26e'],
    [CLASSIC_ADVANCED_SHIFTS[0], 'c9d7ac6704ae195946120704c16b0c8a800dc49f7c639470cf37a4068e55f90f']
  ]) {
    const g=play(desk(shift));
    const snap={run:g.exportRun(),rng:g.rng.state,couriers:g.couriers,deliveries:g.deliveries,opportunities:g.opportunities};
    assert.equal(createHash('sha256').update(JSON.stringify(snap)).digest('hex'),hash);
  }
});

test('each current fixed desk has a gold path using forecasts, invitations and the open radio', () => {
  for (const shift of ADVANCED_SHIFTS) {
    const g = desk(shift);
    play(g, job => !job.specialRun || readOffer(g, job));
    const review = g.shiftReview();
    assert.equal(g.outcome,'success',shift.name);
    assert.ok(review.profit >= shift.gold, shift.name + ' net ' + review.profit);
    const delivered = g.deliveries.filter(j => j.status === 'completed');
    assert.equal(review.profit, delivered.reduce((sum,j) => sum + j.reward + (j.clientTip ?? 0), 0));
    assert.ok(review.tipsEarned > 0);
    assert.equal(g.opportunities.length,5);
    assert.equal(new Set(g.opportunities.map(r => r.name)).size,5);
    assert.equal(g.opportunities[0].tip, undefined);
    for(const run of g.opportunities.slice(1)) {
      const jobs = run.jobs.map(s => g.deliveryById(s.jobId)).filter(Boolean);
      assert.ok(jobs.filter(j => j.clientTip).length <= 1);
      const claimed = jobs.filter(j => j.courierId);
      assert.ok(!claimed.some(j => j.leg === 'single') || claimed.length === 1);
      for(const spec of run.jobs) assert.ok(spec.closed || spec.jobId);
    }
    if (shift.id === 'returns') {
      for (const job of g.deliveries) {
        assert.doesNotMatch(job.pickupAddress, / None$/);
        assert.doesNotMatch(job.dropoffAddress, / None$/);
      }
      const record = g.exportRun();
      assert.deepEqual(replayRun(record,{city}).exportRun(),record);
      const last = g.opportunities.at(-1);
      const rewound = rewindRun(g, last.id, city);
      assert.equal(rewound.opportunities.at(-1).booked,undefined);
      // Sets overlap. A tip from an earlier set is still pending if its
      // second handover happens after the point we rewound to.
      const paid = delivered.filter(j => j.completedAt <= last.at && j.clientTip);
      assert.equal(rewound.shiftReview().tipsEarned, paid.reduce((sum,j) => sum + j.clientTip, 0));
      assert.deepEqual(rewound.deliveries.filter(j => j.clientTip).map(j => j.id),paid.map(j => j.id));
      assert.deepEqual(replayRun(rewound.exportRun(),{city}).exportRun(),rewound.exportRun());
    }
  }
});
