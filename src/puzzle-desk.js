import { decisionIndex } from './puzzle-rewind.js';
import { PUZZLES, PUZZLE_RULESET, nextParcel, netEarnings } from './dispatch-puzzles.js';

const $ = selector => document.querySelector(selector);
const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };

// Small single-ink illustrations for the printed tickets.
const emblems = [
  '<path d="M37 9a17 17 0 1 0 10 29A18 18 0 0 1 37 9ZM42 9v10m-5-5h10M17 37v6m-3-3h6"/>',
  '<rect x="14" y="6" width="28" height="44" rx="3"/><circle cx="28" cy="33" r="10"/><circle cx="28" cy="33" r="3"/><circle cx="28" cy="15" r="4"/><path d="M7 25q-4 8 0 16m42-16q4 8 0 16"/>',
  '<path d="M10 26v20h36V26M6 20l5-10h34l5 10v2a5.5 5.5 0 0 1-11 0 5.5 5.5 0 0 1-11 0 5.5 5.5 0 0 1-11 0 5.5 5.5 0 0 1-11 0ZM17 21l2-11m9 11V10m11 11-2-11M9 38h38M16 38v-4h10v4m4 0v-4h10v4"/>'
];

export function openPuzzleBook(collection, start) {
  const tiles = PUZZLES.map((p, index) => {
    const best = collection.find(c => c.ruleset === PUZZLE_RULESET && c.seed === p.seed);
    const button = document.createElement('button');
    button.className = 'puzzle-ticket';
    button.dataset.puzzle = p.id;
    button.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true">${emblems[index]}</svg>
      <span><small></small><strong></strong><span></span><b></b></span><i aria-hidden="true">↗︎</i>`;
    put(button.querySelector('small'), `0${index + 1}  /  ${p.area}  ·  ${['Easy','Medium','Hard'][index]}`);
    put(button.querySelector('strong'), p.name);
    put(button.querySelector('span span'), p.brief);
    put(button.querySelector('b'), `Goal €${p.goal}  ·  Gold €${p.gold}` + (best ? `  ·  Best €${best.profit}${best.outcome === 'success' ? ' ✓' : ''}` : ''));
    button.addEventListener('click', () => start(p));
    return button;
  });
  $('#puzzle-choices').replaceChildren(...tiles);
  $('#puzzle-book').showModal();
}

export function setupPuzzle(game) {
  const p = game.puzzle;
  $('#puzzle-strip').hidden = $('#puzzle-objective').hidden = !p;
  $('#shift-objective').hidden = $('#shift-events-help').hidden = Boolean(p);
  $('#puzzle-recap').hidden = !p;
  put($('#work-title'), p?.name ?? 'Jobs');
  put($('#cash-label'), p ? 'BUDGET' : 'CASH');
  if (!p) return;
  put($('#puzzle-hint'), p.hint);
  put($('#puzzle-brief'), p.brief);
}

export function renderPuzzle(game) {
  const next = nextParcel(game);
  const net = netEarnings(game);
  put($('#delivery-target'), `€${net} / €${game.puzzle.goal} net`);
  put($('#puzzle-coming'), next
    ? `Pause in ${Math.ceil(next.at - game.elapsed)}s · ${next.story.title} · ${next.weightKg} kg · €${next.fee}`
    : `All ${game.puzzle.jobs.length} offers in · Gold €${game.puzzle.gold}`);
}

export function reviewPuzzle(game, review, rewind) {
  const p = game.puzzle, solved = review.outcome === 'success', gold = review.profit >= p.gold;
  put($('#result-label'), p.area + ' · ' + p.name);
  put($('#result-title'), solved ? 'Puzzle solved' : 'Try a different route');
  const label = gold ? 'Gold!' : solved ? 'Solved!' : `€${p.goal - review.profit} short.`;
  put($('#result-description'), `${label} €${review.profit} net against a €${p.goal} goal. ${solved ? p.ending : p.hint}`);
  const rows = game.deliveries.map(job => {
    const row = document.createElement('li');
    const who = game.courierById(job.courierId)?.name;
    const amount = job.status === 'completed' ? job.reward : 0;
    const detail = job.status === 'completed' ? who : job.status === 'passed' ? 'Passed' : 'Missed';
    const value = document.createElement('b');
    value.textContent = '€' + (amount - job.bonusPaid);
    const label = document.createElement('span');
    label.textContent = job.story.title + ' · ' + detail;
    row.append(label, value);
    if (decisionIndex(game,job.id) >= 0) {
      const button = document.createElement('button');
      button.dataset.rewind = job.id;
      button.textContent = '↶ Rewind';
      button.setAttribute('aria-label','Rewind to before offering ' + job.story.title);
      button.addEventListener('click',()=>rewind(job.id));
      row.append(button);
    }
    return row;
  });
  $('#puzzle-recap ul').replaceChildren(...rows);
  const any = rows.some(row => row.querySelector('button'));
  $('#puzzle-recap p').hidden = !any;
  put($('#puzzle-recap h3'), any ? 'Try another plan' : 'Offers passed');
  const next = PUZZLES[PUZZLES.indexOf(p) + 1];
  $('#next-puzzle').hidden = !next || !solved;
  if (next) put($('#next-puzzle'), 'Next · ' + next.name + ' ↗');
}
