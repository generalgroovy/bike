import test from 'node:test';
import assert from 'node:assert/strict';
import { ADVANCED_SHIFTS, advancedByRuleset } from '../src/advanced-shifts.js';
import { dailyShift, dailyChallenge } from '../src/daily-shift.js';
import { challengeURLForPostcard } from '../src/shift-postcard.js';

const regions = Array.from({ length: 97 }, (_, i) => ({ id: 'd' + i, name: 'Locality ' + i, depot: i }));
const day = n => new Date(Date.UTC(2027, 0, n, 12));

test('advanced shifts have distinct versioned rules, stable openings and a higher gold target', () => {
  assert.deepEqual(ADVANCED_SHIFTS.map(shift => shift.id), ['returns', 'freight', 'windows']);
  assert.equal(new Set(ADVANCED_SHIFTS.map(shift => shift.seed)).size, ADVANCED_SHIFTS.length);
  for (const shift of ADVANCED_SHIFTS) {
    assert.equal(advancedByRuleset(shift.ruleset), shift);
    assert.ok(Object.isFrozen(shift));
    assert.ok(shift.goal > 0 && shift.gold > shift.goal);
    assert.equal(shift.mode, 'standard');
  }
  assert.equal(advancedByRuleset('berlin-puzzles-v1'), undefined);
  assert.equal(advancedByRuleset('constructor'), undefined);
});

test('each advanced challenge visits every depot before repeating a pairing', () => {
  const count = ADVANCED_SHIFTS.length * regions.length;
  const samples = Array.from({ length: count }, (_, i) => dailyChallenge(regions, day(i + 1)));
  assert.equal(new Set(samples.map(d => d.seed)).size, count);
  assert.equal(new Set(samples.map(d => d.id + '/' + d.district)).size, count);
  for (const [i, sample] of samples.entries()) {
    assert.equal(sample.id, samples[i % ADVANCED_SHIFTS.length].id);
    assert.notEqual(sample.district, dailyShift(regions, day(i + 1)).district);
    assert.equal(sample.area, regions.find(r => r.id === sample.district).name);
    assert.equal(sample.goal, advancedByRuleset(sample.ruleset).goal);
  }
  const next = dailyChallenge(regions, day(count + 1));
  assert.equal(next.district, samples[0].district);
  assert.equal(next.ruleset, samples[0].ruleset);
  assert.notEqual(next.seed, samples[0].seed);
  const shuffled = regions.slice().reverse().concat({ id: 'closed', depot: null });
  assert.deepEqual(dailyChallenge(shuffled, day(1)), samples[0]);
  assert.equal(dailyChallenge([], day(1)), null);
});

test('advanced challenges follow Berlin midnight across the time change and the new year', () => {
  const at = iso => dailyChallenge(regions, new Date(iso));
  for (const [before, after, date] of [
    ['2027-03-28T21:59:59Z', '2027-03-28T22:00:00Z', '2027-03-29'],
    ['2027-10-31T22:59:59Z', '2027-10-31T23:00:00Z', '2027-11-01'],
    ['2026-12-31T22:59:59Z', '2026-12-31T23:00:00Z', '2027-01-01']
  ]) {
    assert.equal(at(after).date, date);
    assert.notEqual(at(before).ruleset, at(after).ruleset);
    assert.notEqual(at(before).district, at(after).district);
  }
  assert.deepEqual(at('2027-10-31T00:15Z'), at('2027-10-31T01:15Z'));
});

test('sharing an advanced daily pins the exact date, depot and rules, even from a rotating link', () => {
  const daily = dailyChallenge(regions, day(1));
  const link = new URL(challengeURLForPostcard(daily, 'https://example.test/?daily=challenge#unused'));
  assert.deepEqual(Object.fromEntries(link.searchParams), {
    city: 'berlin', mode: 'standard', district: daily.district,
    seed: 'CHALLENGE-2027-01-01', ruleset: daily.ruleset
  });
  assert.equal(link.hash, '');
});
