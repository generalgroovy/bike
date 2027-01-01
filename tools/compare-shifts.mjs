import { readOffer } from './customer-strategy.mjs';
import { readFileSync } from 'node:fs';
import { BerlinPlaytest, FIXED_STEP, FULL_CITY_RULESET } from '../src/game-berlin-playtest.js';
import { decodeInnerRing } from '../src/inner-ring-city.js';
import { ADVANCED_SHIFTS } from '../src/advanced-shifts.js';
import { dailyShift, dailyChallenge } from '../src/daily-shift.js';

// node tools/compare-shifts.mjs [--days=N] [--cadence=N] [--json]
// Days add both daily options starting 1 January 2027. Cadence is in simulated seconds.
// Each row starts a fresh game. The same opening can lead to different later
// work because normal demand depends on current rider positions and capacity.
const args = process.argv.slice(2);
const days = Number(args.find(a => a.startsWith('--days='))?.slice(7) ?? 0);
if (!Number.isInteger(days) || days < 0 || days > 365) throw new Error('Use --days=0 through --days=365');
const cadence = Number(args.find(a => a.startsWith('--cadence='))?.slice(10) ?? 1);
if (!Number.isInteger(cadence) || cadence < 1 || cadence > 20) throw new Error('Use --cadence=1 through --cadence=20');
const city = decodeInnerRing(JSON.parse(readFileSync(new URL('../generated/berlin-city.json', import.meta.url))));

// Use only clues visible at the desk. Favor linked trips and save the
// cargo bike for announced freight. If the smaller load fits a different
// bike, try an invitation. Give ordinary work a chance before it expires.
function invite(g, job) {
  if (job.leg === 'single' || (job.leg === 'early' && job.weightKg > 12)) return false;
  if (job.specialRun && job.leg !== 'early') return true;
  const fit = g.deliveryFeasibility(job).candidates.find(c => c.rider.bikeType !== 'cargo');
  if (fit) return g.dispatch({ type: 'prefer', jobId: job.id, riderId: fit.rider.id });
  return !job.specialRun && job.deadlineAt - g.elapsed <= 38;
}

// Each policy uses the same radio and upgrade. No rider is assigned a job.
function play({ mode, district, seed, ruleset }, policy) {
  const g = new BerlinPlaytest({ city, mode, seed, ruleset, startRegion: district });
  const maxTicks = Math.ceil((g.config.arrivals + g.config.closing) / FIXED_STEP) + 1;
  g.dispatch({ type: 'pause', paused: false });
  for (let step = 0; !g.gameOver; step++) {
    if (step > maxTicks) throw new Error('Unfinished shift ' + seed);
    if (g.upgradePending) g.dispatch({ type: 'upgrade', id: 'legs' });
    if (step % Math.round(cadence / FIXED_STEP) === 0) {
      for (const job of g.activeDeliveries()) {
        if (job.status !== 'waiting' || job.called || g.radioUsed() >= g.radioSlots) continue;
        if (job.specialRun && policy === 'ordinary') continue;
        if (policy === 'select' && ['single', 'early'].includes(job.leg)) continue;
        if (job.specialRun && policy === 'read' && !readOffer(g, job)) continue;
        if (policy === 'invite' && !invite(g, job)) continue;
        g.dispatch({ type: 'radio', jobId: job.id, channel: 'open' });
      }
    }
    g.update(FIXED_STEP);
  }
  const special = g.deliveries.filter(j => j.specialRun);
  const completed = special.filter(j => j.status === 'completed');
  return {
    seed, district, rules: g.advanced?.id ?? mode + '-' + g.ruleset.split('-').at(-1), policy,
    done: g.completed, missed: g.failed, net: g.cash - g.startingCash,
    runs: new Set(special.map(j => j.specialRun)).size, specials: completed.length,
    tips: g.shiftReview().tipsEarned ?? 0,
    fees: completed.reduce((sum, j) => sum + j.reward, 0),
    goal: g.advanced ? '€' + g.advanced.goal : g.config.target, outcome: g.outcome
  };
}

const rows = [];
function compare(ride, advanced = false) {
  if (!advanced) rows.push(play({ ...ride, ruleset: 'berlin-dispatch-v8' }, 'all'));
  rows.push(play(ride, 'all'));
  if (!advanced) rows.push(play(ride, 'ordinary'));
  if (ride.mode === 'standard') rows.push(play(ride, 'select'), play(ride, 'invite'), play(ride, 'read'));
}
for (const [mode, district] of [['training', 'mitte'], ['standard', 'mitte'], ['standard', 'citywide']]) {
  compare({ mode, district, seed: 'BERLIN-1', ruleset: FULL_CITY_RULESET });
}
for (const shift of ADVANCED_SHIFTS) compare(shift, true);
for (let i = 0; i < days; i++) {
  const noon = new Date(Date.UTC(2027, 0, 1 + i, 12));
  compare(dailyShift(city.regions, noon));
  compare(dailyChallenge(city.regions, noon), true);
}
if (args.includes('--json')) console.log(JSON.stringify(rows));
else console.table(rows);
