import test from 'node:test';
import assert from 'node:assert/strict';
import { ADVANCED_SHIFTS } from '../src/advanced-shifts.js';
import { dailyChallenge } from '../src/daily-shift.js';
import { challengeText, challengeURLForPostcard, collectPostcard, normalizePostcardCollection, postcardFor } from '../src/shift-postcard.js';
import { renderPostcardSVG } from '../src/postcard-art.js';
import { shiftDebrief } from '../src/shift-debrief.js';

function fixture(shift, net = shift.goal, patch = {}) {
  return {
    advanced: shift, mode: shift.mode, ruleset: shift.ruleset, seed: shift.seed,
    startRegion: shift.district, fullCity: true, config: { target: 0 },
    districts: [{ id: shift.district, name: shift.area }],
    startingCash: 10, cash: net + 10, completed: 14, failed: 0,
    outcome: net >= shift.goal ? 'success' : 'target-missed',
    couriers: ['Kira', 'Mauro', 'Brian'].map((name, i) => ({ id: 'c' + i, name, completed: [5, 6, 3][i] })),
    deliveries: [{ id: 'd1', status: 'passed', specialRun: 1 }],
    ...patch
  };
}

test('advanced goals use net earnings without the opening budget or a delivery quota', () => {
  for (const shift of ADVANCED_SHIFTS) {
    const near = fixture(shift, shift.goal - 1);
    const card = postcardFor(near);
    assert.deepEqual(card.stamps.map(s => [s.id, s.target, s.earned]), [
      ['net', shift.goal, false], ['gold', shift.gold, false], ['team', 3, true]
    ]);
    assert.equal(card.nextTry, shift.hint);
    assert.deepEqual(postcardFor(fixture(shift)).stamps.map(s => s.earned), [true, false, true]);
    const gold = fixture(shift, shift.gold), before = structuredClone(gold);
    const svg = renderPostcardSVG(gold, postcardFor(gold));
    assert.ok(svg.includes(shift.name) && svg.includes(`€${shift.goal} net goal`));
    assert.ok(svg.includes(`5 MIN · ${shift.ruleset}`));
    assert.match(svg, /data-stamp="gold" data-earned="true"/);
    assert.doesNotMatch(svg, /14 (?:of|\/) 0|9 MIN/);
    assert.ok(challengeText(gold).includes(`€${shift.gold} net · 3/3 stamps`));
    assert.deepEqual(gold, before);
  }
});

test('advanced retries prefer a win and then higher net, keeping one real attempt intact', () => {
  const shift = ADVANCED_SHIFTS[0];
  const expensiveLoss = postcardFor(fixture(shift, shift.gold + 100, { outcome: 'collapse' }));
  const firstWin = postcardFor(fixture(shift));
  const better = fixture(shift, shift.goal + 4, { completed: 11 });
  better.couriers[2].completed = 0;
  const best = postcardFor(better);
  assert.equal(best.stamps[2].earned, false);
  assert.deepEqual(collectPostcard([expensiveLoss], firstWin), [firstWin]);
  assert.deepEqual(collectPostcard([firstWin], best), [best]);
  assert.deepEqual(collectPostcard([best], expensiveLoss), [best]);
  const loss = postcardFor(fixture(shift, -5));
  assert.deepEqual(normalizePostcardCollection([loss]), [loss]);
  const note = shiftDebrief(better, best, loss);
  assert.deepEqual(note.comparison.slice(0, 2), [
    ['Result', 'Below target', 'Won'], ['Net', '−€5', `€${shift.goal + 4}`]
  ]);
  assert.deepEqual(note.causes, []);
  assert.equal(note.example, null);
});

test('daily album entries keep their exact opening when the calendar rolls over', () => {
  const regions = [{ id: 'moabit', name: 'Moabit', depot: 7 }];
  const day = date => dailyChallenge(regions, new Date(date + 'T12:00Z'));
  const today = day('2027-01-01'), later = day('2027-01-04');
  const card = postcardFor(fixture(today)), next = postcardFor(fixture(later));
  assert.equal(card.ruleset, next.ruleset);
  assert.deepEqual(collectPostcard([card], next), [next, card]);
  assert.equal(shiftDebrief(fixture(later), next, card).comparison, null);
  const url = new URL(challengeURLForPostcard(card, 'https://example.test/?daily=1&puzzle=encore'));
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    city: 'berlin', mode: 'standard', ruleset: today.ruleset, seed: today.seed, district: today.district
  });
  for (const patch of [
    { mode: 'training' }, { district: 'citywide' }, { profit: 0 },
    { stamps: card.stamps.map(s => ({ ...s, target: 1 })) }
  ]) assert.deepEqual(normalizePostcardCollection([{ ...card, ...patch }]), []);
});

test('regular shifts keep delivery and streak stamps when an optional job passes', () => {
  const game = fixture(ADVANCED_SHIFTS[0], 200, {
    advanced: undefined, ruleset: 'berlin-dispatch-v9', config: { target: 26 },
    completed: 26, bestChain: 6,
    deliveries: [{ id: 'd0', status: 'passed', specialRun: 1 }, { id: 'd1', status: 'completed' }]
  });
  const card = postcardFor(game);
  assert.deepEqual(card.stamps.map(s => [s.id, s.earned]), [['deliveries', true], ['flow', true], ['team', true]]);
  assert.deepEqual(normalizePostcardCollection([card]), [card]);
  assert.equal(shiftDebrief(game, card).example.id, 'd1');
  assert.match(challengeText(game), /26\/26 delivered/);
});
