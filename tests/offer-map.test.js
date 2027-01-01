import test from 'node:test';
import assert from 'node:assert/strict';
import { BerlinPlaytest } from '../src/game-berlin-playtest.js';
import { decodeInnerRing } from '../src/inner-ring-city.js';
import { createGraphIndex } from '../src/graph.js';
import { Renderer } from '../src/render.js';
import { drawOfferTour, layoutOfferLabels } from '../src/render-offer.js';

const rendererFor = game => Object.assign(Object.create(Renderer.prototype), { game,
  viewWidth: 480, viewHeight: 360, dpr: 1, zoom: 4, scale: 2, offsetX: 120, offsetY: 180 });

test('a joint forecast keeps shared doors, the proposed stop order and the actual simulation intact', () => {
  const city = decodeInnerRing({
    metadata: { id: 'one-block', schema: 1, crs: 'EPSG:25833', metersPerUnit: 10,
      scope: 'full-city', bounds: { x1: 0, x2: 120, y1: 0, y2: 10 } },
    regions: [{ id: 'mitte', name: 'Mitte', depot: 0, center: [60, 0],
      polygons: [[[[0, 0], [120, 0], [120, 10], [0, 0]]]] }],
    nodes: [[0, 0, 'mitte', 'A', 'Depot'], [120, 0, 'mitte', 'B', 'Door']],
    depot: 0, addressIds: [0, 1], names: ['Street'], edges: [[0, 1, 0, 0, 'B']],
    streets: [[[0, 1], 0, 'street', 'road', true, 0]], boundary: []
  });
  const game = new BerlinPlaytest({ city, seed: 'DOOR' }), renderer = rendererFor(game);
  const [first, job] = game.deliveries, [rider] = game.couriers;
  game.dispatch({ type: 'radio', jobId: first.id, channel: 'open' });
  assert.ok(game.claim(rider, first));
  game.selectedDeliveryId = job.id;
  const forecast = game.offerConsequences(rider, job), labels = [];
  const snapshot = () => structuredClone([game.rng.state, game.exportRun(), game.runStats, game.routeCache, rider, job]);
  const before = snapshot();
  assert.ok(renderer.setOfferPreview(rider, job, forecast));
  assert.deepEqual(renderer.offerPreview.legs.map(l => [l.jobId, l.kind, l.nodes.at(-1).id]),
    forecast.itinerary.map(s => [s.jobId, s.kind, s.nodeId]));
  renderer.ctx = {
    save() {}, restore() {}, setTransform() {}, beginPath() {}, lineTo() {}, moveTo() {},
    stroke() {}, fill() {}, setLineDash() {}, arc() {}, roundRect() {},
    measureText: () => ({ width: 54 }), fillText: text => labels.push(text)
  };
  drawOfferTour(renderer, renderer.offerPreview);
  assert.deepEqual(labels.filter(t => /^\d+$/.test(t)), ['1', '2', '3', '4']);
  assert.deepEqual(snapshot(), before);
  assert.equal(renderer.setOfferPreview(null), false);
  assert.equal(renderer.focusOfferPreview(), false);
});

test('the approach finishes the street, obeys one-way routing, and only re-searches on change', () => {
  const nodes = [[0,0],[10,0],[0,20],[20,0],[40,0]].map(([x,y],id) => ({ id,x,y }));
  const edges = [[0,1],[1,2],[2,3],[1,3],[3,4]].map(([a,b]) => ({a,b}));
  const rider = { x: 4, y: 0, nodeId: 0, path: [0,1], pathIndex: 1 }, job = { id: 'd1', status: 'waiting' };
  const proposal = { feasible: true, itinerary: [
    { jobId: job.id, kind: 'pickup', nodeId: 3 }, { jobId: job.id, kind: 'dropoff', nodeId: 4 }
  ] };
  let searches = 0;
  const game = { logistics: true, routingRevision: 0, selectedDeliveryId: job.id, graph: createGraphIndex(nodes, edges),
    nodeById: id => nodes[id], edgeCost(edge, from) {
      searches++;
      if (edge.a === 1 && edge.b === 3 && from.id === 1 && !this.routingRevision) return Infinity;
      return 30;
    } };
  const renderer = rendererFor(game);
  renderer.focusBounds = bounds => { renderer.bounds = bounds; };
  assert.ok(renderer.setOfferPreview(rider, job, proposal));
  assert.deepEqual(renderer.offerPreview.legs[0].nodes.map(n => n.id), [1,2,3]);
  assert.ok(renderer.focusOfferPreview());
  assert.deepEqual(renderer.bounds, {x1:0, y1:0, x2:40, y2:20});
  const firstSearches = searches;
  rider.x += 3;
  renderer.setOfferPreview(rider, job, structuredClone(proposal));
  assert.equal(searches, firstSearches);
  game.routingRevision++;
  assert.equal(renderer.focusOfferPreview(), false);
  assert.ok(renderer.setOfferPreview(rider, job, proposal));
  assert.deepEqual(renderer.offerPreview.legs[0].nodes.map(n => n.id), [1,3]);
  assert.ok(renderer.focusOfferPreview());
  assert.equal(renderer.bounds.x1, rider.x);
  game.selectedDeliveryId = 'd2';
  assert.equal(renderer.focusOfferPreview(), false);
  assert.equal(renderer.setOfferPreview(rider, job, { feasible:false }), false);
  assert.equal(renderer.offerPreview, null);
  game.logistics = false;
  assert.equal(renderer.setOfferPreview(rider, job, proposal), false);
});

test('citywide previews separate all four stop numbers even at the same bike', () => {
  const depot = {x: 160, y: 180};
  const boxes = layoutOfferLabels(Array(4).fill(depot), [depot], 320, 360, true);
  boxes.forEach((box, i) => {
    assert.ok(box);
    assert.ok(Math.abs(box.x - depot.x) > 32 || Math.abs(box.y - depot.y) > 32);
    for (const other of boxes.slice(0, i)) {
      assert.ok(Math.abs(box.x - other.x) >= 24 || Math.abs(box.y - other.y) >= 24);
    }
  });
});

test('out-and-back arrows run on separate sides of the street without shifting addresses', () => {
  const nodes = [1, 2, 3].map(id => ({ id, x: (id - 1) * 20, y: 0 }));
  const edges = [{ a: 1, b: 2 }, { a: 2, b: 3 }];
  const job = { id: 'd2', status: 'waiting' }, rider = { x: 0, y: 0, nodeId: 1 };
  const renderer = rendererFor({ logistics: true, selectedDeliveryId: job.id, graph: createGraphIndex(nodes, edges),
    nodeById: id => nodes[id - 1], edgeCost: () => 20 });
  renderer.setOfferPreview(rider, job, { feasible:true, itinerary: [
    { jobId: job.id, kind: 'pickup', nodeId: 3 }, { jobId: job.id, kind: 'dropoff', nodeId: 1 }
  ] });
  const [outward, back] = renderer.offerPreview.legs;
  assert.ok(outward.offsets[1].y * back.offsets[1].y < 0);
  assert.deepEqual(nodes.map(n => n.y), [0, 0, 0]);
});
