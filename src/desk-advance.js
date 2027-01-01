import { FIXED_STEP } from './game-berlin-playtest.js';

const stops = new Set(['spawn', 'claim', 'complete', 'fail', 'pass', 'rider-restless', 'rider-warning',
  'rider-left', 'event-forecast', 'event-start', 'event-end', 'radio-on']);
export const ADVANCE_LIMIT = 20;

export function nextUnsent(game, except) {
  return game.activeDeliveries().filter(job => job.status === 'waiting' && !job.called && job.id !== except)
    .sort((a,b) => a.deadlineAt - b.deadlineAt || a.id.localeCompare(b.id))[0];
}

export function canAdvance(game) {
  if (game.gameOver || game.upgradePending) return false;
  // Leaving an offer untouched is a deliberate move in a puzzle.
  if (game.puzzle) return game.tick > 0 || game.calledDeliveries().length > 0;
  if (game.radioSlots > 0 && game.radioUsed() >= game.radioSlots) return true;
  const required = game.activeDeliveries().some(job => job.status === 'waiting' && !job.called && !job.specialRun);
  return !required && (game.tick > 0 || game.calledDeliveries().length > 0);
}

/** Run ordinary ticks, recording only genuine pause transitions. The wall
 * clock never enters the replay. A bounded log can roll over mid-tick. */
export function advanceToEvent(game) {
  if (!canAdvance(game)) return null;
  const start = game.elapsed, closing = game.closing, count = game.deliveries.length;
  if (game.paused) game.dispatch({ type: 'pause', paused: false });
  let reason = 'limit', jobId;
  for (let i = 0; i < Math.round(ADVANCE_LIMIT / (FIXED_STEP * game.speed)); i++) {
    const last = game.dispatchLog.at(-1);
    game.update(FIXED_STEP);
    if (game.gameOver) { reason = 'finished'; break; }
    if (game.upgradePending) { reason = 'upgrade'; break; }
    if (game.deliveries.length > count) { reason = 'spawn'; break; }
    if (game.closing !== closing) { reason = 'closing'; break; }
    if (game.dispatchLog.at(-1) !== last) {
      const event = game.dispatchLog.slice(game.dispatchLog.lastIndexOf(last) + 1).find(e => stops.has(e.action));
      if (event) { reason = event.action; jobId = event.deliveryId; break; }
    }
  }
  if (!game.gameOver) game.dispatch({ type: 'pause', paused: true });
  return { reason, jobId, seconds: game.elapsed - start, newJob: game.deliveries[count]?.id };
}
