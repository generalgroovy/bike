// Fixed, versioned openings. The numbers are address nodes in the bundled
// Berlin road graph. A new layout or scoring rule needs a new revision.
export const PUZZLE_RULESET = 'berlin-puzzles-v1';
export const PUZZLE_SECONDS = 60;

function parcel(title, detail, delivered, from, to, kg, fee, due, at = 0, opens = 0) {
  return Object.freeze({
    story: Object.freeze({ title, detail, delivered }),
    pickupId: 'n' + from, dropoffId: 'n' + to, weightKg: kg,
    typeKey: kg > 5 ? 'grocery' : kg > 1 ? 'fragile' : 'document',
    deliverAfter: opens, fee, due, at
  });
}

export const PUZZLES = Object.freeze([
  {
    id: 'encore', seed: 'ENCORE', district: 'mitte', name: 'Encore', area: 'Mitte',
    goal: 54, gold: 58, riders: 1,
    brief: 'The theatre needs its props. Three heavy crates, one cargo bike.',
    hint: 'Look for a drop-off that doubles as your next pickup. An invitation can sway Brian.',
    ending: 'Curtain up. The prop crew saved you a seat.',
    jobs: [
      parcel('Painted moon', 'A moon for the rooftop stage. 16 kg takes more than half of Brian’s 30 kg limit.', 'The moon is up over the stage.', 25351, 43732, 16, 48, 38),
      parcel('Velvet drapes', 'The scene shop will trade these for a trunk of costumes.', 'Drapes hung. The trunk is ready.', 25351, 184072, 16, 18, 30),
      parcel('Costume trunk', 'The cast needs this back at the theatre before the curtain rises.', 'Everyone is dressed for the finale.', 184072, 25351, 16, 40, 43)
    ]
  },
  {
    id: 'soundcheck', seed: 'SOUNDCHECK', district: 'kreuzberg', name: 'Soundcheck', area: 'Kreuzberg',
    goal: 83, gold: 92, riders: 3,
    brief: 'Two venues need gear. A 24 kg bass cabinet will be ready in 12 seconds.',
    hint: 'Save a bike for the bass cabinet. Check which riders can carry the other equipment.',
    ending: 'The doors open on time. You can feel the bass from the street.',
    jobs: [
      parcel('Spare monitors', 'The second stage wants backup speakers on the west side.', 'The second stage has a spare pair.', 100691, 10917, 16, 31, 44),
      parcel('Drum hardware', 'The drummer is holding up a cymbal by hand.', 'The drummer has both hands free.', 100691, 3782, 10, 28, 43),
      parcel('Glass valves', 'The guitar tech needs a matched pair for an old amplifier.', 'The amp is humming again.', 100691, 100272, 3, 19, 33),
      parcel('Bass cabinet', 'The headliner needs the big cabinet across town.', 'Bass is shaking the floorboards.', 100691, 22134, 24, 45, 44, 12)
    ]
  },
  {
    id: 'night-market', seed: 'NIGHT-MARKET', district: 'neukoelln', name: 'Night market', area: 'Neukölln',
    goal: 110, gold: 119, riders: 3,
    brief: 'Feed the night market. Some stalls open late. The bakery has a return load.',
    hint: 'Check the handover windows. A loaded rider can take another call if both stops still fit.',
    ending: 'The market lights come on. Someone hands you a warm pretzel.',
    jobs: [
      parcel('Ice delivery', 'The drinks stand needs ice before the queue forms.', 'Cold drinks for the whole queue.', 190384, 4954, 17, 35, 43, 0, 33),
      parcel('Bakery racks', 'Drop these at the bakery. They are filling a crate for the return.', 'The bakery is loading up.', 190384, 18786, 15, 23, 24),
      parcel('Lanterns', 'The lantern stall cannot take these until it opens.', 'Lanterns lit above the tables.', 190384, 1857, 9, 21, 33, 0, 26),
      parcel('Bread crate', 'Hot pretzels for the market. Pick up at the bakery.', 'The first pretzels are out.', 18786, 190384, 16, 38, 45, 9),
      parcel('Menu cards', 'Fresh ink. Straight to the northern entrance.', 'Menus are up by the gate.', 190384, 9581, 1, 16, 39, 13),
      parcel('Cherry tarts', 'Bring a tray from the lantern stall back to the market.', 'A tray of tarts for the night crew.', 1857, 190384, 4, 21, 60, 28)
    ]
  }
].map(puzzle => Object.freeze({ ...puzzle, jobs: Object.freeze(puzzle.jobs) })));

export const puzzleBySeed = seed => PUZZLES.find(p => p.seed === seed);
export const nextParcel = game => game.puzzle?.jobs[game.deliveries.length];
export const netEarnings = game => game.cash - game.startingCash;

export function issueParcels(game) {
  for (let spec = nextParcel(game); spec && spec.at <= game.elapsed; spec = nextParcel(game)) {
    if (!game.spawnDelivery(spec)) throw new Error('Unreachable puzzle address');
    Object.assign(game.deliveries.at(-1), {
      reward: spec.fee, originalReward: spec.fee, deadlineAt: spec.due, story: spec.story
    });
  }
}

// A puzzle is a choice of contracts. Only a courier's acceptance commits
// the team. Letting an offer go still costs any bonus already paid.
export function passOffer(game, job) {
  Object.assign(job, { status: 'passed', called: false, channel: null });
  game.invalidateDeliberations(job.id);
  game.logDispatch('pass', job);
}
