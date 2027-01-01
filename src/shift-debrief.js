import { earningsLabel } from './shift-postcard.js';

// Jobs retain their timestamps after the bounded radio and dispatch logs roll over.
// The final deadline includes any extension. A first call can later be withdrawn,
// so the interval after that call is not a measure of continuous airtime.
const stages = {
  'never-called': 'Never called',
  'called-unclaimed': 'No taker',
  'claimed-late': 'Missed on tour'
};
const outcomes = {
  success: 'Won', 'target-missed': 'Below target', collapse: 'Reputation lost', 'team-left': 'Team left'
};

function elapsed(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return end - start;
}

function interval(start, end) {
  const seconds = elapsed(start, end);
  if (seconds === null) return null;
  return seconds > 0 && seconds < 1 ? 'under 1s' : `${Math.round(seconds)}s`;
}

function describeJob(job, riders) {
  const id = job.id.toUpperCase();
  const rider = riders.find(r => r.id === job.courierId)?.name ?? 'A rider';
  const delay = interval(job.createdAt, job.firstCalledAt);
  const call = delay === '0s' ? 'You called immediately.' : delay ? `You first called ${delay} after the job appeared.` : '';
  const destination = job.dropoffAddress ? ` to ${job.dropoffAddress}` : '';
  const fee = Number.isFinite(job.reward) ? `€${job.reward} · ` : '';
  const kind = job.status === 'failed' ? job.failureKind : job.status;
  let title, detail, tip;
  if (kind === 'never-called') {
    const window = interval(job.createdAt, job.failedAt);
    title = `${fee}never broadcast`;
    detail = `The job${destination} expired${window ? ` after ${window}` : ''} without a call.`;
    tip = 'On retry, check the Waiting list when a radio slot opens.';
  } else if (kind === 'called-unclaimed') {
    title = `${fee}no volunteer`;
    detail = `${call} No rider accepted the job${destination} before the deadline.`.trim();
    tip = 'Check other commitments in “Compare riders” before paying a bonus.';
  } else if (kind === 'claimed-late') {
    const left = interval(job.claimedAt, job.deadlineAt);
    title = `${fee}missed on tour`;
    detail = `${call} ${rider} accepted${left ? ` with ${left} left` : ''} but ran out of time.`.trim();
    tip = 'Compare the finish buffer before broadcasting a tight job.';
  } else if (kind === 'completed') {
    const spare = interval(job.completedAt, job.deadlineAt);
    title = spare ? 'Closest finish' : 'Delivered';
    detail = `${rider} delivered${destination}${spare ? ` with ${spare} to spare` : ''}.`;
    const extra = interval(0, job.deadlineAdded);
    tip = job.extended && extra && Number.isFinite(job.feeConcession)
      ? `You traded €${job.feeConcession} of the fee for ${extra} extra.`
      : job.planMode === 'on the way' ? `${rider} took this job along an existing route.` : call;
  } else {
    title = 'Still open at shift end';
    detail = `The job${destination} was still open when the shift ended.`;
    tip = call;
  }
  return { id: job.id, kind, title: `${id} · ${title}`, detail, tip };
}

// Put the main scoring criterion near the top. Only compare within the exact
// opening, so a daily challenge never shows yesterday's score as today's best.
function compare(card, previous) {
  if (!card?.id || card.id !== previous?.id) return null;
  const net = ['Net', c => earningsLabel(c.profit)];
  const metrics = [
    ['Result', c => outcomes[c.outcome]],
    ['Stamps', c => c.stamps.filter(stamp => stamp.earned).length],
    ['Delivered', c => c.completed],
    ['Missed', c => c.failed]
  ];
  if (card.stamps[0]?.id === 'net') metrics.splice(1, 0, net);
  else metrics.push(net);
  return metrics.map(([label, value]) => [label, value(previous), value(card)]);
}

/** Project one actual job and, on retries, two independent finished results. */
export function shiftDebrief(game, card, previous) {
  const jobs = game.deliveries;
  const missed = jobs.filter(job => job.status === 'failed');
  const causes = missed.length ? Object.entries(stages).map(([kind, label]) => ({
    kind, label, count: missed.filter(job => job.failureKind === kind).length
  })) : [];
  const highestFee = missed.sort((a, b) => b.reward - a.reward)[0];
  const buffer = job => elapsed(job.completedAt, job.deadlineAt) ?? Infinity;
  const closest = jobs.filter(job => job.status === 'completed').sort((a, b) => buffer(a) - buffer(b))[0];
  const example = highestFee ?? closest ?? jobs.find(job => ['waiting', 'claimed'].includes(job.status));
  return { causes, example: example ? describeJob(example, game.couriers) : null, comparison: compare(card, previous) };
}

export function renderShiftDebrief(root, game, card, previous) {
  const { causes, example, comparison } = shiftDebrief(game, card, previous);
  const element = (tag, text) => {
    const node = root.ownerDocument.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  root.replaceChildren();
  root.hidden = !example && !comparison;
  root.setAttribute('aria-label', 'Shift debrief');
  if (example) {
    const panel = element('div');
    panel.className = 'debrief-example';
    panel.dataset.job = example.id;
    panel.dataset.kind = example.kind;
    panel.append(element('h3', example.title), element('p', example.detail));
    if (example.tip) panel.append(element('p', example.tip));
    if (causes.length) {
      const list = element('dl');
      list.className = 'debrief-causes';
      list.setAttribute('aria-label', 'Missed deadlines by stage');
      for (const { kind, label, count } of causes) {
        const group = element('div');
        group.dataset.kind = kind;
        group.append(element('dt', label), element('dd', count));
        list.append(group);
      }
      panel.append(list);
    }
    root.append(panel);
  }
  if (comparison) {
    const table = element('table');
    table.className = 'debrief-comparison';
    const row = table.createTHead().insertRow();
    for (const label of ['Same shift', 'Previous best', 'This run']) {
      const heading = element('th', label);
      heading.scope = 'col';
      row.append(heading);
    }
    const body = table.createTBody();
    for (const [label, prior, current] of comparison) {
      const heading = element('th', label);
      heading.scope = 'row';
      body.insertRow().append(heading, element('td', prior), element('td', current));
    }
    root.append(table);
  }
}
