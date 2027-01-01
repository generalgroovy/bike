import { shortestPathIndexed } from './graph.js';
import { mapZoomBand } from './map-zoom.js';

// Match the planner's routeOrigin. A bike partway along a street has to
// finish that edge before it can turn. Its live x,y anchor the first line.
function nextJunction(game, rider) {
  const at = game.nodeById(rider.nodeId), next = game.nodeById(rider.path?.[rider.pathIndex]);
  return next && Math.hypot(rider.x - at.x, rider.y - at.y) >= 1e-6 ? next.id : at.id;
}

// Keep just the displayed legs. Forecast times change while the streets and
// stop order stay the same. Never touch routeBetween's gameplay cache/stats.
export function prepareOfferTour(game, rider, job, forecast, previous) {
  if (!game.logistics || !rider || job?.status !== 'waiting' || !forecast?.feasible || !forecast.itinerary?.length) return null;
  const revision = game.routingRevision;
  const reusable = previous?.revision === revision ? previous?.legs : null;
  let from = nextJunction(game, rider);
  if (previous?.rider === rider && previous.job === job && reusable?.[0].from === from &&
      reusable.length === forecast.itinerary.length && forecast.itinerary.every((s, i) =>
        s.jobId === reusable[i].jobId && s.kind === reusable[i].kind && s.nodeId === reusable[i].nodeId)) return previous;
  const legs = [];
  for (const { jobId, kind, nodeId } of forecast.itinerary) {
    const cached = reusable?.find(leg => leg.from === from && leg.nodeId === nodeId);
    const nodes = cached?.nodes ?? shortestPathIndexed(game.graph, from, nodeId,
      (edge, origin) => game.edgeCost(edge, origin)).map(id => game.nodeById(id));
    if (!nodes.length || !nodes.at(-1)) return null;
    legs.push({ from, jobId, kind, nodeId, nodes });
    from = nodeId;
  }
  splitSharedStreets(legs);
  return { rider, job, revision, legs, jobIds: new Set(legs.map(leg => leg.jobId)) };
}

// On an out-and-back the return would completely erase the outward arrows.
// Spread repeated passes perpendicular to the first pass, averaging at bends.
// These are screen offsets only. Stops and focus bounds stay on the street.
function splitSharedStreets(legs) {
  const passes = new Map();
  for (const leg of legs) for (let i = 1; i < leg.nodes.length; i++) {
    const a = leg.nodes[i - 1], b = leg.nodes[i];
    const key = [a.id, b.id].sort().join('>');
    if (!passes.has(key)) passes.set(key, []);
    passes.get(key).push({ leg, i });
  }
  for (const group of passes.values()) {
    if (group.length === 1) continue;
    const { leg, i } = group[0], a = leg.nodes[i - 1], b = leg.nodes[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) continue;
    group.forEach(({ leg, i }, index) => {
      const shift = (index - (group.length - 1) / 2) * 7 / length;
      const x = (a.y - b.y) * shift, y = (b.x - a.x) * shift;
      leg.offsets ??= [];
      for (const at of [i - 1, i]) {
        const prev = leg.offsets[at];
        leg.offsets[at] = prev ? { x: (prev.x + x) / 2, y: (prev.y + y) / 2 } : { x, y };
      }
    });
  }
}

export function offerBounds({ rider, legs }) {
  let x1 = rider.x, y1 = rider.y, x2 = rider.x, y2 = rider.y;
  for (const leg of legs) for (const { x, y } of leg.nodes) {
    x1 = Math.min(x1, x); x2 = Math.max(x2, x);
    y1 = Math.min(y1, y); y2 = Math.max(y2, y);
  }
  return { x1, y1, x2, y2 };
}

const paper = '#fffdf4', offered = '#006757', existing = '#674677';

// Direction stays legible when paused or using reduced motion. Space chevrons
// by distance along the street, independent of how finely the road is sampled.
function drawLeg(c, points, color, approach, landmarks) {
  c.beginPath();
  c.moveTo(points[0].x, points[0].y);
  for (const point of points) {
    c.lineTo(point.x, point.y);
    landmarks.push(point);
  }
  c.strokeStyle = paper; c.lineWidth = 7; c.stroke();
  if (approach) c.setLineDash([8, 7]);
  c.strokeStyle = color; c.lineWidth = 3.8; c.stroke();
  c.setLineDash([]);

  let gap = approach ? 36 : 24;
  c.beginPath();
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const u = dx / length, v = dy / length;
    for (; gap < length; gap += 64) {
      const x = a.x + u * gap, y = a.y + v * gap;
      landmarks.push({ x, y });
      c.moveTo(x - 3 * u - 4 * v, y - 3 * v + 4 * u);
      c.lineTo(x + 2 * u, y + 2 * v);
      c.lineTo(x - 3 * u + 4 * v, y - 3 * v - 4 * u);
    }
    gap -= length;
  }
  c.strokeStyle = color; c.lineWidth = 5; c.stroke();
  c.strokeStyle = paper; c.lineWidth = 2; c.stroke();
}

// A pair of jobs can have the same address. Keep the true location marked and
// fan their labels into free space, falling back to just numbers at city scale.
export function layoutOfferLabels(stops, riders, width, height, compact, landmarks = []) {
  const occupied = [
    ...stops.map(({x, y}) => ({ x, y, w: 14, h: 14 })),
    ...riders.map(({x, y}) => ({ x, y: y + 5, w: 46, h: 54 }))
  ];
  return stops.map(({x, y, labelWidth}) => {
    if (x < 0 || y < 0 || x > width || y > height) return null;
    const h = 24;
    for (const w of compact ? [h] : [labelWidth, h]) {
      const near = w / 2 + 12, far = w / 2 + 30;
      const offsets = [[0,-24],[0,24],[near,0],[-near,0],[0,-54],[0,54],[far,0],[-far,0],
        [far,-31],[-far,-31],[far,31],[-far,31],[near,-57],[-near,-57],[near,57],[-near,57]];
      let candidate;
      for (const [dx, dy] of offsets) {
        const cx = Math.max(5 + w / 2, Math.min(width - 5 - w / 2, x + dx));
        const cy = Math.max(77, Math.min(height - 53, y + dy));
        if (occupied.some(b => Math.abs(cx - b.x) < (w + b.w) / 2 + 3 && Math.abs(cy - b.y) < (h + b.h) / 2 + 3)) continue;
        const box = { x: cx, y: cy, w, h };
        // Prefer leaving bends and arrows visible. A legible stop wins in a pinch.
        candidate ??= box;
        if (landmarks.some(p => Math.abs(cx - p.x) < w / 2 + 4 && Math.abs(cy - p.y) < h / 2 + 4)) continue;
        candidate = box;
        break;
      }
      if (candidate) { occupied.push(candidate); return candidate; }
    }
    return null;
  });
}

function drawLabel(c, {x, y, w, h}, stop, number) {
  const compact = w === h, ink = stop.color, fill = stop.isOffer ? ink : paper;
  const text = stop.isOffer ? paper : ink;
  const left = x - w / 2, badge = left + h / 2;
  c.beginPath(); c.roundRect(left, y - h / 2, w, h, h / 2);
  c.fillStyle = fill; c.fill();
  c.strokeStyle = stop.isOffer ? paper : ink; c.lineWidth = 1.7; c.stroke();
  if (!compact) {
    c.fillStyle = text;
    c.fillText(stop.label, x + 8, y);
    c.beginPath(); c.arc(badge, y, 9, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = compact ? text : fill;
  c.fillText(String(number), badge, y);
}

export function drawOfferTour(r, tour) {
  const c = r.ctx, project = p => r.worldToScreen(p.x, p.y);
  c.save();
  c.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
  c.lineCap = c.lineJoin = 'round';
  c.font = '800 11px system-ui'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const compact = mapZoomBand(r.zoom) === 'overview', landmarks = [];
  const stops = tour.legs.map((leg, index) => {
    const points = leg.nodes.map(project);
    const stop = { ...points.at(-1) };
    if (!compact) leg.offsets?.forEach(({x, y}, i) => { points[i].x += x; points[i].y += y; });
    if (!index) points.unshift(project(tour.rider));
    const isOffer = leg.jobId === tour.job.id, color = isOffer ? offered : existing;
    drawLeg(c, points, color, !index, landmarks);
    const label = (leg.kind === 'pickup' ? 'Pickup ' : 'Delivery ') + leg.jobId.toUpperCase();
    return { ...stop, label, labelWidth: Math.ceil(c.measureText(label).width) + 35, isOffer, color };
  });
  const boxes = layoutOfferLabels(stops, r.game.couriers.map(project), r.viewWidth, r.viewHeight, compact, landmarks);
  stops.forEach(({x, y, color}, i) => {
    const box = boxes[i];
    if (box) {
      c.beginPath(); c.moveTo(x, y); c.lineTo(box.x, box.y);
      c.strokeStyle = paper; c.lineWidth = 4; c.stroke();
      c.strokeStyle = color; c.lineWidth = 1.8; c.stroke();
    }
    c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2);
    c.fillStyle = color; c.fill();
    c.strokeStyle = paper; c.lineWidth = 2; c.stroke();
  });
  boxes.forEach((box, i) => { if (box) drawLabel(c, box, stops[i], i + 1); });
  c.restore();
}
