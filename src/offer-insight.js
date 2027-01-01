import { adjustmentForecasts } from './broadcast-preview.js';
import { RIDER_BIKES } from './playtest-logistics.js';

const channelNames = { open: 'All riders', local: 'Nearby', priority: 'Priority' };

function blocker(row, job) {
  const { rider } = row;
  if (rider.offDuty) return 'Finished for today';
  if (!RIDER_BIKES[rider.bikeType].acceptedTypes.includes(job.type)) return 'Wrong bike for cargo';
  if (job.weightKg > rider.capacityKg) return `Max ${rider.capacityKg} kg`;
  if (!rider.radioOn || rider.phase === 'break' || rider.phase === 'coasting') return 'Recovering';
  if (row.reason === 'Two jobs already committed') return 'Two jobs already';
  if (rider.fatigue >= .9) return 'Needs a break';
  return 'Tour won’t fit';
}

function invitation(game, job, channel, current, rider) {
  const row = current.rows.find(item => item.rider.id === rider.id);
  const name = rider.name;
  // Invitations only change appeal. Never suggest one to fix a route constraint.
  if (!row.eligible) return { name, outcome: blocker(row, job) };
  const invited = job.preferredRiderId === rider.id;
  const estimate = invited ? current : game.broadcastForecast({ ...job, preferredRiderId: rider.id }, channel);
  const result = estimate.rows.find(item => item.rider.id === rider.id);
  if (result.competingJob) return { name, outcome: `${result.competingJob.toUpperCase()} first` };
  if (!estimate.rider) return { name, outcome: 'Still unlikely' };
  const same = estimate.rider.id === current.rider?.id;
  const lead = estimate.rows.find(item => item.rider.id === estimate.rider.id);
  const buffer = Math.max(0, Math.ceil(lead.margin));
  const outcome = `${same ? 'Still ' : ''}${lead.rider.name} +${Math.floor(buffer / 60)}:${String(buffer % 60).padStart(2, '0')}`;
  return { name, outcome, recoveryMargin: !current.rider && lead.rider.id === rider.id ? buffer : null };
}

function fallback(current, job) {
  const rival = current.rows.find(row => row.eligible && row.competingJob);
  if (rival) return `${rival.rider.name} prefers ${rival.competingJob.toUpperCase()}. Check again after that call.`;
  if (current.rows.some(row => row.eligible)) return 'Low interest. Save the slot for another job.';
  const capable = current.rows.filter(({ rider }) => rider.capacityKg >= job.weightKg &&
    RIDER_BIKES[rider.bikeType].acceptedTypes.includes(job.type));
  if (capable.length === 1) {
    const row = capable[0];
    return `Only ${row.rider.name} can carry this. ${blocker(row, job)}. Try another job.`;
  }
  if (capable.length && capable.every(({ rider }) => rider.offDuty || !rider.radioOn)) {
    return 'Suitable riders are off the radio. Check the team before calling.';
  }
  return 'No tour fits. Save the slot and check again after a drop-off.';
}

// Evaluate the exact terms of one offer at the current tick. The closed
// panel takes the fast path when a rider already looks likely.
export function offerInsight(game, job, signals, channel, extension, expanded = false) {
  const current = signals?.[channel];
  const empty = { advice: '', invitations: [], changes: null };
  if (!game.logistics || job?.status !== 'waiting' || !current || game.gameOver) return empty;
  if (current.rider && !expanded) return empty;
  const alternative = Object.keys(channelNames).find(key => key !== channel && signals[key]?.available && signals[key].rider);
  const switchAdvice = alternative && `${channelNames[alternative]} could reach ${signals[alternative].rider.name} · ${alternative === 'priority' ? '2 slots' : '1 slot'}.`;
  if (!current.available) {
    return { ...empty, advice: switchAdvice || 'No radio space. Wait for a slot or withdraw another call.' };
  }
  const invitations = game.couriers.map(rider => invitation(game, job, channel, current, rider));
  const rescue = invitations.filter(item => item.recoveryMargin != null)
    .sort((a, b) => b.recoveryMargin - a.recoveryMargin)[0];
  const changes = expanded || (!rescue && !alternative) ? adjustmentForecasts(game, job, channel, extension) : null;
  let advice = '';
  if (!current.rider) {
    if (rescue) advice = `Try inviting ${rescue.name} in Tailor offer. No extra fee.`;
    else if (alternative) advice = switchAdvice;
    else if (changes.bonus?.rider) advice = `A €5 bonus could attract ${changes.bonus.rider.name}. Paid up front.`;
    else if (changes.extension?.rider) advice = `Ask for +${Math.round(extension.seconds)}s in Tailor offer. ${changes.extension.rider.name} likely · €${job.reward} → €${extension.newReward}.`;
    else advice = fallback(current, job);
  }
  return { advice, invitations: expanded ? invitations : [], changes };
}

export function renderOfferInsight(game, job, signals, channel, extension) {
  const tip = document.querySelector('#offer-insight');
  const panel = document.querySelector('#invitation-insight');
  const expanded = document.querySelector('#offer-options').open;
  const { advice, invitations, changes } = offerInsight(game, job, signals, channel, extension, expanded);
  if (tip.textContent !== advice) tip.textContent = advice;
  tip.hidden = !advice;
  panel.hidden = !invitations.length;
  const label = `${channelNames[channel]} · likely rider if invited`;
  const key = invitations.length ? JSON.stringify([label, invitations]) : '';
  if (panel.dataset.key !== key) {
    panel.dataset.key = key;
    panel.replaceChildren();
    if (invitations.length) {
      const heading = document.createElement('strong');
      heading.textContent = label;
      const list = document.createElement('dl');
      for (const { name, outcome } of invitations) {
        const dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = name;
        dd.textContent = outcome;
        list.append(dt, dd);
      }
      panel.append(heading, list);
    }
  }
  // Inner Ring and accepted jobs have no live signals to compare.
  return changes;
}
