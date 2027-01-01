import { FULL_CITY_RULESET } from './game-berlin-playtest.js';
import { ADVANCED_SHIFTS } from './advanced-shifts.js';
import { hashSeed } from './rng.js';

// Pick a date in Berlin, then count *civil days*. UTC milliseconds since the
// last local midnight would skip or duplicate a district around DST changes.
function calendar(regions, now, advanced) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Europe/Berlin', year:'numeric', month:'2-digit', day:'2-digit'
  });
  const {year,month,day} = Object.fromEntries(format.formatToParts(now).map(p => [p.type, p.value]));
  const ordinal = Date.UTC(+year, +month - 1, +day) / 86400000;
  // A fixed nonalphabetical rotation visits each depot exactly once per cycle.
  // Never draw from the game's RNG or depend on the pack's source ordering.
  const depots = regions.filter(r => r.depot != null).sort((a,b) =>
    hashSeed(a.id) - hashSeed(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!depots.length) return null;
  const index = (ordinal % depots.length + depots.length) % depots.length;
  const offset = advanced ? Math.floor(depots.length / 2) : 0;
  return { ordinal, region: depots[(index + offset) % depots.length], date: year + '-' + month + '-' + day };
}

export function dailyShift(regions, now = new Date()) {
  const day = calendar(regions, now, false);
  if (!day) return null;
  const { region, date } = day;
  return { city:'berlin', mode:'training', ruleset:FULL_CITY_RULESET, district:region.id,
    seed:'BERLIN-' + date, date, name:region.name };
}

// The three advanced goals and the 97 depots cycle independently. A given
// district gets a different kind of challenge on its next two appearances.
// Only the menu reads the clock. Replay uses the recorded ruleset and seed.
export function dailyChallenge(regions, now = new Date()) {
  const day = calendar(regions, now, true);
  if (!day) return null;
  const { region, date, ordinal } = day;
  const n = ADVANCED_SHIFTS.length;
  const profile = ADVANCED_SHIFTS[(ordinal % n + n) % n];
  return { ...profile, area: region.name, district: region.id, seed: 'CHALLENGE-' + date, date };
}

// The small stamp is the actual outline of today's locality from the city pack.
export function renderDailyShift(button, regions, album, now = new Date()) {
  const daily = dailyShift(regions, now);
  button.hidden = !daily;
  if (!daily) return null;
  const region = regions.find(r => r.id === daily.district);
  const card = album.find(card => ['city','mode','ruleset','district','seed'].every(k => card[k] === daily[k]));
  const svg = button.querySelector('svg');
  const {x1, y1, x2, y2} = region.bounds;
  svg.setAttribute('viewBox', [x1, y1, x2-x1, y2-y1].join(' '));
  svg.querySelector('path').setAttribute('d', region.polygons.flat().map(ring => 'M' + ring.join('L') + 'Z').join(''));
  const day = new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Berlin',day:'numeric',month:'short'}).format(now);
  const when = document.createElement('span');
  when.className = 'daily-when';
  when.textContent = day + ' · 3 min';
  button.querySelector('small').replaceChildren('Daily ride ', when);
  button.querySelector('strong').textContent = daily.name;
  button.querySelector('.daily-best').textContent = card
    ? 'Your best · ' + card.completed + ' delivered · ' + card.stamps.filter(s => s.earned).length + '/3 stamps'
    : 'Same opening for everyone';
  return daily;
}
