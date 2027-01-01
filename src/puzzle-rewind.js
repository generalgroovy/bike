import { replayRun } from './game-berlin-playtest.js';

// Each button belongs to the first actual decision about that parcel.
// Dispatch order matters even when several calls share one paused tick.
export function decisionIndex(game, jobId) {
  if (!game.puzzle || !game.gameOver) return -1;
  return game.actions.findIndex(a => a.jobId === jobId && a.accepted !== false &&
    (a.type === 'bonus' || a.type === 'prefer' || a.type === 'client-call' ||
      (a.type === 'radio' && a.channel !== 'off')));
}

export function rewindPuzzle(game, jobId, city) {
  const index = decisionIndex(game, jobId);
  if (index < 0) return null;
  const record = game.exportRun();
  const ticks = record.actions[index].tick;
  const restored = replayRun({ ...record, ticks, actions:record.actions.slice(0,index) }, { city });
  if (!restored.paused) restored.dispatch({type:'pause',paused:true});
  restored.selectedDeliveryId = jobId;
  return restored;
}

// A special can be deliberately ignored. Remember its arrival rather than
// the first associated action so even a skipped opportunity can be retried.
export function rewindRun(game, runId, city) {
  const run = game.gameOver && game.opportunities?.find(r => r.id === runId);
  if (!run || run.tick >= game.tick) return null;
  const record = game.exportRun();
  const restored = replayRun({ ...record, ticks:run.tick, actions:record.actions.slice(0, run.actionCount) }, { city });
  if (!restored.paused) restored.dispatch({type:'pause',paused:true});
  restored.selectedDeliveryId = run.jobs[0].jobId;
  return restored;
}
