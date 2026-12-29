import test from 'node:test';
import assert from 'node:assert/strict';
import { Renderer } from '../src/render.js';
import { drawGeographicMap } from '../src/render-geographic.js';

test('only the classic map builds a second index of street endpoints', t => {
  const previous = Renderer.lastInstance;
  globalThis.window = { devicePixelRatio: 1 };
  t.after(() => { delete globalThis.window; Renderer.lastInstance = previous; });
  const canvas = { getBoundingClientRect: () => ({ width: 900, height: 600 }), getContext: () => ({ setTransform() {} }) };
  const nodes = [{ x: 10, y: 30 }, { x: 70, y: 30 }];
  let lookups = 0;
  const game = {
    width: 1000, height: 800, visualEdges: [{ a: 0, b: 1, streetName: 'Torstraße' }],
    nodeById(id) { lookups++; return nodes[id]; }
  };
  const modern = new Renderer(canvas, { ...game, cityData: {} }, { nativeMap: false });
  assert.equal(lookups, 0);
  modern.dispose();
  const classic = new Renderer(canvas, game, { nativeMap: false });
  assert.equal(classic.streetLabelGroups[0][0].len, 60);
  classic.dispose();
});

test('panning reconsiders offscreen map labels without measuring them on every paint', () => {
  const measured = [], drawn = [];
  const ctx = {
    setTransform() {}, fillRect() {}, save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
    fill() {}, clip() {}, setLineDash() {}, stroke() {}, strokeText() {}, drawImage() {},
    measureText(name) { measured.push(name); return { width: 40 }; },
    fillText(name) { drawn.push(name); }
  };
  const street = (name, x, y) => ({ name, a: [x - 30, y], b: [x + 30, y], length: 60 });
  const map = {
    viewWidth: 400, viewHeight: 400, dpr: 1, scale: 1, offsetX: 0, offsetY: 0,
    game: { startNodes: [], demandRegion: () => ({ id: 'mitte' }) },
    canvas: {}, ctx, renderStats: {}, visibleWorldBounds() {},
    worldToScreen(x, y) { return { x: x + this.offsetX, y }; },
    geographicLayers: {
      canvas: { getContext: () => ctx }, regions: [], tiles: [],
      parkLabels: [{ name: 'Park', center: [500, 140], area: 500000 }],
      labels: [
        street('Visible', 130, 180), street('Overlapping', 135, 180),
        street('Beyond edge', 600, 180), street('Under toolbar', 150, 50)
      ]
    }
  };
  drawGeographicMap(map);
  drawGeographicMap(map);
  assert.deepEqual(measured, ['Visible', 'Overlapping']);
  assert.deepEqual(drawn, ['Visible']);
  map.offsetX = -360;
  drawGeographicMap(map);
  assert.deepEqual(measured.slice(2), ['Park', 'Beyond edge']);
  assert.deepEqual(drawn, ['Visible', 'Park', 'Beyond edge']);
  assert.equal(map.renderStats.mapRepaints, 2);
});
