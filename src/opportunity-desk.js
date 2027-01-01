import { tipState } from './client-tips.js';
import { netEarnings } from './dispatch-puzzles.js';
import { earningsLabel } from './shift-postcard.js';

const $ = selector => document.querySelector(selector);
const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const seconds = value => Math.max(0, Math.ceil(value)) + 's';
const labels = { single:'Solo', out:'Outbound', back:'Return', early:'Now', late:'Next' };
const states = { completed:'Delivered', claimed:'Riding', passed:'Passed', failed:'Missed' };

export function setupOpportunities(game) {
  $('#special-board').hidden = $('#special-recap').hidden = true;
  $('#tip-help').hidden = !game.clientTips;
  $('#special-help').hidden = !game.opportunities;
  $('#advanced-objective').hidden = !game.advanced;
  $('#shift-objective').hidden = Boolean(game.puzzle || game.advanced);
  if (game.advanced) {
    put($('#cash-label'), 'BUDGET');
    put($('#advanced-objective'), game.advanced.brief + ' Earn €' + game.advanced.goal +
      ' net with reputation left. Gold at €' + game.advanced.gold + '. The initial €10 is separate. Bonuses come out of your net immediately.');
  }
  $('#special-choices').replaceChildren();
}

export function tipFor(game, run) {
  if (game.mode === 'training') return 'Try the trip out. The return pickup is at the same stop.';
  if (run.kind === 'freight') {
    const [early,late] = run.jobs;
    if (early.weightKg <= 12 && late.weightKg > 12) return 'Can a city bike take the first load and leave the bigger bike free?';
    return early.weightKg > 12 ? 'Only Brian can carry these. Save him for the next load?' : 'Compare both loads before calling.';
  }
  if (run.kind === 'windows') return 'Check opening times. A bike waiting at a door still carries its load.';
  return 'Compare the solo fee with both legs of the round trip.';
}

function describeOffer(spec, job, now) {
  if (spec.closed) return 'Other route booked';
  if (!job) return `In ${seconds(spec.at - now)} · ${spec.weightKg} kg`;
  if (states[job.status]) return states[job.status];
  if (job.called) return 'On air';
  if (job.deliverAfter > now) return spec.weightKg + ' kg · Opens in ' + seconds(job.deliverAfter - now);
  return spec.weightKg + ' kg · ' + seconds(job.deadlineAt - now) + ' left';
}

// Keep focus and hit targets in place as the countdown changes. No
// predictions or mutations here. The labels follow the actual offer terms.
export function renderOpportunities(game, select) {
  if (!game.opportunities) return;
  const board = $('#special-board'), list = $('#special-choices');
  const run = game.opportunities.at(-1), advanced = game.advanced;
  const live = run?.jobs.some(spec => {
    if (spec.closed) return false;
    const job = game.deliveryById(spec.jobId);
    return !job || job.status === 'waiting' || (run.tip && job.status === 'claimed');
  });
  const next = game.schedule[0];
  const preview = next && (advanced || (game.mode !== 'training' && next.at - game.elapsed <= 15));
  board.hidden = !live && !preview;
  if (board.hidden) return;
  const title = live ? run.name : advanced?.name ?? 'Special offers';
  const tipProgress = game.clientTips && !advanced
    ? ' · Tips ' + Math.min(2, game.deliveries.filter(j => j.clientTip).length) + '/2' : '';
  const tag = live ? (advanced ? 'Optional · ' + advanced.name : 'Optional') : advanced ? 'Gold €' + advanced.gold : 'Coming up';
  put($('#special-title'), title);
  put($('#special-tag'), tag + tipProgress);
  $('#special-tip').hidden = !live || !run.jobs.some(spec =>
    !spec.closed && (!spec.jobId || game.deliveryById(spec.jobId).status === 'waiting'));
  const condition = $('#tip-condition');
  condition.hidden = !live || !run.tip;
  if (!condition.hidden) {
    put(condition, tipLine(game, run));
    condition.dataset.state = tipState(game, run);
  }
  if (!live) {
    list.replaceChildren();
    $('#special-summary').hidden = false;
    put($('#special-summary'), (advanced && !run ? advanced.brief + ' ' : '') +
      (next.deferred ? 'Waiting for room on a route.' : 'Next offer in ' + seconds(next.at - game.elapsed) + '.'));
    return;
  }
  const summary = $('#special-summary');
  summary.hidden = Boolean(run.tip && (run.kind === 'freight' || run.booked));
  if (!summary.hidden) put(summary, run.tip ? 'Solo or round trip. First rider to accept locks the route.' : tipFor(game, run));
  run.jobs.forEach((spec, i) => {
    const job = game.deliveryById(spec.jobId);
    let button = list.children[i];
    if (!button) {
      button = document.createElement('button');
      button.innerHTML = '<strong></strong><b></b><small></small>';
      button.addEventListener('click', () => select(button.dataset.job));
      list.append(button);
    }
    const label = (job ? job.id.toUpperCase() + ' · ' : '') + labels[spec.leg];
    const value = spec.closed ? '—' : '€' + (job?.reward ?? spec.fee);
    const rider = game.courierById(job?.courierId);
    const detail = describeOffer(spec, job, game.elapsed) + (rider ? ' · ' + rider.name : '');
    button.dataset.leg = spec.leg;
    button.dataset.job = job?.id ?? '';
    button.disabled = !job || ['completed','passed','failed'].includes(job.status);
    button.setAttribute('aria-pressed',String(Boolean(job && game.selectedDeliveryId === job.id)));
    button.setAttribute('aria-label', [label, spec.story.title, value, detail].join(' · '));
    put(button.children[0], label);
    put(button.children[1], value);
    put(button.children[2], detail);
  });
  while (list.children.length > run.jobs.length) list.lastChild.remove();
}

export function reviewOpportunities(game, rewind) {
  const profile = game.advanced;
  if (profile) {
    const net = netEarnings(game), won = game.outcome === 'success', gold = net >= profile.gold;
    put($('#result-label'), profile.name + ' · ' + game.seed);
    if (won || game.outcome === 'target-missed')
      put($('#result-title'), won ? (gold ? 'Gold shift!' : 'Net goal reached') : `€${profile.goal - net} short`);
    const detail = !won ? game.outcome === 'team-left' ? 'The whole crew signed off.' :
      game.outcome === 'collapse' ? 'Reputation reached zero.' : profile.hint :
      gold ? 'You beat the gold target of €' + profile.gold + '.' : 'Gold is €' + profile.gold + '.';
    const result = won ? 'Goal reached. ' : game.outcome === 'target-missed' ? `€${profile.goal - net} short. ` : '';
    put($('#result-description'), `${result}${earningsLabel(net)} net against a €${profile.goal} goal. ${detail}`);
  }
  const runs = game.opportunities;
  if (!runs?.length) return;
  const rows = runs.map(run => {
    const jobs = run.jobs.map(spec => game.deliveryById(spec.jobId)).filter(Boolean);
    const finished = jobs.filter(job => job.status === 'completed');
    const net = finished.reduce((sum,j) => sum + j.reward + (j.clientTip ?? 0), 0) - jobs.reduce((sum,j) => sum + j.bonusPaid, 0);
    const row = document.createElement('li');
    const info = document.createElement('span'), story = document.createElement('strong');
    const outcome = finished.map(j => labels[j.leg] + ' €' + j.reward).join(' + ');
    story.textContent = run.name + ' · ' + earningsLabel(net) + ' net';
    const link = ['out','back'].every(leg => finished.some(j => j.leg === leg));
    const label = link ? 'Round trip · ' + outcome : outcome || 'No special deliveries';
    info.append(story, document.createTextNode(label));
    if (run.tip) {
      const line = document.createElement('small');
      line.textContent = tipLine(game, run);
      line.dataset.state = tipState(game, run);
      info.append(line);
    }
    const button = document.createElement('button');
    button.dataset.rewindRun = run.id;
    button.setAttribute('aria-label', 'Rewind to ' + run.name);
    button.textContent = '↶ Rewind';
    button.addEventListener('click', () => rewind(run.id));
    row.append(info, button);
    return row;
  });
  $('#special-recap ul').replaceChildren(...rows);
  $('#special-recap').hidden = false;
}

function feesLine(game, run) {
  return run.jobs.filter(spec => !spec.closed).map(spec => {
    const job = game.deliveryById(spec.jobId);
    const when = !job ? ' in ' + seconds(spec.at - game.elapsed) : '';
    const fee = ['passed', 'failed'].includes(job?.status) ? states[job.status] : '€' + (job?.reward ?? spec.fee);
    return labels[spec.leg] + ' ' + fee + when;
  }).join(' · ');
}

export function tipLine(game, run, focus, forecast) {
  const { tip } = run;
  const state = tipState(game, run);
  const title = { express:'Express', soloist:'One rider', team:'Two riders' }[tip.kind];
  const amount = '€' + tip.amount;
  if (state === 'declined') return run.booked === 'solo' ? 'Solo booked · base fee' : 'Round trip booked · base fees';
  if (state === 'paid') return title + ' · +' + amount + ' tip earned';
  if (state !== 'open' || game.gameOver) {
    const reason = state === 'mismatch' ? (tip.kind === 'team' ? 'Same rider took both' : 'Different riders took the jobs')
      : state === 'expired' ? 'Express time ran out' : 'Request incomplete';
    return reason + ' · ' + amount + ' tip missed';
  }
  const offer = '+' + amount + ' tip · ';
  if (tip.kind === 'express') {
    const left = tip.by - game.elapsed;
    const leg = { early:'first load', late:'second load', single:'Solo' }[tip.legs[0]];
    const goal = 'Deliver ' + leg + ' within ' + seconds(left);
    if (focus?.leg !== tip.legs[0] || !forecast?.rider) return offer + goal;
    const lead = forecast.rows.find(row => row.rider === forecast.rider);
    if (!Number.isFinite(lead?.finishIn)) return offer + goal;
    return offer + goal + (lead.finishIn > left ? ' · Likely too late' :
      lead.finishIn + 2 >= left ? ' · Tight' : ' · Looks possible');
  }
  const jobs = run.jobs.filter(s => tip.legs.includes(s.leg)).map(s => game.deliveryById(s.jobId));
  const owner = jobs.find(j => j?.courierId);
  const rider = game.courierById(owner?.courierId);
  const same = tip.kind === 'soloist';
  const ask = same ? 'One rider for both legs' : 'Two riders, one leg each';
  if (!rider || jobs.every(j => j?.courierId)) return offer + ask;
  const other = jobs.find(j => !j?.courierId);
  const nextLeg = tip.legs.find(leg => leg !== owner.leg);
  const next = { early:'first load', late:'second load' }[nextLeg] ?? labels[nextLeg];
  const detail = same ? rider.name + ' needs ' + next : 'Use a different rider for ' + next + ' (' + rider.name + ' took the other leg)';
  if (!other || other !== focus || !forecast?.rider) return offer + detail;
  return offer + detail + ((forecast.rider === rider) === same ? ' · Looks possible' : ' · Try an invitation');
}

// A mobile preview can be several screens away from the Jobs board. Keep the
// competing fares and the real claim in reach, without changing the draft.
export function renderOfferComparison(game, job, forecast, arrivalId) {
  const notice = $('#arrival-notice');
  const pending = forecast && game.paused && game.deliveryById(arrivalId);
  const arrival = pending?.status === 'waiting' && pending.createdAt === game.elapsed ? pending : null;
  notice.hidden = !arrival;
  if (arrival) {
    notice.dataset.job = arrival.id;
    put(notice, 'Paused · ' + arrival.id.toUpperCase() + ' ' + labels[arrival.leg] + ' €' + arrival.reward + ' arrived · Inspect ↗');
  }
  const offer = $('#offer-comparison'), preview = $('#preview-comparison');
  const run = job?.specialRun && game.opportunities[job.specialRun - 1];
  offer.hidden = !run || !['claimed', 'waiting'].includes(job.status);
  preview.hidden = !run || !forecast;
  if (offer.hidden) return;
  offer.dataset.onBoard = String(run === game.opportunities.at(-1) && !$('#special-board').hidden);
  const choice = run.tip && !run.booked && run.kind !== 'freight';
  const terms = run.tip ? tipLine(game, run, job, forecast) : '';
  const fees = feesLine(game, run);
  const closes = job.leg === 'single' ? 'Closes the round trip' : 'Closes Solo';
  const warning = choice ? (forecast ? closes : 'First acceptance locks the route') : '';
  for (const button of [offer, preview]) {
    if (button.hidden) continue;
    button.dataset.job = job.id;
    if (!button.firstElementChild)
      button.innerHTML = '<strong></strong><span></span><b></b><small></small>';
    const [title, fares, tip, detail] = button.children;
    put(title, job.id.toUpperCase() + ' · ' + run.name);
    put(fares, fees);
    put(tip, terms);
    put(detail, warning);
  }
}
