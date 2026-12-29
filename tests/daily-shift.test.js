import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyShift } from '../src/daily-shift.js';
import { challengeURLForPostcard } from '../src/shift-postcard.js';
import { FULL_CITY_RULESET } from '../src/game-berlin-playtest.js';

const districts = [...Array(97)].map((_, i) => ({id:'district' + i, depot:i, name:'Place ' + i}));
const ride = iso => dailyShift(districts, new Date(iso));

test('Berlin midnight changes the ride even across the 23 and 25 hour days', () => {
  for (const [before, after, date] of [
    ['2026-03-29T21:59:59Z','2026-03-29T22:00:00Z','2026-03-30'],
    ['2026-10-25T22:59:59Z','2026-10-25T23:00:00Z','2026-10-26'],
    ['2026-12-31T22:59:59Z','2026-12-31T23:00:00Z','2027-01-01']
  ]) {
    assert.equal(ride(after).date, date);
    assert.notEqual(ride(before).district, ride(after).district);
  }
  assert.deepEqual(ride('2026-10-25T00:15Z'), ride('2026-10-25T01:15Z'));
});

test('one distinct locality per day for a whole Berlin cycle with no source order dependency', () => {
  const calendar = [...Array(98)].map((_, i) => new Date(Date.UTC(2026,0,i+1,12)));
  const sample = calendar.map(date => dailyShift(districts, date));
  assert.equal(new Set(sample.slice(0,97).map(day=>day.district)).size, 97);
  assert.equal(sample[0].district, sample.at(-1).district);
  assert.notEqual(sample[0].seed, sample.at(-1).seed);
  const otherOrder = [...districts].reverse().concat({id:'invalid',depot:null});
  assert.deepEqual(dailyShift(otherOrder, calendar[0]), sample[0]);
  assert.equal(dailyShift([],calendar[0]),null);
});

test('an old daily ride travels as an ordinary versioned link with no device data', () => {
  const daily = ride('2026-12-29T13:00Z');
  const link = new URL(challengeURLForPostcard(daily,'https://example.test/desk/?other=secret#unused'));
  assert.deepEqual(Object.fromEntries(link.searchParams), {
    city:'berlin', mode:'training', seed:'BERLIN-2026-12-29', district:daily.district, ruleset: FULL_CITY_RULESET
  });
  assert.equal(link.hash,'');
});
