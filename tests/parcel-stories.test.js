import test from 'node:test';
import assert from 'node:assert/strict';
import { parcelStory, parcelHandover } from '../src/parcel-stories.js';
import { conversationFor } from '../src/radio-conversation.js';

function fixture(changes = {}) {
  const job = { id: 'd2', type: 'document', weightKg: 1.5, reward: 18, createdAt: 0, deliverAfter: 0,
    deadlineAt: 105, pickupAddress: 'Brunnenstraße 42', dropoffAddress: 'Invalidenstraße 101',
    status: 'waiting', ...changes };
  const game = { fullCity: true, seed: 'BIKE', startRegion: 'mitte', deliveries: [job],
    couriers: ['Kira', 'Mauro', 'Brian'].map((name, i) => ({ id: 'c' + i, name })),
    get rng() { throw new Error('Presentation accessed the simulation RNG'); } };
  const radio = (action, extra) => conversationFor(game, { action, at: 40, deliveryId: job.id, ...extra });
  return { job, game, radio };
}

const delivered = { courierId: 'c0', claimedAt: 20, status: 'completed', completedAt: 40 };
const prior = (id, courierId, completedAt) => ({ id, courierId, status: 'completed', completedAt });

test('ordinary stories are stable, detached and specific to full Berlin cargo', () => {
  const { job, game } = fixture();
  assert.equal(parcelStory({ fullCity: false }, job), null);
  assert.equal(parcelStory(game, null), null);
  assert.equal(parcelStory(game, { ...job, type: 'unknown' }), null);
  const first = parcelStory(game, job);
  assert.deepEqual(Object.keys(first).sort(), ['detail', 'title']);
  const detached = parcelStory(game, job);
  detached.title = 'Local UI edit';
  Object.assign(job, delivered, { reward: 14, extended: true, deadlineAt: 125 });
  game.deliveries.push({ ...job, id: 'd3' });
  Object.freeze(job);
  Object.freeze(game.deliveries);
  Object.freeze(game);
  assert.deepEqual(parcelStory(game, job), first);
  assert.deepEqual(parcelStory(fixture().game, { ...job }), first);
});

test('each family cycles through compact stories before repeating, across different seeds', () => {
  const allTitles = new Set();
  for (const [type, size] of Object.entries({ document: 13, fragile: 11, grocery: 11 })) {
    const orders = new Set();
    for (const seed of ['BIKE', 'KIEZ', 'U8', 'KANAL']) {
      const { game } = fixture();
      game.seed = seed;
      game.deliveries = Array.from({ length: size + 1 }, (_, index) => ({ type, id: 'd' + index }));
      const stories = game.deliveries.map(job => parcelStory(game, job));
      const titles = stories.slice(0, -1).map(s => s.title);
      assert.equal(new Set(titles).size, size);
      assert.deepEqual(stories.at(-1), stories[0]);
      assert.ok(stories.every(s => s.title.length < 30 && s.detail.length < 85));
      assert.ok(game.deliveries.every(job => parcelHandover(game, job).length < 85));
      orders.add(titles.join());
      for (const title of titles) allTitles.add(title);
    }
    assert.ok(orders.size > 1);
  }
  assert.equal(allTitles.size, 35);
});

test('custom cargo copy overrides the label, reason and optional reply without shifting ordinary jobs', () => {
  const { game, job, radio } = fixture({ ...delivered });
  const regular = parcelStory(game, job);
  const story = { title: 'Prints for the fair', detail: 'The children made a picture book.' };
  const special = { ...job, id: 'd1', story };
  game.deliveries.unshift(special);
  assert.deepEqual(parcelStory(game, job), regular);
  assert.deepEqual(parcelStory(game, special), story);
  story.delivered = 'They gave me a signed copy!';
  assert.deepEqual(parcelStory(game, special), { title: story.title, detail: story.detail });
  assert.ok(radio('complete', { deliveryId: 'd1' }).lines[0].text.includes(story.delivered));
  assert.equal(radio('complete', { deliveryId: 'd1', preview: true }), null);
  assert.ok(!radio('complete', { deliveryId: 'd1', at: 39 }).lines[0].text.includes(story.delivered));
  assert.ok(!radio('fail', { deliveryId: 'd1', kind: 'claimed-late' }).lines[0].text.includes(story.delivered));
});

test('a story follows the actual offer without obscuring weight, fee, pickup, invitation or tour', () => {
  const { game, job, radio } = fixture({ type: 'grocery', weightKg: 16, preferredRiderId: 'c2', firstCalledAt: 40 });
  const { title, detail } = parcelStory(game, job);
  assert.ok(radio('spawn').lines[0].text.includes(title));
  for (const channel of ['open', 'local', 'priority']) {
    job.callHistory = [{ at: 40, channel }];
    const call = radio('call', { channel });
    assert.equal(call.riderIdentity, null);
    assert.ok(call.lines[0].text.includes(title));
    assert.match(call.lines[0].text, /First call.*D2.*16 kg.*€18.*Brunnenstraße 42/);
    assert.match(call.lines[1].text, /Brian is personally invited.*choice stays with each rider/);
  }
  job.preferredRiderId = null;
  assert.equal(radio('claim', { rider: 'Brian' }).lines[1].text, detail);
  assert.match(radio('claim', { rider: 'Brian', mode: 'next' }).lines[1].text, /Queued after/);
  assert.match(radio('claim', { rider: 'Brian', mode: 'on the way' }).lines[1].text, /both deliveries/);
  job.deliverAfter = 60;
  assert.match(radio('pickup', { rider: 'Brian' }).lines[1].text, /opens in 20s/);
});

test('courier voices keep the handover, first drop and actual final fee distinct', () => {
  const { game, job, radio } = fixture(delivered);
  game.completed = 1;
  const replies = new Set();
  for (const rider of game.couriers) {
    job.courierId = rider.id;
    const exchange = radio('complete');
    assert.equal(exchange.lines[0].name, rider.name);
    assert.match(exchange.lines[0].text, /first/i);
    assert.ok(exchange.lines[0].text.endsWith(parcelHandover(game, job)));
    assert.match(exchange.lines[1].text, /^\+€18\. 65s to spare\./);
    replies.add(exchange.lines[0].text);
  }
  assert.equal(replies.size, 3);
});

test('a successful negotiation is only credited when the original deadline really passed', () => {
  const { game, radio, job } = fixture({ ...delivered, extended: true, deadlineAdded: 15, deadlineAt: 55 });
  const desk = () => radio('complete').lines[1].text;
  assert.match(desk(), /client saved/);
  job.deadlineAt = 56;
  assert.doesNotMatch(desk(), /client saved/);
  job.deadlineAt = 43;
  assert.match(desk(), /3s to spare.*client saved.*breathing room/);
  job.extended = false;
  assert.doesNotMatch(desk(), /client saved/);
  job.deliverAfter = 38;
  assert.match(desk(), /inside their delivery window/);
  job.deliverAfter = 42;
  assert.doesNotMatch(desk(), /inside their delivery window/);
  game.puzzle = {};
  assert.match(desk(), /3s to spare/);
  assert.doesNotMatch(desk(), /breathing room/);
});

test('team and paired deliveries require actual earlier completions and real overlap', () => {
  const { game, radio } = fixture(delivered);
  const desk = () => radio('complete').lines[1].text;
  const earlier = prior('d1', 'c1', 18);
  const other = prior('d0', 'c2', 42);
  game.deliveries.push(earlier, other);
  assert.doesNotMatch(desk(), /all three/);
  other.completedAt = 38;
  assert.match(desk(), /all three/);
  game.deliveries.push(prior('d3', 'c0', 5));
  assert.doesNotMatch(desk(), /all three|one run/);
  other.courierId = 'c0';
  assert.match(desk(), /D0 and D2 home in one run/);
  other.completedAt = 20;
  assert.doesNotMatch(desk(), /one run/);
  other.status = 'claimed';
  assert.match(desk(), /other stop stays on the tour/);
  other.claimedAt = 41;
  assert.doesNotMatch(desk(), /other stop stays on the tour/);
});
