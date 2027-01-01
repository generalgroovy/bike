import { CityAddressIndex } from './city-address-index.js';
import { RNG } from './rng.js';

// These are customer requests, riding on the live street network alongside
// ordinary work. The separate random stream keeps the choice of story and
// street search independent of radio decisions and rider deliberation rolls.
const stories = [
  ['Open-air cinema', 'Projector', 'Film reels', 'Empty film cans', 'The credits roll over the courtyard.'],
  ['Flower market', 'Olive tree', 'Spring bulbs', 'Planter boxes', 'The market square is in bloom.'],
  ['Street parade', 'Bass drum', 'Brass stands', 'Costume trunk', 'The parade turns the corner.'],
  ['Bike workshop', 'Bench vice', 'Wheel rims', 'Rebuilt wheels', 'Another bike is back on the road.'],
  ['Sunday press', 'Paper stock', 'Print plates', 'Fresh papers', 'The first edition is out.'],
  ['Bread queue', 'Flour sacks', 'Baking tins', 'Bread crate', 'Everyone gets a warm loaf.'],
  ['Roof garden', 'Compost bags', 'Seed trays', 'Herb boxes', 'The stairwell smells of mint.'],
  ['Puppet show', 'Stage lights', 'Stage props', 'Wooden puppets', 'The front row is cheering.']
];

const regular = ['returns', 'freight', 'windows', 'returns', 'windows', 'freight'];
const advancedTimes = [0, 50, 100, 150, 200];
const regularTimes = [42, 115, 188, 264, 340, 418];

export function scheduleRuns(game) {
  const training = game.mode === 'training';
  const times = training ? [34] : game.advanced ? advancedTimes : regularTimes;
  const rng = new RNG([game.seed, game.startRegion, 'runs'].join('/'));
  const scripts = rng.shuffle(stories);
  game.opportunities = [];
  game.schedule = times.map((at, i) => ({
    at, kind: game.advanced?.id ?? regular[i], story: scripts[i], seed: rng.next()
  }));
}

// A round trip requires two short directed routes. A short straight line
// can hide a river, one-way street or railway. Bound the number of searches.
function stopsNear(game, origin, rng, limit = 105) {
  game.addressIndex ??= new CityAddressIndex(game.playableAddressNodes());
  const near = game.addressIndex.near(origin.x, origin.y, limit === 105 ? 100 : limit);
  if (!near.length) return null;
  const start = near.find(n => n.id === origin.id) ?? near.reduce((a, b) =>
    Math.hypot(a.x - origin.x, a.y - origin.y) <= Math.hypot(b.x - origin.x, b.y - origin.y) ? a : b);
  const others = near.filter(n => n.id !== start.id && n.addressLabel !== start.addressLabel);
  // A sparse depot can be across the railway from dozens of unreachable
  // neighbours. Try its closest addresses first on the second pass.
  const distance = n => Math.hypot(n.x - start.x, n.y - start.y);
  const candidates = limit === 105 ? rng.shuffle(others) : others.sort((a,b) => distance(a) - distance(b));
  const options = [];
  for (const n of candidates.slice(0, 20)) {
    const out = game.routeTravelCost(start.id, n.id);
    if (out < 12 || out > limit) continue;
    const back = game.routeTravelCost(n.id, start.id);
    if (back > limit || back < 12) continue;
    options.push({ node: n, cost: Math.max(out, back) });
    if (options.length >= 4) break;
  }
  // Grunewald has just one nearby bidirectional pair, roughly 134 units
  // each way. Widen only an empty search and allow extra loaded travel.
  if (!options.length) return limit === 105 ? stopsNear(game, origin, rng, 145) : null;
  options.sort((a, b) => Math.abs(a.cost - 57) - Math.abs(b.cost - 57));
  const first = options[0];
  const other = options.find(o => o.node.addressLabel !== first.node.addressLabel) ?? first;
  const extra = Math.ceil(Math.max(0, first.cost - 105, other.cost - 105) / 3);
  return { start: start.id, first: first.node.id, other: other.node.id, extra };
}

function findRoute(game, anchor, rng) {
  const last = anchor.stops.at(-1);
  const ready = Math.ceil(game.courierETA(anchor) ?? 0);
  // A tour can leave too little time for either choice. Try again later.
  if (ready > 42 || ready + game.elapsed + 48 > game.config.arrivals + game.config.closing) return null;
  const origin = game.nodeById(last ? game.deliveryById(last.jobId).dropoffId : anchor.nodeId);
  const route = stopsNear(game, origin, rng);
  return route && { ...route, anchor, ready };
}

function planRun(game, slot) {
  const training = game.mode === 'training';
  const rng = new RNG(slot.seed);
  const [name, single, out, back, ending] = slot.story;
  // Anchor at a real bike's next free stop, including in the three-base shift.
  // This predicts where the work might fit. No rider is assigned or reserved.
  const available = game.couriers.filter(c => !c.offDuty && c.radioOn && c.fatigue < .9);
  // The light training parcels fit every bike. If the cargo rider is
  // still too far away, try the other riders before deferring the lesson.
  available.sort((a,b) => b.capacityKg - a.capacityKg);
  let route;
  for (const rider of available) {
    route = findRoute(game, rider, rng);
    if (route || !training) break;
  }
  if (!route) return null;
  const { start, first, other, extra, anchor, ready } = route;
  const now = game.elapsed, end = game.config.arrivals + game.config.closing;
  const delay = training ? 9 : rng.int(7, 12);
  const jobs = [];
  function add(leg, title, detail, pickupId, dropoffId, kg, fee, due, at = 0, opens = 0) {
    const weightKg = Math.min(kg, anchor.capacityKg);
    jobs.push({
      leg, story: { title, detail, delivered: ending }, pickupId, dropoffId, weightKg,
      typeKey: weightKg > 5 ? 'grocery' : 'fragile',
      fee: fee + extra, at: now + at, due: Math.min(end, now + ready + due + extra * (leg === 'back' ? 2 : 1)),
      deliverAfter: now + (opens ? ready + opens : at)
    });
  }
  const i = game.opportunities.length;
  if (slot.kind === 'freight') {
    // Occasionally the first parcel fits a city bike. Inviting a different
    // rider can then secure both, even if a blanket broadcast would not.
    const kg = (i % 3 === 1) ? 10 : 18;
    add('early', out, 'Ready now. The second load leaves from here too.', start, first, kg, rng.int(30, 42), 34, 0, 22);
    add('late', single, 'The second load is ready. Check weight and time before calling.', start, other, 24, rng.int(62, 78), 38, delay);
  } else {
    const timed = slot.kind === 'windows';
    const window = timed ? rng.int(16, 23) : 0;
    const alternative = timed ? 30 : 20;
    const light = timed && i % 2 === 1;
    const weight = training ? 3 : light ? 10 : 16;
    if (!training) {
      add('single', single, timed ? 'The customer opens late. The load stays on the bike until then.'
        : 'A single high fee. Compare it with the two fees for the round trip.',
        start, other, 18, rng.int(42, 52), alternative + 12, 0, alternative);
    }
    add('out', out, 'A second parcel is coming back from this address. Check the return pickup.',
      start, first, weight, rng.int(24, 31), training ? 52 : timed ? 34 : 29, 0, window);
    add('back', back, 'Collect at the first drop-off and head back. Preview the stops before you send.',
      first, start, training ? 2 : 16, rng.int(43, 53), training ? 71 : timed ? 52 : 47, delay);
  }
  return { id:i + 1, kind:slot.kind, name, jobs, tick:game.tick, actionCount:game.actions.length, at:now };
}

export function remainingOffers(game) {
  const run = game.opportunities?.at(-1);
  return run ? run.jobs.filter(spec => !spec.jobId) : [];
}

export function updateRuns(game) {
  // Keep the entire announced sequence on the arrivals side of closing.
  if (game.elapsed + 13 >= game.config.arrivals) game.schedule.length = 0;
  const slot = game.schedule[0];
  if (slot && game.elapsed >= slot.at && (game.mode !== 'training' || game.completed > 0)) {
    // Give normal work priority if the queue is already full. Retry once
    // per second, never in the render loop, and reserve room for the preview.
    const room = game.config.maxQueue - game.activeDeliveries().length;
    const size = slot.kind === 'freight' || game.mode === 'training' ? 2 : 3;
    const run = room >= size && !remainingOffers(game).length && planRun(game, slot);
    if (run) {
      game.opportunities.push(run);
      game.schedule.shift();
      if (game.schedule.length) game.schedule[0].at = Math.max(game.schedule[0].at, game.elapsed + 36);
    } else {
      slot.at = game.elapsed + 1;
      slot.deferred = true;
    }
  }
  const run = game.opportunities.at(-1);
  if (!run || run.jobs.at(-1).jobId) return;
  for (const spec of run.jobs) {
    if (spec.jobId || spec.at > game.elapsed) continue;
    if (!game.spawnDelivery(spec)) continue;
    const job = game.deliveries.at(-1);
    spec.jobId = job.id;
    Object.assign(job, {
      specialRun:run.id, leg:spec.leg, story:spec.story,
      reward:spec.fee, originalReward:spec.fee, deadlineAt:spec.due
    });
  }
}
