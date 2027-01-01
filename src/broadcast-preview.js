import { tipState } from './client-tips.js';

// Read-only forecasts also support saved shifts from earlier rulesets.
export function forecastBroadcast(game, job, channel) {
  if (game.logistics) return game.broadcastForecast(job, channel);
  const probe = { ...job, called: true, channel };
  const feasibility = game.deliveryFeasibility(probe);
  const rows = game.couriers.map(rider => {
    const fit = feasibility?.candidates.find(item => item.rider.id === rider.id);
    const score = rider.phase === 'idle' && rider.radioOn ? game.courierChoiceScore(rider, probe, false) : -Infinity;
    return { rider, score, eligible: score >= .3, reason: score >= .3 ? game.choiceReason(rider, probe) : 'Current work, rest or the deadline prevents acceptance.', finishIn: fit?.finishIn, margin: fit?.margin, mode: 'direct' };
  });
  const best = rows.filter(row => row.eligible).sort((a, b) => b.score - a.score)[0];
  return { rider: best?.rider ?? null, rows, reason: best?.reason ?? 'No likely volunteer. Improve the offer or allow the team to recover.' };
}

export function previewKey(job, channel, forecast, game) {
  // A partner accepts, or the express window expires, while the player
  // is thinking. Ask for review once when the terms actually change.
  const run = job.specialRun && game?.opportunities?.[job.specialRun - 1];
  const terms = run?.tip ? [tipState(game, run), run.booked,
    ...run.jobs.map(spec => game.deliveryById(spec.jobId)?.courierId)] : [];
  return JSON.stringify([...terms, job.id, channel, job.status, job.preferredRiderId ?? null,
    job.reward, job.bonusPaid, job.deadlineAt, forecast.rider?.id ?? null,
    forecast.rider?.stops?.map(stop => [stop.jobId, stop.kind]) ?? []]);
}

// A compact readout must distinguish a blocked channel from a poor offer.
// Use the predicted rider's own buffer, not the fastest feasible rider's.
export function forecastLabel(forecast, time) {
  if (!forecast.available) return 'No space';
  const lead = forecast.rows.find(row => row.rider.id === forecast.rider?.id);
  if (lead) return lead.rider.name + ' +' + time(lead.margin);
  if (!forecast.rows.some(row => row.eligible)) return 'No fit';
  return forecast.rows.some(row => row.eligible && row.competingJob) ? 'Other calls' : 'Unlikely';
}

// Show the price and the likely effect BEFORE the irreversible action.
// The proposal has its own fee and deadline, which can change both route
// feasibility and rider interest. No dispatch or RNG sampling occurs here.
export function adjustmentForecasts(game, job, channel, extension) {
  const predict = changes => game.broadcastForecast({ ...job, ...changes }, channel);
  return {
    bonus: !job.sweetened && game.cash >= 5
      ? predict({ bonusAppeal: job.bonusAppeal + .5, sweetened: true }) : null,
    extension: extension.available
      ? predict({ deadlineAt: job.deadlineAt + extension.seconds, reward: extension.newReward, extended: true }) : null
  };
}
