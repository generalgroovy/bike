import { netEarnings } from './dispatch-puzzles.js';
import { earningsLabel } from './shift-postcard.js';

const $ = selector => document.querySelector(selector);
const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const seconds = value => Math.max(0, Math.ceil(value)) + 's';
const labels = { single:'Solo', out:'Outbound', back:'Return', early:'Now', late:'Next' };
const states = { completed:'Delivered', claimed:'Riding', passed:'Passed', failed:'Missed' };

export function setupOpportunities(game) {
  $('#special-board').hidden = $('#special-recap').hidden = true;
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
  const live = run?.jobs.some(spec => !spec.jobId || game.deliveryById(spec.jobId).status === 'waiting');
  const next = game.schedule[0];
  const preview = next && (advanced || (game.mode !== 'training' && next.at - game.elapsed <= 15));
  board.hidden = !live && !preview;
  if (board.hidden) return;
  const title = live ? run.name : advanced?.name ?? 'Special offers';
  const tag = live ? (advanced ? 'Optional · ' + advanced.name : 'Optional') : advanced ? 'Gold €' + advanced.gold : 'Coming up';
  put($('#special-title'), title);
  put($('#special-tag'), tag);
  $('#special-tip').hidden = !live;
  if (!live) {
    list.replaceChildren();
    put($('#special-summary'), (advanced && !run ? advanced.brief + ' ' : '') +
      (next.deferred ? 'Waiting for room on a route.' : 'Next offer in ' + seconds(next.at - game.elapsed) + '.'));
    return;
  }
  put($('#special-summary'), tipFor(game, run));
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
    const value = '€' + (job?.reward ?? spec.fee);
    const detail = describeOffer(spec, job, game.elapsed);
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
    const net = finished.reduce((sum,j) => sum + j.reward, 0) - jobs.reduce((sum,j) => sum + j.bonusPaid, 0);
    const row = document.createElement('li');
    const info = document.createElement('span'), story = document.createElement('strong');
    const outcome = finished.map(j => labels[j.leg] + ' €' + j.reward).join(' + ');
    story.textContent = run.name + ' · ' + earningsLabel(net) + ' net';
    const link = ['out','back'].every(leg => finished.some(j => j.leg === leg));
    const label = link ? 'Round trip · ' + outcome : outcome || 'No special deliveries';
    info.append(story, document.createTextNode(label));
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
