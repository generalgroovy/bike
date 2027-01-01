import { hashSeed } from './rng.js';

// A label for the call, a reason for the trip and a glimpse at the door.
// The addresses, timings and handling always belong to the simulation.
const stories = {
  document: [
    ['Courtyard cinema posters', 'The neighbours have a projector and a bedsheet. Now they need an audience.', 'A poster’s going up by the letterboxes.'],
    ['Späti poetry zines', 'A corner shop has cleared a shelf for local poets, right by the crisps.', 'The poets got the shelf at eye level.'],
    ['Night bus sheet music', 'A choir has set the names of all the stops on the N8 to music.', 'They sang me the last three stops on the N8.'],
    ['Lost glove portraits', 'Someone drew the single gloves on Berlin fences. The prints need a home.', 'One of the gloves has a match!'],
    ['Kiez football stickers', 'The kids made a sticker album for their league. Even the refs are in it.', 'Everyone wants a sticker of the keeper in pink.'],
    ['U-Bahn sketches', 'An artist spent a month drawing shoes on the U-Bahn.', 'Found a pair of flippers in the drawings.'],
    ['Balcony garden maps', 'A walking tour of Berlin’s smallest gardens. Bring binoculars.', 'The mint balcony made the cover.'],
    ['Puppet show tickets', 'One ticket admits a child and as many sock puppets as they can carry.', 'Two socks are already in the queue.'],
    ['Allotment seed packets', 'The garden club is swapping seeds. There are nine kinds of tomato alone.', 'They saved me a packet of yellow tomatoes.'],
    ['Canal wedding menus', 'The couple drew their favourite stretch of the Landwehrkanal on every menu.', 'There’s a tiny swan by the desserts.'],
    ['Bike kitchen manuals', 'The repair crew put together a comic about fixing a flat in the rain.', 'The hero is a very small tyre lever.'],
    ['Flea market postcards', 'Old postcards of Berlin, ready for a second trip through the post.', 'Found a recipe on the back of a postcard.'],
    ['Choir lyric sheets', 'A new verse for the neighbourhood song includes every dog on the block.', 'The dogs got a chorus too.']
  ],
  fragile: [
    ['Photo booth lens', 'A black-and-white photo booth has been turning everyone into a blur.', 'They offered me a strip of four photos.'],
    ['Disco ball', 'The tenants are turning the bike cellar into a dance floor for one night.', 'Little dots of light all over the bikes.'],
    ['Kiez radio valves', 'A tiny radio station is bringing its old studio back to life.', 'They want a courier on the morning show.'],
    ['Ceramic sparrows', 'A potter made a flock of Berlin sparrows for a balcony with no visitors.', 'Every sparrow has a different expression.'],
    ['Record player lids', 'A record swap has two turntables and one very curious cat.', 'Cat inspected both lids. Approved.'],
    ['Glass bear trophies', 'A table tennis club is holding a tournament on the concrete tables outside.', 'Smallest bear goes to the best spin.'],
    ['Neon lettering', 'A café sign lost its K. They’ve been serving AFFEE ever since.', 'The K fits. Kaffee is back.'],
    ['Glass pickle jars', 'A family is entering its first batch of gherkins in a garden club contest.', 'The pickles get judged on crunch.'],
    ['Porcelain teacups', 'A dance school is bringing back the Sunday tea dance, saucers and all.', 'They showed me the opening step.'],
    ['Model tram cars', 'A miniature Berlin has tracks all the way to the kitchen and no trams.', 'Next stop, the fridge.'],
    ['Darkroom trays', 'An old washroom is becoming a place to print pictures of Berlin after dark.', 'The red light’s on in the old washroom.']
  ],
  grocery: [
    ['Allotment plums', 'Three gardens had a bumper crop. A bakery has a spare oven.', 'They’re saving us a slice of plum cake.'],
    ['Currywurst sauce', 'The neighbourhood cook-off has a blind tasting and a very strict jury.', 'I could smell the paprika from the door.'],
    ['Community fridge fruit', 'The market had fruit left over. The sharing fridge has an empty shelf.', 'There’s colour on that shelf again.'],
    ['Courtyard potatoes', 'Two stairwells are settling the great Berlin potato salad debate.', 'One side brought mayo. The other insists on vinegar.'],
    ['Späti lemonade', 'A local bottler is trying out a new flavour made with elderflowers.', 'The lemonade got a spot right by the till.'],
    ['Pancake apples', 'A youth club has borrowed six frying pans for its first big breakfast.', 'The pancake crew all have matching aprons.'],
    ['Club night bananas', 'The crew packing up the sound system asked for breakfast they can carry.', 'The bass crew got breakfast.'],
    ['Pretzel dough', 'A bakery workshop is teaching beginners how to tie the perfect knot.', 'One beginner invented a new knot.'],
    ['Soup kitchen carrots', 'The kitchen is feeding a whole brass band after a street parade.', 'The tuba player’s on peeling duty.'],
    ['Courtyard dumplings', 'Every household is bringing a different dumpling to the long table.', 'They needed two more tables for the dumplings.'],
    ['Market rhubarb', 'A café is making its own syrup for a pink rhubarb Schorle.', 'They’ve set out an army of pink straws.']
  ]
};

function authored(story) {
  return typeof story?.title === 'string' && story.title.trim() !== '' &&
    typeof story.detail === 'string' && story.detail.trim() !== '';
}

function entry(game, job) {
  if (!job) return null;
  if (authored(job.story)) return [job.story.title, job.story.detail, job.story.delivered];
  if (!game?.fullCity || job.id == null || !Object.hasOwn(stories, job.type)) return null;

  // Jobs stay in creation order throughout a shift, even after handover. Walk
  // each cargo list in a seeded order without consuming a simulation roll.
  const deck = stories[job.type];
  let index = 0;
  for (const other of game.deliveries ?? []) {
    if (other.id === job.id) break;
    if (other.type === job.type && !authored(other.story)) index++;
  }
  const key = [game.seed, game.startRegion, job.type].join('/');
  const start = hashSeed(key) % deck.length;
  // Each deck has prime length, so every nonzero step visits every story.
  const step = 1 + hashSeed(key + '/step') % (deck.length - 1);
  return deck[(start + index * step) % deck.length];
}

/** Detached plain text for the parcel card and radio offer, or null on legacy jobs. */
export function parcelStory(game, job) {
  const story = entry(game, job);
  return story ? { title: story[0], detail: story[1] } : null;
}

/** Spoken by the courier only on a successful delivery. */
export function parcelHandover(game, job) {
  const story = entry(game, job);
  if (!story) return null;
  const delivered = story[2];
  return typeof delivered === 'string' && delivered.trim() ? delivered : story[0] + ' delivered.';
}
