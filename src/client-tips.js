import { passOffer } from './dispatch-puzzles.js';
import { RNG } from './rng.js';

// Keep the first decision familiar. Later sets cycle through three requests.
// This deck never consumes the stream for streets, demand or rider choices.
export function tipDeck(game) {
  if (!game.clientTips) return [];
  const rng = new RNG([game.seed, game.startRegion, 'tips'].join('/'));
  return [null, ...rng.shuffle(['express', 'soloist', 'team']), 'express', rng.pick(['soloist', 'team'])];
}

// A partner must be close enough to reach the second pickup after finishing
// current work. Avoid sending a citywide dispatcher across Berlin for a tip.
function partnerFor(game, route, target, delay) {
  const pickup = game.nodeById(target);
  return game.couriers.find(rider => {
    if (rider === route.anchor || rider.offDuty || !rider.radioOn || rider.fatigue >= .85) return false;
    const stop = rider.stops.at(-1);
    const origin = stop ? game.deliveryById(stop.jobId).dropoffId : rider.nodeId;
    const node = game.nodeById(origin);
    if (Math.hypot(pickup.x - node.x, pickup.y - node.y) > 300) return false;
    const ready = (game.courierETA(rider) ?? 0) + game.routeTravelCost(origin, target) / rider.baseSpeed;
    return Math.max(ready, delay) <= route.ready + 35;
  });
}

// Amounts are for actual deliveries. No rider is reserved and client tips
// never increase a rider's choice score. The customer pays the desk.
export function planTip(game, slot, route, delay) {
  if (!slot.request) return null;
  const freight = slot.kind === 'freight';
  if (slot.request === 'express') {
    const later = freight && game.opportunities.length < 4;
    const leg = freight ? (later ? 'late' : 'early') : 'single';
    const drop = leg === 'early' ? route.first : route.other;
    const riding = game.routeTravelCost(route.start, drop) / route.anchor.baseSpeed;
    const by = game.elapsed + Math.max(route.ready, later ? delay : 0) + Math.ceil(riding * 1.32) + 9;
    return { kind: 'express', legs: [leg], amount: freight ? 61 : 64, by };
  }
  const partner = slot.request === 'team' && partnerFor(game, route, freight ? route.start : route.first, delay);
  return { kind: partner ? 'team' : 'soloist', legs: freight ? ['early', 'late'] : ['out', 'back'],
    amount: partner ? 48 : 40 };
}

// The client books either a single delivery or a two-leg service. Only a
// real claim commits them. Cancel competing calls immediately, including any
// outstanding rider deliberations. Never create an unneeded future pickup.
export function bookRoute(game, job) {
  if (!job.specialRun) return;
  const run = game.opportunities[job.specialRun - 1];
  if (!run?.tip || run.kind === 'freight' || run.booked || job.status !== 'claimed') return;
  run.booked = job.leg === 'single' ? 'solo' : 'pair';
  for (const spec of run.jobs) {
    if ((spec.leg === 'single') === (run.booked === 'solo')) continue;
    const competing = game.deliveryById(spec.jobId);
    if (competing && competing.status !== 'waiting') continue;
    spec.closed = true;
    if (competing) {
      competing.clientClosed = true;
      passOffer(game, competing);
    }
  }
}

export function tipState(game, run) {
  const tip = run?.tip;
  if (!tip) return null;
  const jobs = run.jobs.filter(j => tip.legs.includes(j.leg)).map(j => game.deliveryById(j.jobId));
  if (run.jobs.some(spec => spec.closed && tip.legs.includes(spec.leg))) return 'declined';
  if (jobs.some(j => j?.clientTip)) return 'paid';
  if (jobs.some(j => ['passed', 'failed'].includes(j?.status))) return 'missed';
  if (tip.kind === 'express') {
    // The contractual time does not move when the ordinary deadline is extended.
    if ((jobs[0]?.completedAt ?? game.elapsed) > tip.by + 1e-8) return 'expired';
  } else if (jobs.every(j => j?.courierId)) {
    const together = jobs[0].courierId === jobs[1].courierId;
    if (together !== (tip.kind === 'soloist')) return 'mismatch';
  }
  return jobs.every(j => j?.status === 'completed') ? 'earned' : 'open';
}

export function payClientTip(game, job) {
  if (!job.specialRun || job.status !== 'completed') return 0;
  const run = game.opportunities[job.specialRun - 1];
  if (!run?.tip?.legs.includes(job.leg) || tipState(game, run) !== 'earned') return 0;
  job.clientTip = run.tip.amount;
  game.cash += job.clientTip;
  game.score += job.clientTip * 10;
  game.logDispatch('client-tip', job, { amount: job.clientTip, request: run.tip.kind });
  return job.clientTip;
}
