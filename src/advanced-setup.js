import { ADVANCED_SHIFTS } from './advanced-shifts.js';
import { dailyChallenge } from './daily-shift.js';
import { earningsLabel } from './shift-postcard.js';

const $ = selector => document.querySelector(selector);
const icons = {
  returns: '<path d="M7 25v-3a10 10 0 0 1 10-10h22l-5-5m5 5-5 5m15 14v3a10 10 0 0 1-10 10H17l5 5m-5-5 5-5"/><rect x="17" y="21" width="22" height="14" rx="1"/><path d="M25 21v6h6v-6"/>',
  freight: '<circle cx="28" cy="12" r="6"/><path d="M8 46l6-28h28l6 28zM22 30v8m-4-4 4 4 4-4m8-4v8m-4-4 4 4 4-4"/>',
  windows: '<circle cx="28" cy="28" r="20"/><path d="M28 8v4m20 16h-4M28 48v-4M8 28h4m16-10v10l8 5"/>'
};

function bestFor(shift, album) {
  const best = album.find(card =>
    ['city', 'mode', 'ruleset', 'district', 'seed'].every(key => card[key] === shift[key]));
  return best ? ' · Best ' + earningsLabel(best.profit) + (best.outcome === 'success' ? ' ✓' : '') : '';
}

function openBook(album, start) {
  const book = $('#advanced-book');
  book.innerHTML = `
    <span class="eyebrow">SEND IT · 5 MINUTES EACH</span>
    <h2 id="advanced-title">Advanced shifts</h2>
    <p>Mix regular jobs with special offers. Earn fees and customer tips. Rider bonuses cost you money. Your €10 starting budget is separate.</p>
    <div id="advanced-choices"></div>
    <button id="close-advanced" class="text-button">Back to shifts</button>`;
  for (const shift of ADVANCED_SHIFTS) {
    const button = document.createElement('button');
    button.className = 'puzzle-ticket';
    button.dataset.advanced = shift.id;
    button.innerHTML = `<svg viewBox="0 0 56 56" aria-hidden="true">${icons[shift.id]}</svg>
      <span><small></small><strong></strong><span></span><b></b></span><i aria-hidden="true">→</i>`;
    button.querySelector('small').textContent = shift.area;
    button.querySelector('strong').textContent = shift.name;
    button.querySelector('span span').textContent = shift.brief;
    button.querySelector('b').textContent = `Goal €${shift.goal} · Gold €${shift.gold}` + bestFor(shift, album);
    button.onclick = () => start(shift);
    $('#advanced-choices').append(button);
  }
  $('#close-advanced').onclick = () => book.close();
  book.showModal();
}

// The menu refreshes at midnight. Keep its actual buttons in place so a
// keyboard player can finish navigating even when a new day rolls over.
export function renderAdvancedSetup(regions, album, start, now = new Date()) {
  const setup = $('#advanced-setup');
  if (!setup.firstElementChild) {
    setup.innerHTML = `<button id="daily-challenge" hidden>
      <small>Daily challenge <span class="daily-when">5 min</span></small>
      <strong></strong><span class="challenge-area"></span><span class="daily-best"></span>
    </button>
    <button id="open-advanced" aria-haspopup="dialog">
      <span>Advanced shifts</span><small>3 × 5 min</small><span aria-hidden="true">↗</span>
    </button>`;
  }
  setup.hidden = false;
  $('#open-advanced').onclick = () => openBook(album, start);
  const button = $('#daily-challenge');
  try {
    const daily = dailyChallenge(regions, now);
    button.hidden = !daily;
    if (!daily) return;
    button.querySelector('strong').textContent = daily.name;
    button.querySelector('.challenge-area').textContent = daily.area;
    button.querySelector('.daily-best').textContent = `Goal €${daily.goal} net` + bestFor(daily, album);
    button.title = daily.date + ' · ' + daily.brief;
    button.onclick = () => start(daily);
  } catch (error) {
    // Missing time zone data must leave fixed shifts playable.
    button.hidden = true;
    console.warn('Daily challenge unavailable', error);
  }
}
