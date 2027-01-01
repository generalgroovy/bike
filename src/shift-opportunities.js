import { tipDeck, planTip } from './client-tips.js';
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

// New stories use their own deck so the number of scenes never changes a
// route seed. Each first delivery gets a different radio reply from the last.
const scenes = [
  ['Späti chess club', 'Chess clock', 'Folding boards', 'Winner’s trophy', 'Checkmate in three. The whole pavement applauded.', 'The first game is starting outside the shop.'],
  ['Canal lanterns', 'Battery pack', 'Paper lanterns', 'Repaired lights', 'A chain of lights runs along the canal.', 'They’re folding paper on the towpath.'],
  ['Kite festival', 'Spare reels', 'Kite frames', 'Painted sails', 'There’s a giant squid above the rooftops.', 'The kids picked a squid for the big kite.'],
  ['Lido opening', 'Lane dividers', 'Swim caps', 'Lost goggles', 'The first swimmer got the whole pool to herself.', 'There’s a queue all the way to the tram stop.'],
  ['Neighbourhood café', 'Spare grinder', 'Coffee sacks', 'Roasted beans', 'They saved the first cup for the next rider.', 'The roaster is already warming up.'],
  ['Courtyard concert', 'Small amplifier', 'Music stands', 'Borrowed bows', 'People are listening from every balcony.', 'Three violins and a cello are tuning up.'],
  ['Sunday flea market', 'Record player', 'Vinyl crates', 'Rare singles', 'The so-called rare single was in every crate.', 'A collector wants to hear the B-sides.'],
  ['Repair café', 'Tool case', 'Broken radios', 'Fixed sets', 'Every dial is tuned to a different station.', 'They’re keeping one radio for spare parts.'],
  ['Photo booth', 'Flash unit', 'Film cassettes', 'Contact sheets', 'Four tiny photos of a very serious dog.', 'The dog is in position. No one move.'],
  ['Book exchange', 'Shelf brackets', 'Old novels', 'First editions', 'Someone found a tram ticket from 1992 inside.', 'They’re sorting the mysteries by motive.'],
  ['Roller disco', 'Disco ball', 'Skate wheels', 'Polished skates', 'The rink is open. Even the DJ is on wheels.', 'They’re testing the floor in socks.'],
  ['Night bakery', 'Mixing bowl', 'Bread tins', 'Fresh rolls', 'Warm rolls for everyone on the night bus.', 'The dough has doubled in size already.']
];

const regular = ['returns', 'freight', 'windows', 'returns', 'windows', 'freight'];
const advancedTimes = [0, 50, 100, 150, 200];
const regularTimes = [42, 115, 188, 264, 340, 418];

export function scheduleRuns(game) {
  const training = game.mode === 'training';
  const times = training ? [34] : game.advanced ? advancedTimes : regularTimes;
  const rng = new RNG([game.seed, game.startRegion, 'runs'].join('/'));
  const scripts = rng.shuffle(stories);
  if (game.clientTips) {
    const deck = new RNG([game.seed, game.startRegion, 'scenes'].join('/')).shuffle([...stories, ...scenes]);
    const fresh = deck.filter(story => story !== scripts[0]);
    for (let i = 1; i < times.length; i++) scripts[i] = fresh[i - 1];
  }
  const requests = tipDeck(game);
  game.opportunities = [];
  game.schedule = times.map((at, i) => ({
    at, kind: game.advanced?.id ?? regular[i], story: scripts[i], seed: rng.next(), request: requests[i]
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
  const [name, single, out, back, ending, firstReply] = slot.story;
  // Anchor at a real bike's next free stop, including in the three-base shift.
  // This predicts where the work might fit. No rider is assigned or reserved.
  const available = game.couriers.filter(c => !c.offDuty && c.radioOn && c.fatigue < .9);
  // The light training parcels fit every bike. If the cargo rider is
  // still too far away, try the other riders before deferring the lesson.
  available.sort((a,b) => b.capacityKg - a.capacityKg);
  // Light requests follow the road or city bike to its next stop. Express
  // starts with cargo, then gives the smaller bikes a chance to sprint.
  const lightRun = slot.request && (slot.request !== 'express' || game.opportunities.length >= 4);
  if (lightRun) {
    const bike = slot.request === 'soloist' ? 'city' : 'road';
    available.sort((a,b) => Number(b.bikeType === bike) - Number(a.bikeType === bike));
  }
  let route;
  for (const rider of available) {
    const candidate = findRoute(game, rider, rng);
    if (candidate) {
      route ??= candidate;
      if (slot.request !== 'team') break;
      // Try each nearby depot before falling back to a one-rider request.
      if (planTip(game, slot, candidate, 12).kind === 'team') {
        route = candidate;
        break;
      }
    }
    if (!training && !slot.request) break;
  }
  if (!route) return null;
  const { start, first, other, extra, anchor, ready } = route;
  const now = game.elapsed, end = game.config.arrivals + game.config.closing;
  const delay = training ? 9 : rng.int(7, 12);
  const tip = planTip(game, slot, route, delay);
  const sprint = tip?.kind === 'express';
  const jobs = [];
  function add(leg, title, detail, pickupId, dropoffId, kg, fee, due, at = 0, opens = 0) {
    const weightKg = Math.min(kg, anchor.capacityKg);
    const firstLeg = leg === 'out' || leg === 'early';
    const delivered = tip && firstLeg ? firstReply ?? (title + ' delivered. They’re preparing the next load.') : ending;
    jobs.push({
      leg, story: { title, detail, delivered }, pickupId, dropoffId, weightKg,
      typeKey: weightKg > 5 ? 'grocery' : 'fragile',
      fee: fee + extra, at: now + at, due: Math.min(end, now + ready + due + extra * (leg === 'back' ? 2 : 1)),
      deliverAfter: now + (opens ? ready + opens : at)
    });
  }
  const i = game.opportunities.length;
  if (tip && !sprint) {
    const freight = slot.kind === 'freight';
    const timed = slot.kind === 'windows';
    const team = tip.kind === 'team';
    // At normal distances the solo fee beats the two base fares. A linked
    // tip reverses the comparison when the rider condition is fulfilled.
    if (!freight) add('single', single, 'One guaranteed fee on delivery. Compare both trips with the tip.',
      start, other, 12, rng.int(65, 73), timed ? 42 : 33, 0, timed ? 30 : 20);
    add(freight ? 'early' : 'out', out, freight ? 'The next parcel leaves from the same pickup.'
      : 'The return starts at this drop-off.', start, first, team ? 4 : 9, rng.int(21, 26), 36,
      0, timed ? rng.int(16, 23) : freight ? 18 : 0);
    add(freight ? 'late' : 'back', freight ? single : back, 'Check who took the first leg before calling.',
      freight ? start : first, freight ? other : start, team ? 5 : 10, rng.int(31, 37), freight ? 60 : 54, delay);
  } else if (slot.kind === 'freight') {
    // Express can be the early load or the announced one. Both may be delivered.
    const rushNow = tip?.legs[0] === 'early', rushLater = tip?.legs[0] === 'late';
    const kg = !sprint && i % 3 === 1 ? 10 : 18;
    const earlyFee = rushLater ? rng.int(62, 69) : rng.int(30, 42);
    const lateFee = sprint ? rng.int(27, 38) : rng.int(62, 78);
    add('early', out, 'Ready now. The second load leaves from here too.', start, first, kg, earlyFee, 34, 0, rushNow ? 0 : 22);
    add('late', single, 'The second load is ready. Check weight and time before calling.', start, other, 24, lateFee, sprint ? 40 : 38, delay);
  } else {
    const timed = slot.kind === 'windows';
    const window = timed ? rng.int(16, 23) : 0;
    const alternative = timed ? 30 : 20;
    const light = timed && i % 2 === 1;
    const weight = training ? 3 : light ? 10 : 16;
    if (!training) {
      add('single', single, sprint ? 'Deliver early to earn a tip. The base fee lasts until the deadline.' : timed ? 'The customer opens late. The load stays on the bike until then.'
        : 'A single high fee. Compare it with the two fees for the round trip.',
        start, other, 18, sprint ? rng.int(20, 26) : rng.int(42, 52), alternative + 12, 0, sprint ? 0 : alternative);
    }
    add('out', out, 'A second parcel is coming back from this address. Check the return pickup.',
      start, first, weight, rng.int(24, 31), training ? 52 : timed ? 34 : 29, 0, window);
    add('back', back, 'Collect at the first drop-off and head back. Preview the stops before you send.',
      first, start, training ? 2 : 16, rng.int(43, 53), training ? 71 : timed ? 52 : 47, delay);
  }
  // Even the longest sparse route has a separate, later base deadline.
  if (sprint) tip.by = Math.min(tip.by, jobs.find(job => job.leg === tip.legs[0]).due - 3);
  return { ...(tip ? { tip } : {}), id:i + 1, kind:slot.kind, name, jobs, tick:game.tick, actionCount:game.actions.length, at:now };
}

export function remainingOffers(game) {
  const run = game.opportunities?.at(-1);
  return run ? run.jobs.filter(spec => !spec.jobId && !spec.closed) : [];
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
  if (!run || run.jobs.at(-1).jobId || run.jobs.at(-1).closed) return;
  for (const spec of run.jobs) {
    if (spec.closed || spec.jobId || spec.at > game.elapsed) continue;
    if (!game.spawnDelivery(spec)) continue;
    const job = game.deliveries.at(-1);
    spec.jobId = job.id;
    Object.assign(job, {
      specialRun:run.id, leg:spec.leg, story:spec.story,
      reward:spec.fee, originalReward:spec.fee, deadlineAt:spec.due
    });
  }
}
