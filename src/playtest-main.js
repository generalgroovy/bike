import { createUpgradeDesk } from './upgrade-desk.js';
import { renderMobileOfferCue, revealMobilePreview, mobileOfferTop } from './mobile-offers.js';
import { renderOfferInsight } from './offer-insight.js';
import { setupOpportunities, renderOpportunities, reviewOpportunities, renderOfferComparison } from './opportunity-desk.js';
import { earningsLabel } from './shift-postcard.js';
import { rewindPuzzle, rewindRun } from './puzzle-rewind.js';
import { PUZZLES, PUZZLE_RULESET, puzzleBySeed, netEarnings } from './dispatch-puzzles.js';
import { openPuzzleBook, setupPuzzle, renderPuzzle, reviewPuzzle } from './puzzle-desk.js';
import { nextUnsent, canAdvance, advanceToEvent } from './desk-advance.js';
import { BerlinPlaytest, CARGO_FAMILIES, FIXED_STEP, SHIFT_MODES, FULL_CITY_RULESET, FULL_CITY_RULESETS, GEOGRAPHIC_RULESET, replayRun } from './game-berlin-playtest.js';
import { parcelStory } from './parcel-stories.js';
import { Renderer } from './render.js';
import { createSeed } from './rng.js';
import { createCargoIconElement } from './cargo-icons.js';
import { DeskScore } from './playtest-score.js';
import { CHANNEL_EFFECTS, decisionBrief } from './playtest-decisions.js';
import { loadInnerRing, loadBerlinCity } from './inner-ring-city.js';
import { timingAdvice } from './playtest-advice.js';
import { deskState, jobState } from './desk-state.js';
import { bikeVisual, createBikeIconElement } from './bike-display.js';
import { forecastBroadcast, previewKey, forecastLabel } from './broadcast-preview.js';
import { deskFocus } from './desk-focus.js';
import { RadioDesk } from './radio-desk.js';
import { renderRiderCards } from './rider-cards.js';
import { PostcardDesk, renderSetupStamps } from './postcard-desk.js';
import { ADVANCED_SHIFTS, advancedByRuleset } from './advanced-shifts.js';
import { renderAdvancedSetup } from './advanced-setup.js';
import { renderDailyShift, dailyChallenge } from './daily-shift.js';
import { ShiftStorage, restoreSelection } from './shift-storage.js';
import { firstShiftCoach } from './first-shift-coach.js';

const $ = selector => document.querySelector(selector);
const canvas = $('#game-canvas');
const cards = new Map(), riderCards = new Map();
const estimates = new Map(), feasibility = new Map();
const audio = new DeskScore();
const radioDesk = new RadioDesk();
const time = seconds => { const n = Math.max(0, Math.ceil(seconds)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
const text = (selector, value) => { const el = $(selector), next = String(value); if (el.textContent !== next) el.textContent = next; };
const dialogs = ['#intro', '#advanced-book', '#puzzle-book', '#help-dialog', '#sound-dialog', '#radio-log-dialog', '#rider-wellbeing-dialog', '#upgrade-dialog', '#review-dialog', '#postcard-dialog'];
const upgrades = createUpgradeDesk({ choose: id => act({ type: 'upgrade', id }), onOpen: () => audio.cancel(), render });
let radioWasPaused=true;
let wellbeingWasPaused=true, wellbeingRiderId=null;
let game, renderer, city, lastTime = performance.now(), accumulator = 0, lastUI = 0, lastLog = null;
let liveFrom = -Infinity;
let sound = false, faulted = false, helpWasPaused = true, soundWasPaused=true, pointer = null, receiptUntil=0;
let saves, daily, dailyMinute, saveEnabled=false;
let broadcastDraft=null, inspectedRiderId=null, queueFilter='all', preparingFresh=false;
const touches=new Map();let pinchDistance=0;
const postcards=new PostcardDesk({onCue:()=>{if(sound&&!document.hidden)audio.cue('stamp');},onOpen:()=>audio.cancel(),onClose:()=>{accumulator=0;lastTime=performance.now();}});
let coachPrompt=null;
audio.enabled = false;
for(const control of document.querySelectorAll('button,select')) if(control.id!=='reload') control.disabled=true;

function begin(mode, seed = createSeed(), startRegion=$('#start-region').value, restored=null, ruleset=undefined) {
  dialogs.forEach(id => { if ($(id).open) $(id).close(); });
  renderer?.dispose();
  audio.cancel();receiptUntil=0;$('#delivery-receipt').hidden=true;
  game = restored ?? new BerlinPlaytest({ seed, mode, city, startRegion, ruleset });
  performance.mark('send-it:game-created');
  preparingFresh=false;
  postcards.reset(game);
  setupPuzzle(game);
  setupOpportunities(game);
  $('#next-puzzle').hidden=true;
  $('#puzzle-strip details').open=false;
  $('#open-puzzles').hidden=!game.fullCity;
  text('#advance-status','');
  radioDesk.reset();
  broadcastDraft=null;inspectedRiderId=null;queueFilter='all';$('#rider-comparison').hidden=true;
  $('#rider-preference-field').hidden=!game.logistics;
  $('#preference-effect').hidden=!game.logistics;
  $('#parcel-requirements').hidden=!game.logistics;
  $('#logistics-help').hidden=$('#preview-help').hidden=!game.logistics;
  $('#wellbeing-help').hidden=!game.wellbeing;
  wellbeingRiderId=null;
  $('#preferred-rider').replaceChildren(new Option('No preference', ''), ...game.couriers.map(c=>new Option(`${c.name} · ${bikeVisual(c).label}`,c.id)));
  if (!restored) game.selectedDeliveryId = game.activeDeliveries()[0]?.id ?? null;
  $('#shift-length').value = mode;
  $('#prepare-shift').dataset.start = mode;
  if (game.fullCity) $('#start-region').value = game.startRegion;
  updateSetupBrief();
  renderer = new Renderer(canvas, game, { nativeMap: false, minimumMapBand: 'district' });
  $('#region-view').value = '';
  cards.clear(); riderCards.clear();
  estimates.clear();
  $('#coach-panel').open = true;
  $('#offer-options').open = false;
  $('#decision-details').open = false;
  $('#forecast-route').open = false;
  $('#accepted-tour').open = false;
  $('#rider-outlook').replaceChildren();
  $('#work-list').replaceChildren(); $('#team-list').replaceChildren();
  $('.work-panel').scrollTop=0;$('.details-panel').scrollTop=0;
  lastLog = restored?game.dispatchLog.at(-1)??null:null;accumulator = 0; lastTime = performance.now(); faulted = false;
  $('#client-negotiation').hidden=!game.refined;$('#refined-help').hidden=!game.refined;
  const url = new URL(location.href);
  // Resolve short links once. Reloading after midnight retains the same desk.
  url.searchParams.delete('advanced');
  url.searchParams.delete('daily');
  url.searchParams.set('seed', seed); url.searchParams.set('mode', mode);
  url.searchParams.set('city',game.fullCity?'berlin':'inner-ring');
  url.searchParams.set('ruleset',game.ruleset);
  if(game.puzzle)url.searchParams.set('puzzle',game.puzzle.id);else url.searchParams.delete('puzzle');
  if(game.fullCity)url.searchParams.set('district',game.startRegion);else url.searchParams.delete('district');
  history.replaceState({}, '', url);
  if (restored && game.selectedDeliveryId) focusContract(game.deliveryById(game.selectedDeliveryId));
  else if (mode === 'training') focusContract(game.deliveries[0]);
  else if(game.fullCity&&game.startRegion!=='citywide') {
    const region=city.regions.find(r=>r.id===game.startRegion);renderer.focusBounds(region.bounds);$('#region-view').value=region.id;renderer.focusRegionId=region.id;
  }
  render(true);
  renderer.draw(true);
}

const saveMessages = {
  saved: 'Saved on this device · resume after reloading.',
  finished: 'Shift complete · download the record in review.',
  empty: 'Change an offer, broadcast or start time to save.',
  preserved: 'Previous shift kept until you change an offer, broadcast or start time.',
  conflict: 'Another tab changed the save. This desk is unsaved. Reload to use the newer save.',
  unavailable: 'Saving unavailable in this browser. Keep this desk open to continue.'
};

function saveShift(periodic = false) {
  if (!game || !saveEnabled) return;
  const result = saves.save(game, performance.now(), periodic);
  if (!result) return;
  text('#save-state', saveMessages[result]);
  const warning = result === 'conflict' || result === 'unavailable';
  $('#save-warning').hidden = !warning;
  if (warning) text('#save-warning', saveMessages[result]);
}

function checkSavedShift() {
  saves = new ShiftStorage(city.metadata.id);
  const state = saves.load();
  if (state === 'ready') {
    const record = saves.record;
    const region = city.regions.find(item => item.id === record.startRegion)?.name;
    const location = game.fullCity ? region ?? 'Across Berlin' : 'Inner Ring';
    const progress = record.ticks === 0 ? 'Offers prepared' : (Number.isInteger(record.review?.completed)
      ? record.review.completed + ' delivered' : 'In progress');
    $('#resume-saved').hidden = false;
    text('#resume-saved', 'Resume saved shift · ' + location);
    text('#resume-summary', progress + ' · ' + (record.ruleset === PUZZLE_RULESET ? 'Puzzle · 1 min' : advancedByRuleset(record.ruleset) ? advancedByRuleset(record.ruleset).name + ' · 5 min' : record.mode === 'training' ? '3 min' : '9 min') + ' · paused');
    $('#resume-summary').hidden = false;
  } else if (state === 'invalid' || state === 'unavailable') {
    $('#resume-note').hidden = false;
    text('#resume-note', state === 'invalid' ? 'The saved shift could not be read. You can still start a new one.' : saveMessages.unavailable);
  }
}

function act(action) {
  if (!game) return false;
  const changed = game.dispatch(action);
  if(changed)text('#advance-status','');
  if(changed && ['radio','bonus','client-call','prefer','pass'].includes(action.type))broadcastDraft=null;
  if (changed && sound) {
    audio.ensure();
    if (action.type === 'pause') {audio.cancel();audio.cue(action.paused?'pause':'start');}
  }
  render();
  if(changed)saveShift();
  return changed;
}

function soundPan(point){return point?Math.max(-.85,Math.min(.85,(renderer.worldToScreen(point.x,point.y).x/renderer.viewWidth-.5)*1.7)):0;}
function renderListening(){
  const list=audio.listened.map(t=>`${t.id.toUpperCase()} · ${t.division}`).join('  /  ');
  text('#listening-now',!sound?'Sound off':game.paused?'Listening paused':!audio.rhythms?'Task rhythms off':list?`Listening: ${list}`:'Listening for new work');
}

function newCard(d) {
  const card = document.createElement('article');
  card.className = 'job-card'; card.dataset.job = d.id;
  if (d.specialRun) card.dataset.special = 'true';
  card.style.setProperty('--cargo-color',({document:'#398a9a',fragile:'#947397',grocery:'#739455'})[d.type]);
  card.innerHTML = '<button class="job-select"><span class="job-top"><span class="job-family"></span><strong class="job-fee"></strong></span><span class="job-address"><small>P</small><span class="job-pickup"></span></span><span class="job-address"><small>D</small><span class="job-drop"></span></span><span class="job-meta"><span class="job-distance"></span><span class="job-time"></span></span><span class="job-timing"><strong></strong><span></span></span><span class="job-status"></span></button>';
  $('#work-list').append(card); cards.set(d.id, card);
  card.querySelector('.job-select').addEventListener('click', () => select(d.id));
  return card;
}

function setWithin(root, selector, value) {
  const node = root.querySelector(selector), next = String(value);
  if (node.textContent !== next) node.textContent = next;
}

function renderQueue() {
  const jobs = game.activeDeliveries(), live = new Set(jobs.map(d => d.id));
  for (const [id, card] of cards) if (!live.has(id)) { card.remove(); cards.delete(id); }
  for (const d of jobs) {
    const card = cards.get(d.id) ?? newCard(d), claimed = d.status === 'claimed';
    card.hidden=queueFilter!=='all'&&d.status!==queueFilter;
    const state = jobState(game, d);
    card.dataset.selected = String(game.selectedDeliveryId === d.id);
    card.dataset.urgent = String(d.deadlineAt - game.elapsed < 25);
    card.dataset.status = d.status; card.dataset.channel = d.channel ?? 'off';
    const story = parcelStory(game,d);
    const cargoLabel = (d.specialRun && !claimed ? 'Optional' : CARGO_FAMILIES[d.type].name) + (game.logistics ? ' · ' + d.weightKg + ' kg' : '');
    setWithin(card, '.job-family', d.id.toUpperCase() + ' · ' + cargoLabel);
    setWithin(card, '.job-fee', `€${d.reward}`);
    setWithin(card, '.job-pickup', d.pickupAddress); setWithin(card, '.job-drop', d.dropoffAddress);
    card.querySelector('.job-pickup').title=d.pickupAddress;card.querySelector('.job-drop').title=d.dropoffAddress;
    setWithin(card, '.job-distance', `${(d.plannedDistance / 100).toFixed(1)} km`);
    setWithin(card, '.job-time', `${time(d.deadlineAt - game.elapsed)} left`);
    const rider = game.courierById(d.courierId);
    const advice = estimates.get(d.id);
    const finish = claimed ? game.logistics?game.jobETA(rider,d):game.courierETA(rider) : advice?.finishIn;
    const timing = card.querySelector('.job-timing');
    timing.dataset.state = claimed ? 'riding' : advice.state;
    setWithin(timing, 'strong', claimed ? 'Finish estimate' : advice.label);
    setWithin(timing, 'span', Number.isFinite(finish) ? `~${time(finish)} to finish` : 'Check the team');
    const status = claimed ? `${rider?.name ?? 'Courier'} · ${state.label}` : d.called ? `On air · ${d.channel.toUpperCase()}` : story?.title ?? 'Ready to offer';
    setWithin(card, '.job-status', status);
    card.querySelector('.job-select').setAttribute('aria-pressed', String(game.selectedDeliveryId === d.id));
    card.querySelector('.job-select').setAttribute('aria-label', `Inspect ${d.id.toUpperCase()}: ${cargoLabel}, ${d.pickupAddress} to ${d.dropoffAddress}, €${d.reward}, ${time(d.deadlineAt-game.elapsed)} left. ${status}. ${timing.querySelector('strong').textContent}. ${timing.querySelector('span').textContent}`);
  }
  const counts={all:jobs.length,waiting:jobs.filter(d=>d.status==='waiting').length,claimed:jobs.filter(d=>d.status==='claimed').length};
  for(const button of document.querySelectorAll('[data-queue-filter]')){
    const filter=button.dataset.queueFilter;setWithin(button,'span',counts[filter]);
    button.setAttribute('aria-pressed',String(queueFilter===filter));
    button.setAttribute('aria-label',`${{all:'All current jobs',waiting:'Waiting for a rider',claimed:'Accepted by riders'}[filter]}: ${counts[filter]}`);
  }
  $('#queue-filter-empty').hidden=counts[queueFilter]>0||jobs.length===0;
  text('#queue-filter-empty',queueFilter==='waiting'?'All current jobs are with the riders.':'No rider has accepted a job yet.');
  text('#queue-summary', `${jobs.filter(d=>d.status==='waiting').length} waiting · ${jobs.filter(d=>d.status==='claimed').length} riding`);
  const focus=deskFocus(game,feasibility),focusButton=$('#desk-focus');
  const usefulFocus=focus&&(['watch','urgent'].includes(focus.tone)||['upgrade','closing'].includes(focus.id)||/^(pair|window):/.test(focus.id));
  focusButton.hidden=!usefulFocus||Boolean(game.puzzle);
  const unsent = nextUnsent(game, game.selectedDeliveryId);
  const selected = game.deliveryById(game.selectedDeliveryId);
  const skip = !broadcastDraft && canAdvance(game);
  $('#advance').hidden = !skip;
  $('#next-unsent').hidden = skip || !unsent || game.gameOver || Boolean(broadcastDraft)
    || (selected?.status === 'waiting' && !selected.called);
  if (unsent) text('#next-unsent','Next unsent · '+unsent.id.toUpperCase()+' ↗');
  const follow = $('#follow-call');
  follow.hidden = !selected?.called || Boolean(broadcastDraft) || game.gameOver || (!skip && !unsent);
  if (!follow.hidden) {
    follow.dataset.next = skip ? 'advance' : 'next-unsent';
    text('#follow-call', skip ? 'Skip to event »' : 'Next unsent · ' + unsent.id.toUpperCase() + ' ↗︎');
  }
  if(focus){
    focusButton.dataset.tone=focus.tone;focusButton.dataset.focus=focus.id;
    focusButton.dataset.job=focus.jobId??'';focusButton.dataset.rider=focus.riderId??'';focusButton.disabled=!focus.jobId&&!focus.riderId;
    text('#focus-title',focus.title);text('#focus-detail',focus.detail);
    focusButton.title=focus.detail;
    focusButton.setAttribute('aria-label',`${focus.title}. ${focus.detail}${focus.jobId?`. Inspect ${focus.jobId.toUpperCase()}`:focus.riderId?'. Inspect this rider’s patience and recovery':''}`);
  }
  $('#empty-queue').hidden = jobs.length > 0;
}

for(const button of document.querySelectorAll('[data-queue-filter]'))button.addEventListener('click',()=>{
  queueFilter=button.dataset.queueFilter;renderQueue();
});

function locateRider(rider) {
  game.selectedCourierId=rider.id;
  renderer.focusRegionId=null;
  const job=game.deliveryById(rider.deliveryId);
  if(job){game.selectedDeliveryId=job.id;if(queueFilter!=='all'&&job.status!==queueFilter)queueFilter='all';focusContract(job);}else {game.selectedDeliveryId=null;renderer.focusBounds({x1:rider.x-85,y1:rider.y-85,x2:rider.x+85,y2:rider.y+85});$('#region-view').value='route';}
  renderer.draw(true);render();
  if(innerWidth<=850)scrollDeskTarget(canvas);
}

function renderTeam() {
  renderRiderCards({game,container:$('#team-list'),cards:riderCards,onLocate:locateRider,onSelectJob:select,onWellbeing:openRiderWellbeing,time});
  for(const rider of game.couriers){
    const invitation=Array.from($('#preferred-rider').options).find(option=>option.value===rider.id);
    if(invitation){invitation.disabled=Boolean(rider.offDuty);invitation.dataset.offDuty=String(Boolean(rider.offDuty));invitation.textContent=`${rider.name} · ${rider.offDuty?'finished for today':bikeVisual(rider).label}`;}
  }
  renderRiderWellbeing();
}

function openRiderWellbeing(rider){
  if(!game.wellbeing)return;
  wellbeingWasPaused=game.paused;wellbeingRiderId=rider.id;
  act({type:'pause',paused:true});renderRiderWellbeing();$('#rider-wellbeing-dialog').showModal();
}

function renderRiderWellbeing(){
  const rider=game?.courierById(wellbeingRiderId),wellbeing=rider&&game.wellbeing?game.riderWellbeing(rider):null;
  if(!wellbeing)return;
  text('#wellbeing-rider',`${rider.name} · ${wellbeing.label}`);
  text('#wellbeing-value',`${Math.floor(wellbeing.satisfaction)} / ${wellbeing.max}`);
  $('#rider-wellbeing-dialog').dataset.wellbeing=wellbeing.band;
  text('#wellbeing-reason',wellbeing.reason);text('#wellbeing-effect',wellbeing.effect);text('#wellbeing-recovery',wellbeing.recovery);
  text('#wellbeing-timing',wellbeing.offDuty?'Finished for today. Available again in a new shift.':`Waiting without a tour: ${time(wellbeing.idleSeconds)}. ${wellbeing.lastTourAgo===null?'No tour finished yet.':`Last tour ended ${time(wellbeing.lastTourAgo)} ago.`} Patience before satisfaction falls: ${time(wellbeing.graceSeconds)}. ${wellbeing.untilDecay>0?`${time(wellbeing.untilDecay)} patience remains.`:'Patience used up.'}${Number.isFinite(wellbeing.leaveIn)?` Leaves after ${time(wellbeing.leaveIn)} more waiting.`:''}`);
}

function select(id, fromQueueKeys = false) {
  if (game.selectedDeliveryId !== id) {
    broadcastDraft=null;inspectedRiderId=null;
    $('#offer-options').open = false;
    $('#decision-details').open = false;
    $('#forecast-route').open = false;
    $('#accepted-tour').open = false;
  }
  game.selectedDeliveryId = id;
  game.selectedCourierId = null;
  const selected=game.deliveryById(id);
  if(selected&&queueFilter!=='all'&&selected.status!==queueFilter)queueFilter='all';
  render();
  const d = game.deliveryById(id);
  if (d) { focusContract(d); renderer.draw(true); }
  if (innerWidth<=850 && !fromQueueKeys) {
    scrollDeskTarget($('#contract-title'));
    $('#contract-title').focus({preventScroll:true});
  }
}

function renderSelection() {
  const d = game.deliveryById(game.selectedDeliveryId);
  if(d?.status!=='waiting'||broadcastDraft?.jobId!==d?.id)broadcastDraft=null;
  if(!broadcastDraft)renderer.setOfferPreview(null);
  const signals = d?.status === 'waiting' && game.logistics ? game.broadcastForecasts(d) : null;
  const forecast = broadcastDraft
    ? signals?.[broadcastDraft.channel] ?? forecastBroadcast(game, d, broadcastDraft.channel) : null;
  renderFirstCall(d,forecast);
  renderOfferComparison(game, d, forecast, broadcastDraft?.arrivalId);
  $('#selection-empty').hidden = Boolean(d); $('#contract-detail').hidden = !d;
  $('#find-route').hidden=!d;
  if (!d) {
    broadcastDraft=null;$('#broadcast-preview').hidden=true;
    const rider = game.courierById(game.selectedCourierId);
    text('#contract-title', rider ? rider.name : 'Choose a job');
    const wellbeing=rider&&game.wellbeing?game.riderWellbeing(rider):null;
    text('#selection-empty', rider ? `${riderCards.get(rider.id)?.querySelector('p').textContent ?? 'Listening for work'}. Endurance ${Math.round((1-rider.fatigue)*100)} / 100. ${wellbeing?`Satisfaction ${Math.floor(wellbeing.satisfaction)} / ${wellbeing.max} · ${wellbeing.label}. ${wellbeing.effect} ${wellbeing.recovery}`:rider.lastDecision}` : 'Select a job or rider on the map.');
    return;
  }
  const state = jobState(game, d), waiting = d.status === 'waiting';
  $('.job-progress').hidden=waiting||state.terminal;
  text('#contract-title', `Job ${d.id.toUpperCase()}`);
  text('#selected-stage', state.label); $('#selected-stage').dataset.state = state.id;
  text('#selected-owner', game.courierById(d.courierId)?.name ?? '');
  for (const step of document.querySelectorAll('[data-step]')) {
    step.dataset.current = String(Number(step.dataset.step) === state.step);
    step.dataset.done = String(Number(step.dataset.step) < state.step);
    if (Number(step.dataset.step) === state.step) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  }
  $('#job-actions').hidden = !waiting || game.gameOver;
  $('#job-outcome').hidden = !state.terminal || game.gameOver || !game.activeDeliveries().length;
  $('#next-job').disabled = game.gameOver || !game.activeDeliveries().length;
  const cargo = $('#selected-cargo');
  if (cargo.dataset.type !== d.type) {
    cargo.replaceChildren(createCargoIconElement(d.type, { className: 'cargo-icon', title: CARGO_FAMILIES[d.type].name }), document.createTextNode(CARGO_FAMILIES[d.type].name));
    cargo.dataset.type = d.type;
  }
  const parcel=parcelStory(game,d);
  $('#parcel-note').hidden=!parcel;
  if(parcel){
    text('#parcel-note strong',parcel.title);
    text('#parcel-note span',parcel.detail);
  }
  text('#selected-reward', `€${d.reward + (d.clientTip ?? 0)}`); text('#selected-pickup', d.pickupAddress); text('#selected-drop', d.dropoffAddress);
  text('#selected-time', state.terminal ? state.label : `${time(d.deadlineAt - game.elapsed)} until deadline`);
  text('#selected-distance', `${(d.plannedDistance / 100).toFixed(1)} km`);
  $('#selected-weight').hidden=!game.logistics;
  $('#parcel-requirements').hidden=!game.logistics||d.deliverAfter<=game.elapsed||state.terminal;
  if(game.logistics){
    text('#selected-weight',`${d.weightKg} kg`);
    text('#delivery-window',d.deliverAfter>game.elapsed?`Pickup now · delivery opens in ${time(d.deliverAfter-game.elapsed)}`:'Pickup & delivery open now');
    $('#preferred-rider').value=d.preferredRiderId??'';
    const invited=game.courierById(d.preferredRiderId);
    text('#preference-effect',invited?.offDuty?`${invited.name} has finished for today. Choose another invitation; other riders can still volunteer.`:invited?`${invited.name} gets a personal invitation. Others can still volunteer.`:'Give one rider extra reason to choose this offer.');
  }
  const regionName=id=>game.districts.find(r=>r.id===id)?.name??id;
  text('#selected-regions',`${regionName(d.pickupDistrict)} → ${regionName(d.dropoffDistrict)}`);
  const handling=game.handoffTime(d);
  text('#selected-handling', CARGO_FAMILIES[d.type].detail+(game.refined?` Stops: ${handling.pickup}s collection + ${handling.dropoff}s handover.`:'')+(game.logistics?d.deliverAfter>game.elapsed?` Collect now; delivery opens in ${time(d.deliverAfter-game.elapsed)}.`:' Pickup and delivery are open.':''));
  const advice = estimates.get(d.id);
  const rider = game.courierById(d.courierId);
  let explanation = state.terminal ? state.detail : rider ? `${rider.name} volunteered · ~${time(game.logistics?game.jobETA(rider,d):game.courierETA(rider))} to finish. ${state.detail}` : state.detail;
  if (advice) explanation = `${advice.label}${Number.isFinite(advice.finishIn) ? ` · ~${time(advice.finishIn)} to finish` : ''}. ${advice.detail}`;
  $('#job-actions').dataset.preview=String(Boolean(broadcastDraft));
  text('#selected-state', advice ? `${advice.label}${Number.isFinite(advice.finishIn) ? ` · ~${time(advice.finishIn)} to finish` : ''}` : explanation);
  $('#selected-state').title = explanation;
  text('#timing-detail', explanation);
  const tour=game.logistics&&d.status==='claimed'&&rider&&game.riderTour?game.riderTour(rider):null;
  $('#accepted-tour').hidden=!tour?.feasible;
  if(tour?.feasible){
    renderItinerary($('#accepted-tour'),tour.itinerary,d);
    const next=tour.itinerary[0];
    text('#accepted-next-stop',next?`Next: ${next.kind==='pickup'?'pickup':'delivery'} ${next.jobId.toUpperCase()} · ~${time(next.doneIn)}`:'Tour complete');
  }
  $('#selected-state').dataset.state = advice?.state ?? state.id;
  text('#offer-instruction', d.called ? 'Change broadcast' : signals ? 'Likely rider · buffer' : 'Broadcast');
  text('#radio-effect', broadcastDraft?'':d.called?CHANNEL_EFFECTS[d.channel]:'Choose a channel to preview the offer before sending.');
  if (signals && !broadcastDraft && !d.called) {
    const same = signals.open.rider && signals.local.rider === signals.open.rider && signals.priority.rider === signals.open.rider;
    text('#radio-effect', same ? 'Same likely rider on all three. Priority costs an extra slot.' :
      'Estimates show time to spare. Select a channel to preview.');
  }
  $('#radio-effect').hidden=Boolean(broadcastDraft);
  const previewChanged=renderBroadcastPreview(d,forecast);
  for (const button of document.querySelectorAll('[data-radio]')) {
    const channel = button.dataset.radio, cost = channel === 'priority' ? 2 : 1;
    button.disabled = game.gameOver || d.status !== 'waiting' || game.radioUsed() - game.radioCost(d) + cost > game.radioSlots;
    button.title = button.disabled && d.status === 'waiting' ? `${channel.toUpperCase()} needs ${cost} ${cost === 1 ? 'slot' : 'slots'}. Withdraw another call to make room.` : CHANNEL_EFFECTS[channel];
    const live=d.called && d.channel===channel;
    button.setAttribute('aria-pressed', String(live));
    const previewing=broadcastDraft?.channel===channel;
    const label={open:'All riders',local:'Nearby',priority:'Priority'}[channel];
    const action=previewing ? (previewChanged?'Review':'Send call') : 'Preview';
    const slots=cost===1?'1 slot':'2 slots';
    button.dataset.preview=String(previewing);
    const estimate = button.querySelector('.signal-fit');
    estimate.hidden = !signals;
    const hint = signals ? forecastLabel(signals[channel], time) : '';
    setWithin(button, '.signal-fit', hint);
    estimate.dataset.likely = String(Boolean(signals?.[channel].rider));
    setWithin(button,'strong',previewing?action+(previewChanged?'':' ↗'):label);
    setWithin(button,'small',`${live?'On air · ':''}${previewing?label+' · ':''}${slots}`);
    const description = previewing
      ? 'forecast-state forecast-rider forecast-detail forecast-confirm offer-insight'
      : 'radio-effect offer-insight';
    const comparison = d.specialRun ? (previewing && innerWidth > 850 ? ' preview-comparison' : ' offer-comparison') : '';
    button.setAttribute('aria-describedby', description + comparison);
    const name = {open:'Broadcast OPEN to all riders',local:'Broadcast LOCAL to nearby riders',priority:'Broadcast PRIORITY for more attention'}[channel];
    button.setAttribute('aria-label', `${action}: ${name} · ${slots}${live?' · on air':''}${hint ? '. Estimate ' + hint.replace(' +', ', time to spare ') : ''}`);
  }
  $('#pass-offer').hidden = !d.specialRun || !waiting;
  if (d.specialRun && waiting) text('#pass-offer', d.bonusPaid ? 'Pass · €5 bonus stays spent' : 'Pass · no reputation lost');
  $('#withdraw').hidden = !d.called || d.status !== 'waiting';
  $('#bonus').disabled = game.gameOver || d.status !== 'waiting' || d.sweetened || game.cash < 5;
  text('#bonus', d.sweetened ? '€5 courier bonus paid' : 'Offer €5 courier bonus');
  text('#bonus-explanation', d.sweetened ? `Paid once. The client fee stays €${d.reward}.` : game.cash < 5 ? `You need €5 cash; you have €${game.cash}.` : `Costs €5 now, even if delivery fails. The client fee stays €${d.reward}.`);
  const invited=game.courierById(d.preferredRiderId);
  const adjustments=[invited?`${invited.name}${invited.offDuty?' · finished for today':''}`:null,d.sweetened?'€5 bonus':null,d.extended?`+${Math.round(d.deadlineAdded??0)}s`:null].filter(Boolean);
  text('#offer-adjustments',adjustments.length?adjustments.join(' · '):game.logistics?'Invite · bonus · time':game.refined?'Bonus · time':'Bonus');
  $('#offer-options').dataset.adjusted=String(adjustments.length>0);
  const extension=game.extensionOffer(d);
  $('#client-call').disabled=!extension.available;
  text('#client-call',d.extended?'Client extension agreed':extension.available?`Ask for +${Math.round(extension.seconds)}s · fee −€${extension.fee}`:'Call client for more time');
  text('#client-call-detail',d.extended?`+${Math.round(d.deadlineAdded??0)}s agreed; fee reduced by €${d.feeConcession??0}.`:extension.available?`One time. Fee €${d.reward} → €${extension.newReward}. More time, less pay; no rider is assigned.`:extension.reason);
  const channel = broadcastDraft?.channel ?? d.channel ?? 'open';
  const changes = renderOfferInsight(game, d, signals, channel, extension);
  const options = $('#adjustment-estimates');
  options.hidden = !changes || !$('#offer-options').open;
  if (!options.hidden) {
    options.hidden = !changes.bonus && !changes.extension;
    text('#adjustment-channel', {open:'All riders',local:'Nearby',priority:'Priority'}[channel] + ' · estimated buffer');
    for (const [key, value] of Object.entries({ current: signals[channel], ...changes })) {
      const row = options.querySelector('[data-change=' + key + ']');
      row.hidden = !value;
      if (value) setWithin(row, 'dd', forecastLabel(value, time));
    }
  }
  $('#decision-details').hidden=d.status!=='waiting';
  if($('#decision-details').open&&d.status==='waiting')renderDecisions(d, signals?.[channel]);
}

function renderFirstCall(job,forecast) {
  coachPrompt=game.puzzle ? null : firstShiftCoach(game,{draft:broadcastDraft,selectedJob:job,feasibility,forecast});
  $('#first-call-coach').hidden=!coachPrompt;
  for(const el of document.querySelectorAll('.coach-target'))el.classList.remove('coach-target');
  renderMobileOfferCue(coachPrompt);
  if(!coachPrompt)return;
  $('#first-call-coach').dataset.step=coachPrompt.step;
  text('#first-call-eyebrow',coachPrompt.step==='riding'?'ON THE ROAD':'FIRST CALL');
  text('#first-call-title',coachPrompt.title);text('#first-call-detail',coachPrompt.detail);
  const button=$('#first-call-action');button.hidden=coachPrompt.action!=='select';
  button.textContent='Open this offer ↗';
  const target=coachPrompt.action==='start'?$('#pause'):coachPrompt.action==='preview'?$('[data-radio="open"]'):coachPrompt.action==='confirm'?$(`[data-radio="${broadcastDraft?.channel??'open'}"]`):null;
  target?.classList.add('coach-target');
}
$('#first-call-action').addEventListener('click',()=>{
  if(coachPrompt?.action==='select')select(coachPrompt.jobId);
});

function renderBroadcastPreview(d,forecast) {
  const panel=$('#broadcast-preview');panel.hidden=!broadcastDraft;
  if(!broadcastDraft)return;
  const row=forecast.rows.find(item=>item.rider.id===forecast.rider?.id);
  const changed=previewKey(d,broadcastDraft.channel,forecast,game)!==broadcastDraft.key;
  panel.dataset.changed=String(changed);
  text('#forecast-state',d.called?'PREVIEW · CHANGE NOT SENT':'PREVIEW · NOT SENT');
  text('#forecast-rider',forecast.rider?`${forecast.rider.name} · ${bikeVisual(forecast.rider).label}`:'No likely volunteer');
  const mode={'on the way':'Along the way',next:'After current work',ready:'Next pickup',direct:'Next pickup'}[row?.mode];
  const consequences=forecast.rider&&game.offerConsequences?game.offerConsequences(forecast.rider,d):null;
  $('#show-tour').hidden=!renderer.setOfferPreview(forecast.rider,d,consequences);
  text('#forecast-detail',consequences?.feasible?`Estimated outcome · ${mode??'Next pickup'} · ~${time(consequences.finishIn)} to deliver. ${forecast.cost} ${forecast.cost===1?'slot':'slots'} until accepted.`:`${row?.reason??forecast.reason??'Riders compare all live offers.'}${Number.isFinite(row?.finishIn)?` · ~${time(row.finishIn)} to deliver`:''}. ${broadcastDraft.channel==='priority'?'2 slots':'1 slot'} until accepted.`);
  renderConsequences($('#forecast-consequences'),consequences?{...consequences,appealReasons:row?.appealReasons??consequences.appealReasons}:null,d);
  text('#forecast-confirm',forecast.available===false?'Wait for radio space or withdraw another call.':
    changed?'The outlook changed. Select Review to refresh without sending.':
    forecast.rider?'Select Send call to broadcast. Riders still choose whether to accept.':
    'Adjust the offer or select Send call to broadcast anyway.');
  return changed;
}

function renderConsequences(root,consequences,offeredJob) {
  root.hidden=!consequences?.feasible;
  if(root.hidden)return;
  const c=consequences, rounded=n=>Number.isFinite(n)?String(Math.round(n*10)/10):'—', signed=n=>`${n<0?'−':'+'}${time(Math.abs(n))}`;
  setWithin(root,'.appeal-reasons',(c.appealReasons??[]).join(' · '));
  setWithin(root,'[data-impact="margin"]',`${time(Math.abs(c.margin))} ${c.margin>=0?'spare':'late'}`);
  root.querySelector('[data-impact="margin"]').dataset.tight=String(c.margin<15);
  setWithin(root,'[data-impact="endurance"]',`${Math.round(c.endurance.current)} → ${Math.round(c.endurance.projected)} / ${c.endurance.max}`);
  setWithin(root,'[data-impact="load"]',`${rounded(c.load.currentKg)} → ${rounded(c.load.peakKg)} / ${rounded(c.load.capacityKg)} kg`);
  setWithin(root,'[data-impact="tour"]',c.baselineTourSeconds>0?signed(c.addedTourSeconds):`${time(c.tourSeconds)} total`);
  setWithin(root,'[data-impact-label="tour"]',c.baselineTourSeconds>0?'Tour time change':'New tour time');
  const commitments=c.commitments??[], shifted=commitments.filter(item=>Math.abs(item.delaySeconds)>=.5);
  setWithin(root,'.commitment-impact',shifted.length?`Existing work: ${shifted.map(item=>`${item.jobId.toUpperCase()} ${signed(item.delaySeconds)}`).join(' · ')}. All still fit.`:commitments.length?'Existing deliveries keep their timing.':'No other deliveries on this tour.');
  root.querySelector('.commitment-impact').hidden=!commitments.length;
  renderItinerary(root,c.itinerary,offeredJob);
}

function renderItinerary(root,itinerary,selectedJob) {
  const list=root.querySelector('.itinerary-stops'),rounded=n=>Number.isFinite(n)?String(Math.round(n*10)/10):'—';
  const steps=(itinerary??[]).map(stop=>{
    const job=game.deliveryById(stop.jobId),pickup=stop.kind==='pickup';
    return {...stop,label:pickup?'Pickup':'Delivery',address:stop.address??(pickup?job?.pickupAddress:job?.dropoffAddress)??'',arrival:time(stop.arrivalIn),wait:Math.ceil(stop.waitSeconds??0),done:time(stop.doneIn)};
  });
  setWithin(root,'.stop-count',`${steps.length} stops`);
  const signature=JSON.stringify(steps);
  if(list.dataset.signature!==signature){
    list.dataset.signature=signature;list.replaceChildren();
    for(const stop of steps){
      const li=document.createElement('li');li.dataset.job=stop.jobId;li.dataset.kind=stop.kind;li.dataset.offered=String(stop.jobId===selectedJob.id);
      const marker=document.createElement('span');marker.className='stop-marker';marker.textContent=stop.kind==='pickup'?'P':'D';marker.setAttribute('aria-hidden','true');
      const info=document.createElement('span');info.className='stop-info';
      const title=document.createElement('strong');title.textContent=`${stop.label} ${stop.jobId.toUpperCase()}`;
      const address=document.createElement('small');address.textContent=stop.address;
      info.append(title,address);
      if(stop.wait>0){const wait=document.createElement('small');wait.className='stop-wait';wait.textContent=`Wait ${time(stop.wait)} for delivery window`;info.append(wait);}
      const timing=document.createElement('span');timing.className='stop-time';timing.textContent=`~${stop.done}`;timing.title=`Arrive in ${stop.arrival} · finish stop in ${stop.done} · carry ${rounded(stop.loadAfterKg)} kg afterwards`;
      li.append(marker,info,timing);list.append(li);
    }
  }
}

function previewOrBroadcast(channel) {
  const d=game?.deliveryById(game.selectedDeliveryId);
  if(!d||d.status!=='waiting'||game.gameOver)return;
  const forecast=forecastBroadcast(game,d,channel),key=previewKey(d,channel,forecast,game);
  if(broadcastDraft?.key===key){act({type:'radio',jobId:d.id,channel});return;}
  broadcastDraft={jobId:d.id,channel,key};
  $('#follow-call').hidden=true;
  if (innerWidth <= 850) return revealMobilePreview(renderSelection);
  renderSelection();
  // Keep the second press under the pointer while the rider is visible.
  const bottom = $('.details-panel').getBoundingClientRect().bottom;
  if ($('#forecast-rider').getBoundingClientRect().bottom > bottom - 8)
    $('#forecast-rider').scrollIntoView({block:'nearest',behavior:'instant'});
}

function renderDecisions(d, signal) {
  if(game.logistics){
    const forecast=signal ?? game.broadcastForecast(d,broadcastDraft?.channel??d.channel??'open');
    const outlook=$('#rider-outlook');
    if(!outlook.children.length)for(const c of game.couriers){
      const row=document.createElement('div');row.className='outlook-row';row.innerHTML='<strong></strong><span></span><small></small><button class="inspect-rider" type="button"></button>';row.style.setProperty('--courier',c.color);
      row.querySelector('button').addEventListener('click',event=>{const id=event.currentTarget.dataset.rider;inspectedRiderId=inspectedRiderId===id?null:id;const selected=game.deliveryById(game.selectedDeliveryId);if(selected)renderDecisions(selected);if(inspectedRiderId)$('#rider-comparison').scrollIntoView({block:'nearest',behavior:'instant'});});outlook.append(row);
    }
    // Match the persistent rider strip. A forecast may re-rank every frame,
    // but an Inspect button under a finger or keyboard focus keeps its rider.
    game.couriers.forEach((rider,i)=>{
      const row = forecast.rows.find(item => item.rider.id === rider.id);
      const el=outlook.children[i];el.style.setProperty('--courier',row.rider.color);el.dataset.state=row.eligible?'possible':'pass';setWithin(el,'strong',row.rider.name);setWithin(el,'span',row.reason);setWithin(el,'small',Number.isFinite(row.finishIn)?`~${time(row.finishIn)} to finish · ${row.margin>=0?`${time(row.margin)} buffer`:`${time(-row.margin)} late`}`:'Cannot fit this offer now');
      const button=el.querySelector('.inspect-rider');button.dataset.rider=row.rider.id;button.textContent=inspectedRiderId===row.rider.id?'Close route':'Inspect route';button.setAttribute('aria-pressed',String(inspectedRiderId===row.rider.id));button.setAttribute('aria-label',`${inspectedRiderId===row.rider.id?'Close':'Inspect'} ${row.rider.name}'s estimated route`);button.setAttribute('aria-controls','rider-comparison');
    });
    const inspected=game.courierById(inspectedRiderId),comparison=$('#rider-comparison');comparison.hidden=!inspected;
    if(inspected){
      const c=game.offerConsequences?.(inspected,d);comparison.style.setProperty('--courier',inspected.color);
      text('#comparison-rider',`${inspected.name} · estimated outcome`);text('#comparison-reason',c?.feasible?'If this rider volunteers. Inspecting does not send an invitation.':c?.reason??'No feasible route now.');
      const row=forecast.rows.find(item=>item.rider.id===inspected.id);
      renderConsequences($('#comparison-consequences'),c?{...c,appealReasons:row?.appealReasons??c.appealReasons}:null,d);
    }
    $('#channel-effects').replaceChildren();
    return;
  }
  $('#rider-comparison').hidden=true;
  const brief=decisionBrief(game,d,feasibility.get(d.id));if(!brief)return;
  const outlook=$('#rider-outlook');
  if(!outlook.children.length)for(const c of game.couriers){const row=document.createElement('div');row.className='outlook-row';row.innerHTML='<strong></strong><span></span><small></small>';row.style.setProperty('--courier',c.color);outlook.append(row);}
  brief.rows.forEach((row,i)=>{const el=outlook.children[i];el.dataset.state=row.state;setWithin(el,'strong',row.rider.name);setWithin(el,'span',row.detail);setWithin(el,'small',Number.isFinite(row.finishIn)?`~${time(row.finishIn)} to finish · ${row.margin>=0?`${time(row.margin)} buffer`:`${time(-row.margin)} late`}`:'No finish within the estimate window');});
  const effects=$('#channel-effects');if(!effects.children.length)for(const channel of brief.channels){const p=document.createElement('p');p.innerHTML='<strong></strong><span></span>';effects.append(p);}
  brief.channels.forEach((channel,i)=>{const el=effects.children[i];setWithin(el,'strong',`${channel.id.toUpperCase()} · ${channel.eligible} ready ${channel.eligible===1?'rider':'riders'} can consider`);setWithin(el,'span',channel.detail);});
}
// The native details toggle is asynchronous. A quick Tab can place focus
// before the estimates expand, pushing the control under the bottom shortcuts.
function revealOfferControl() {
  const control = document.activeElement;
  if (innerWidth > 850 || !control?.matches('#offer-options :is(select,button,summary)')) return;
  const rect = control.getBoundingClientRect();
  if (!rect.height) return;
  const sticky = $('#job-actions[data-preview=true] .radio-choices');
  const top = $('.desk-toolbar').getBoundingClientRect().bottom + (sticky?.offsetHeight ?? 0) + 8;
  const bottom = $('.mobile-desk-nav').getBoundingClientRect().top - 8;
  const shift = rect.top < top ? rect.top - top : Math.max(0, rect.bottom - bottom);
  if (shift) window.scrollBy({top:shift, behavior:'instant'});
}
$('#offer-options').addEventListener('focusin', revealOfferControl);
$('#offer-options').addEventListener('toggle', () => {
  if (!game) return;
  renderSelection();
  revealOfferControl();
});
$('#decision-details').addEventListener('toggle',()=>{if($('#decision-details').open){const d=game?.deliveryById(game.selectedDeliveryId);if(d?.status==='waiting')renderDecisions(d);}});
$('#desk-focus').addEventListener('click',()=>{const {job:id,rider:riderId}=$('#desk-focus').dataset;if(id&&game.deliveryById(id))select(id);else if(riderId){const rider=game.courierById(riderId);if(rider)openRiderWellbeing(rider);}});

function showReview() {
  saveShift();
  const review = game.shiftReview(), success = review.outcome === 'success', teamLeft=review.outcome==='team-left';
  $('#review-dialog').dataset.outcome=review.outcome;
  text('#result-label', 'SHIFT REVIEW');
  text('#result-title', success ? 'Delivery target reached' : teamLeft?'All riders left':review.outcome === 'collapse' ? 'Reputation exhausted' : 'Delivery target missed');
  text('#result-description', `${review.completed} of ${review.target} target deliveries. ${success ? 'Reputation stayed above zero.' : teamLeft?`Every rider signed off after waiting too long without work. The shift ends here with ${review.unserved} ${review.unserved===1?'offer':'offers'} left unserved. A new shift brings the full team back.`:'Retry this shift repeats the same opening conditions.'}`);
  const stats = $('#result-stats'); stats.replaceChildren();
  const results=[[review.completed, 'Delivered'], [review.failed, 'Missed deadlines'], ...(teamLeft?[[review.unserved,'Unserved offers']]:[]), [earningsLabel(review.profit), 'Net earned']];
  for (const [value, label] of results) {
    const box = document.createElement('div'), strong = document.createElement('strong'), small = document.createElement('small');
    strong.textContent = value; small.textContent = label; box.append(strong, small); stats.append(box);
  }
  text('#result-rider', `${review.topRider} completed ${review.topDeliveries} deliveries.`);
  text('#result-flow', (game.clientTips ? `€${review.tipsEarned} in customer tips. ` : '') + `Best flow: ${game.bestChain} deliveries in a row without a miss.`+(game.refined?` ${review.clientExtensions} client extensions · €${review.feesConceded} in fee concessions · €${review.bonusesPaid} in bonuses.`:''));
  text('#result-lesson', teamLeft?'Watch who is between tours. Offer suitable work across the team, and consider a personal invitation before a waiting rider loses patience. Only actual acceptance cancels a departure warning.':review.lesson);
  const timeline = $('#result-timeline'); timeline.replaceChildren();
  postcards.review(game);
  for (const entry of game.dispatchLog.filter(e => ['claim', 'complete', 'fail', 'pass', 'event-start', 'event-end', 'upgrade', 'rider-restless', 'rider-warning', 'rider-recovered', 'rider-left'].includes(e.action)).slice(-12)) {
    const li = document.createElement('li');
    const descriptions = { pass: `${entry.deliveryId?.toUpperCase()} passed unclaimed`, claim: `${entry.rider} took ${entry.deliveryId?.toUpperCase()}`, complete: `${entry.rider} delivered ${entry.deliveryId?.toUpperCase()}`, fail: `${entry.deliveryId?.toUpperCase()} missed · ${entry.kind?.replaceAll('-', ' ')}`, 'event-start': `Roadworks on ${entry.place}`, 'event-end': `${entry.place} cleared`, upgrade: entry.upgrade, 'rider-restless':`${entry.rider} grew restless`, 'rider-warning':`${entry.rider} warned they would leave after ${Math.ceil(entry.leaveIn??20)} more seconds waiting`, 'rider-recovered':`${entry.rider} recovered satisfaction through ${entry.reason==='completed'?'delivery':'accepted work'}`, 'rider-left':`${entry.rider} finished for today` };
    li.textContent = `${time(entry.at)} — ${descriptions[entry.action]}`; timeline.append(li);
  }
  function resumeBranch(restored) {
    if(!restored)return;
    begin(restored.mode,restored.seed,restored.startRegion,restored);
    text('#advance-status','Rewound · '+restored.deliveryById(restored.selectedDeliveryId).story.title);
    $('#contract-title').focus({preventScroll:true});
    if(innerWidth<=850)scrollDeskTarget(game.puzzle ? $('#contract-title') : $('#work-title'));
    saveShift();
  }
  if(game.puzzle)reviewPuzzle(game,review,id=>resumeBranch(rewindPuzzle(game,id,city)));
  if(game.opportunities)reviewOpportunities(game,id=>resumeBranch(rewindRun(game,id,city)));
  $('#review-dialog').showModal();
}

function render() {
  const end = game.config.arrivals + game.config.closing, phase = game.phase();
  const status = deskState(game);
  text('#desk-state', game.upgradePending ? 'Paused' : status.label); $('#desk-state').dataset.state = status.id;
  text('#reputation', Math.ceil(game.reputation)); $('#rep-meter').value = game.reputation;
  text('#cash', `€${game.cash}`); text('#radio-count', `${game.radioUsed()} / ${game.radioSlots}`);
  const freeSlots = game.radioSlots - game.radioUsed();
  text('#radio-hint', freeSlots === 0 ? 'Radio full. Withdraw a call or wait for a volunteer.' : `${freeSlots} ${freeSlots === 1 ? 'slot' : 'slots'} free`);
  $('#radio-hint').dataset.full = String(freeSlots === 0);
  text('#phase-name', phase.label); text('#phase-detail', status.detail);
  $('.shift-context').title = status.detail;
  const demand=game.demandRegion();
  text('#demand-region',game.closing?'Finishing the queue':game.capacityDemand?'Work follows riders with room':`Demand favors ${demand.name}`);
  $('.map-caption').hidden=Boolean(game.capacityDemand&&!game.closing);
  text('#flow-count',game.cleanChain>1?`${game.cleanChain} clean deliveries in a row`:'');
  text('#map-detail-status',renderer.buildingDetails?.status(renderer.scale)??'');
  text('#mobile-job-count',game.activeDeliveries().length);
  const metersPerPixel=city.metadata.metersPerUnit/renderer.scale;
  const scaleMeters=[50,100,200,500,1000,2000,5000].findLast(n=>n/metersPerPixel<=100)??50;
  text('#map-scale-label',scaleMeters>=1000?`${scaleMeters/1000} km`:`${scaleMeters} m`);
  $('#map-scale-bar').style.width=`${scaleMeters/metersPerPixel}px`;
  renderOpportunities(game,select);
  if(game.puzzle)renderPuzzle(game);
  else if (game.advanced) text('#delivery-target', earningsLabel(netEarnings(game)) + ' / €' + game.advanced.goal + ' net');
  else text('#delivery-target', `${game.completed} / ${game.config.target} delivered`);
  text('#clock', time(end - game.elapsed)); $('#shift-progress').max = end; $('#shift-progress').value = game.elapsed;
  text('#pause', game.gameOver ? 'Shift finished' : game.upgradePending ? 'Upgrade' : game.paused ? game.tick === 0 ? 'Start shift' : 'Resume' : 'Pause');
  $('#pause').disabled = game.gameOver; text('#speed', `${game.speed}×`); $('#speed').disabled = game.gameOver;
  text('#seed-label', game.puzzle ? game.puzzle.name+' · 1 minute' : game.advanced ? game.advanced.name+' · 5 minutes' : game.mode === 'training' ? '3-minute first shift' : '9-minute full shift');
  text('#session-identity', `Shift ${game.seed} · ${game.ruleset}`);
  const introductoryNotice = game.notice === 'Choose a contract. Put it on the radio. Let a courier decide.';
  text('#notice', !introductoryNotice && game.elapsed <= game.noticeUntil ? game.notice : '');
  const ev = game.currentEvent;
  $('#event-banner').hidden = !ev;
  if (ev) {
    text('#event-state', ev.state === 'forecast' ? 'ROADWORKS AHEAD' : 'SLOWER STREET');
    text('#event-place', ev.place); text('#event-time', ev.state === 'forecast' ? `Starts in ${time(ev.startsAt - game.elapsed)}` : `Clears in ${time(ev.endsAt - game.elapsed)}`);
  }
  $('#coach-panel').hidden = Boolean(game.puzzle) || game.mode !== 'training' || game.completed >= 3;
  if (game.mode === 'training') {
    const first = game.deliveries[0];
    text('#coach', game.completed > 0 ? 'First delivery done. Select another job. Nearby favors close pickups; Priority uses two radio slots for attention.' : first.status === 'failed' ? 'The first deadline passed. Select another job and compare its finish estimate before broadcasting.' : first.status === 'claimed' ? `${game.courierById(first.courierId).name} chose the job. Watch the pickup, then the delivery. You shape the call; the rider chooses.` : first.called ? 'Your call is on air. Start or resume the clock at the top, and watch a courier volunteer.' : 'Click All riders to preview a volunteer, then click Send call to broadcast. Start shift at the top.');
  }
  estimates.clear();feasibility.clear();
  for (const d of game.activeDeliveries()) if (d.status === 'waiting') {const value=game.deliveryFeasibility(d);feasibility.set(d.id,value);estimates.set(d.id,timingAdvice(value));}
  renderQueue(); renderTeam(); renderSelection();
  postcards.update(game);
  upgrades.update(game, dialogs.some(id => $(id).open));
  if (game.gameOver && !$('#review-dialog').open && !$('#intro').open && !$('#postcard-dialog').open) { if ($('#upgrade-dialog').open) $('#upgrade-dialog').close(); showReview(); }
  // The simulation caps its log at 300 entries; an array-length cursor stalls
  // when old entries roll off. Object identity keeps presentation on new events.
  const events = game.dispatchLog.slice(lastLog?game.dispatchLog.indexOf(lastLog)+1:0);
  lastLog = game.dispatchLog.at(-1)??null;
  const liveAfter = liveFrom;
  liveFrom = -Infinity;
  radioDesk.observe(game,events,{liveFrom:liveAfter});
  $('.map-surface').classList.toggle('radio-speaking',Boolean(radioDesk.current));
  for (const event of events) {
    const job=game.deliveryById(event.deliveryId);
    if(event.action==='complete'&&job){
      const rider=game.couriers.find(c=>c.name===event.rider);$('#delivery-receipt').style.setProperty('--courier',rider?.color??'#367b69');
      text('#receipt-title',`${event.rider} · ${job.id.toUpperCase()}`);text('#receipt-address',job.dropoffAddress);text('#receipt-result',job.clientTip ? `€${job.reward} + €${job.clientTip} customer tip!` : `+€${job.reward} · ${Math.round(event.quality*100)}% of the time window left`);receiptUntil=performance.now()+5000;
    }
    if(event.action==='pass')text('#advance-status',event.deliveryId.toUpperCase() + (job?.clientClosed
      ? ' closed · other route booked' : ' passed · no reputation lost'));
    if(sound&&!document.hidden&&event.at>=liveAfter){
      const rider=game.couriers.find(c=>c.name===event.rider);
      const edge=event.action.startsWith('event-')&&game.visualEdges.find(e=>e.streetName===event.place);
      const point=rider??(job?game.nodeById(job.pickupId):edge?game.nodeById(edge.a):null);
      const name=['call','channel'].includes(event.action)?`call-${event.channel}`:({uncall:'call-off',sweeten:'bonus','shift-finish':'finish'})[event.action]??event.action;
      audio.cue(name,{jobId:job?.id,rider:event.rider,cargo:job?.type,mode:event.mode,pan:soundPan(point),success:game.outcome==='success'});
    }
  }
  $('#delivery-receipt').hidden=performance.now()>receiptUntil;
}

function frame(now) {
  if (faulted) return;
  requestAnimationFrame(frame);
  try {
    const delta = Math.min(.25, (now - lastTime) / 1000); lastTime = now;
    if (!document.hidden && !$('#postcard-dialog').open) {
      if ($('#intro').open && game.fullCity && dailyMinute !== Math.floor(Date.now() / 60000)) updateDaily();
      accumulator += delta;
      while (accumulator >= FIXED_STEP) {
        const before = game.deliveries.length;
        game.update(FIXED_STEP); accumulator -= FIXED_STEP;
        // Stop once per group of simultaneous offers. Keep any open draft.
        const job = game.deliveries[before];
        if (job && (game.puzzle || job.specialRun) && !game.gameOver) {
          accumulator = 0;
          game.dispatch({type:'pause',paused:true});
          if (broadcastDraft && job.specialRun) broadcastDraft.arrivalId = job.id;
          if (!broadcastDraft) {
            select(job.id, true);
            if (job.specialRun) revealSpecials();
          }
          text('#advance-status', 'Paused · ' + job.story.title + ' arrived');
          saveShift();
          break;
        }
      }
      renderer.draw();
      if (now - lastUI > 125) { render();audio.update(game,{feasibility,panFor:soundPan});renderListening(); lastUI = now; }
      if (!game.gameOver) saveShift(true);
    }
  } catch (error) {
    faulted = true; game.paused = true; $('#fatal-error').hidden = false; throw error;
  }
}

document.querySelectorAll('[data-radio]').forEach(button => button.addEventListener('click', () => previewOrBroadcast(button.dataset.radio)));
$('#cancel-preview').addEventListener('click',()=>{broadcastDraft=null;renderQueue();renderSelection();});
$('#preferred-rider').addEventListener('change',event=>act({type:'prefer',jobId:game.selectedDeliveryId,riderId:event.target.value||null}));
function showNextUnsent() {
  const jobs = game.activeDeliveries().filter(job => job.status==='waiting' && !job.called);
  const at = jobs.findIndex(job => job.id === game.selectedDeliveryId);
  const job = at < 0 ? nextUnsent(game) : jobs[(at + 1) % jobs.length];
  if (job && job.id !== game.selectedDeliveryId) {
    select(job.id);
    if(innerWidth>850) {
      cards.get(job.id)?.querySelector('.job-select').focus({preventScroll:true});
      cards.get(job.id)?.scrollIntoView({block:'nearest',behavior:'instant'});
    }
  }
}
$('#next-unsent').addEventListener('click',showNextUnsent);
$('#follow-call').addEventListener('click', event => {
  const action = $('#' + event.currentTarget.dataset.next);
  if (action && !action.hidden) action.click();
});
function revealSpecials() {
  if (innerWidth <= 850) scrollDeskTarget($('#work-title'));
  else $('.work-panel').scrollTop = 0;
}
for (const id of ['#offer-comparison', '#preview-comparison', '#arrival-notice']) {
  $(id).addEventListener('click', () => {
    const target = $(id).dataset.job;
    if (id === '#arrival-notice') {
      select(target);
      return;
    }
    const option = Array.from($('#special-choices').children).find(button => button.dataset.job === target);
    if (option && !$('#special-board').hidden) {
      revealSpecials();
      option.focus({preventScroll:true});
    } else {
      const row = cards.get(target)?.querySelector('.job-select');
      row?.focus({preventScroll:true});
      row?.scrollIntoView({block:'center'});
    }
  });
}
$('#advance').addEventListener('click', () => {
  if (broadcastDraft || document.hidden || document.querySelector('dialog[open]')) return;
  const result = advanceToEvent(game);
  if (!result) return;
  accumulator=0; lastTime=performance.now();
  audio.cancel();liveFrom=game.elapsed;
  if (result.newJob) {
    select(result.newJob, true);
    if (game.deliveryById(result.newJob).specialRun) revealSpecials();
    else if(innerWidth>850) {
      cards.get(result.newJob)?.querySelector('.job-select').focus({preventScroll:true});
      cards.get(result.newJob)?.scrollIntoView({block:'nearest',behavior:'instant'});
    } else {
      scrollDeskTarget($('#contract-title'));
      $('#contract-title').focus({preventScroll:true});
    }
  }
  else { render(); renderer.draw(true); }
  const job=result.jobId?.toUpperCase() ?? 'Job';
  const activity = {
    spawn:'New job '+(result.newJob?.toUpperCase() ?? ''), claim:job+' accepted', complete:job+' delivered',
    fail:job+' missed', pass:job+' passed', limit:'Clock paused', closing:'Closing',
    'rider-restless':'Check riders', 'rider-warning':'Rider warning', 'rider-left':'Rider left',
    'event-forecast':'Roadworks ahead', 'event-start':'Roadworks', 'event-end':'Road reopened',
    'radio-on':'Rider back', upgrade:'Upgrade ready', finished:'Shift complete'
  }[result.reason] ?? 'Paused';
  text('#advance-status', `${activity} · +${result.seconds.toFixed(1)}s`);
  if(!game.gameOver)saveShift();
});
$('#next-job').addEventListener('click', () => {
  const next = nextUnsent(game) ?? game.activeDeliveries().find(d => d.status === 'waiting') ?? game.activeDeliveries()[0];
  if (next) select(next.id);
});
$('#pass-offer').addEventListener('click', () => {
  if (!act({ type:'pass', jobId:game.selectedDeliveryId })) return;
  const next = nextUnsent(game);
  if (next) select(next.id, true);
  revealSpecials();
});
$('#withdraw').addEventListener('click', () => act({ type: 'radio', jobId: game.selectedDeliveryId, channel: 'off' }));
$('#bonus').addEventListener('click', () => act({ type: 'bonus', jobId: game.selectedDeliveryId }));
$('#client-call').addEventListener('click', () => act({ type: 'client-call', jobId: game.selectedDeliveryId }));
$('#pause').addEventListener('click', () => game.upgradePending ? upgrades.open() : act({ type: 'pause', paused: !game.paused }));
$('#speed').addEventListener('click', () => act({ type: 'speed', speed: game.speed === 1 ? 2 : 1 }));
function setSound(enabled){sound=audio.setEnabled(enabled);text('#sound',sound?'Sound on':'Sound off');$('#sound').setAttribute('aria-pressed',String(sound));text('#studio-toggle',sound?'Mute sound':'Enable sound');text('#sound-status',enabled&&!sound?'Audio is unavailable in this browser. The desk remains fully playable.':sound?'Sound on. Rider previews and event cues use the same original score.':'Muted. Every event is still shown visually.');}
$('#sound').addEventListener('click',()=>setSound(!sound));
$('#open-sound-studio').addEventListener('click',()=>{soundWasPaused=game.paused;act({type:'pause',paused:true});$('#sound-dialog').showModal();});
$('#dismiss-radio').addEventListener('click',()=>{radioDesk.dismiss();$('.map-surface').classList.remove('radio-speaking');});
$('#radio-job').addEventListener('click',()=>{if(radioDesk.current?.jobId)select(radioDesk.current.jobId);else if(radioDesk.current?.riderId)riderCards.get(radioDesk.current.riderId)?.querySelector('.rider-locate').click();});
function closeRiderWellbeing(){$('#rider-wellbeing-dialog').close();act({type:'pause',paused:wellbeingWasPaused});}
$('#close-rider-wellbeing').addEventListener('click',closeRiderWellbeing);
$('#rider-wellbeing-dialog').addEventListener('cancel',event=>{event.preventDefault();closeRiderWellbeing();});
$('#open-radio-log').addEventListener('click',()=>{radioWasPaused=game.paused;act({type:'pause',paused:true});radioDesk.renderLog();$('#radio-log-dialog').showModal();});
function closeRadioLog(){$('#radio-log-dialog').close();act({type:'pause',paused:radioWasPaused});}
$('#close-radio-log').addEventListener('click',closeRadioLog);
$('#radio-log-dialog').addEventListener('cancel',event=>{event.preventDefault();closeRadioLog();});
function closeSound(){$('#sound-dialog').close();act({type:'pause',paused:soundWasPaused});}
$('#close-sound').addEventListener('click',closeSound);$('#sound-dialog').addEventListener('cancel',event=>{event.preventDefault();closeSound();});
$('#studio-toggle').addEventListener('click',()=>setSound(!sound));
$('#sound-volume').addEventListener('input',event=>audio.setVolume(Number(event.target.value)/100));
$('#sound-mix').addEventListener('change',event=>audio.setMix(event.target.value));
$('#task-rhythms').addEventListener('change',event=>audio.setRhythms(event.target.checked));
document.querySelectorAll('[data-rhythm]').forEach(button=>button.addEventListener('click',()=>{setSound(true);audio.previewRhythm(Number(button.dataset.rhythm));}));
document.querySelectorAll('[data-listen]').forEach(button=>button.addEventListener('click',()=>{setSound(true);audio.cancel();audio.cue('rider',{rider:button.dataset.listen});}));
// Keep secondary controls out of the working desk, without hover-only navigation.
const deskMenu = $('#desk-menu');
deskMenu.addEventListener('click', event => {
  if (event.target.closest('button')) deskMenu.open = false;
});
document.addEventListener('pointerdown', event => {
  if (!deskMenu.contains(event.target)) deskMenu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && deskMenu.open) {
    event.preventDefault();
    deskMenu.open = false;
    deskMenu.querySelector('summary').focus();
    event.stopPropagation();
  }
});
function updateDaily() {
  if (!game.fullCity) return;
  const now = new Date(), album = postcards.readCollection();
  dailyMinute = Math.floor(now.getTime() / 60000);
  renderAdvancedSetup(city.regions, album, startRide, now);
  try {
    daily = renderDailyShift($('#daily-shift'), city.regions, album, now);
  } catch (error) {
    // Missing time zone data must leave custom shifts and saved games playable.
    daily = null;
    $('#daily-shift').hidden = true;
    console.warn('Daily ride unavailable', error);
  }
}

function updateSetupBrief() {
  const shared = !preparingFresh && (game.puzzle || game.advanced);
  $('#regular-shift').hidden=!shared;
  $('#start-region-field').hidden=!game.fullCity||Boolean(shared);
  $('#length-field').hidden=$('#setup-stamps').hidden=Boolean(shared);
  text('#setup-title',shared ? shared.name : 'Choose your shift');
  if (shared && game.advanced) {
    $('#locality-note').hidden = true;
    const area = city.regions.find(region => region.id === game.startRegion).name;
    text('.setup-intro', area + ' · ' + shared.brief + (shared.clientTips ? ' Net includes fees and tips, less rider bonuses. Gold at €' : ' Net is delivered fees minus bonuses. Gold at €') + shared.gold + '.');
    text('#prepare-shift', `Play 5 minutes · €${shared.goal} net ↗`);
    return;
  }
  if (shared) {
    $('#locality-note').hidden=true;
    text('.setup-intro',shared.area+' · '+shared.brief+' Unclaimed offers cost no reputation. Bonuses are nonrefundable.');
    text('#prepare-shift',`Play puzzle · €${shared.goal} net in 60s ↗`);
    return;
  }
  text('.setup-intro','You make the radio calls. Three couriers decide which jobs to take.');
  const targets=preparingFresh?(game.fullCity?[6,26]:[5,24]):game.capacityDemand?[6,26]:game.logistics?[4,18]:[5,24];
  $('#shift-length').options[0].textContent=`3 minutes · ${targets[0]} deliveries`;
  $('#shift-length').options[1].textContent=`9 minutes · ${targets[1]} deliveries`;
  const mode=$('#shift-length').value;$('#prepare-shift').dataset.start=mode;
  text('#prepare-shift',`Open the ${mode==='training'?'3':'9'}-minute desk ↗`);
  const ruleset = preparingFresh && game.fullCity ? FULL_CITY_RULESET : game.ruleset;
  renderSetupStamps(mode, targets[mode==='training'?0:1], ruleset);
  const split = game.fullCity && $('#start-region').value === 'citywide';
  $('#locality-note').hidden = !split;
  if (split) text('#locality-note', '9 minutes · one rider each in Mitte, Spandau and Köpenick.');
}
function openNewShift(canContinue) {
  preparingFresh = true;
  $('#shift-length').value = game.mode;
  if (game.fullCity) $('#start-region').value = game.startRegion;
  updateSetupBrief();
  updateDaily();
  $('.setup-note').textContent = canContinue && saves.record
    ? 'Changing an offer, broadcasting or starting the clock replaces the saved shift.'
    : 'Clock stays paused until you press Start shift.';
  $('#continue-shift').hidden = !canContinue;
  $('#resume-saved').hidden = $('#resume-summary').hidden = $('#resume-note').hidden = true;
  $('#intro').showModal();
}
$('#new-shift').addEventListener('click', () => {
  act({ type: 'pause', paused: true });
  openNewShift(true);
});
$('#continue-shift').addEventListener('click', () => $('#intro').close());
// Three separate bases only make sense in a full-length shift. Keep both
// controls in sync before the player starts, including keyboard selection.
$('#shift-length').addEventListener('change', event => {
  if (game.fullCity && event.target.value === 'training' && $('#start-region').value === 'citywide') {
    $('#start-region').value = 'mitte';
    updateSetupBrief();
    $('#locality-note').hidden = false;
    text('#locality-note', 'Short shifts use one base. Choose a locality or keep Mitte.');
  } else updateSetupBrief();
});
$('#start-region').addEventListener('change', event => {
  if (event.target.value === 'citywide') $('#shift-length').value = 'standard';
  updateSetupBrief();
});
function prepareShift() {
  const preserve=game.tick===0&&!preparingFresh;
  // The unopened desk is already prepared. Reuse it when setup is unchanged;
  // changing locality, duration or explicitly choosing a new shift still rebuilds.
  const reuse=!saveEnabled&&preserve&&game.paused&&game.mode===$('#shift-length').value
    &&(!game.fullCity||game.startRegion===$('#start-region').value);
  saveEnabled=true;
  if(reuse){
    $('#intro').close();accumulator=0;lastTime=performance.now();
    if((game.puzzle || game.advanced) && innerWidth<=850)scrollDeskTarget($('#work-title'));
  }
  else {
    const seed=preserve?game.seed:createSeed();
    begin($('#shift-length').value,seed,undefined,null,preserve?game.ruleset:undefined);
  }
  saveShift();
  if (sound) {audio.ensure();audio.cue('start');}
}

function requestStart(start) {
  if (!saveEnabled && !$('#resume-saved').hidden) {
    const dialog = $('#replace-dialog');
    dialog.onclose = () => {
      dialog.onclose = null;
      if (dialog.returnValue === 'replace') start();
    };
    dialog.returnValue = 'cancel';
    dialog.showModal();
  } else start();
}
function startPuzzle(puzzle) {
  if(!puzzle)return;
  requestStart(() => {
    saveEnabled=true;
    begin('training',puzzle.seed,puzzle.district,null,PUZZLE_RULESET);
    if(innerWidth<=850)scrollDeskTarget($('#work-title'));
    saveShift();
    if(sound){audio.ensure();audio.cue('start');}
  });
}
$('#open-puzzles').addEventListener('click',()=>openPuzzleBook(postcards.readCollection(),startPuzzle));
$('#close-puzzles').addEventListener('click',()=>$('#puzzle-book').close());
$('#next-puzzle').addEventListener('click',()=>startPuzzle(PUZZLES[PUZZLES.indexOf(game.puzzle)+1]));
$('#regular-shift').addEventListener('click',()=>{preparingFresh=true;updateSetupBrief();});
$('#prepare-shift').addEventListener('click', () => requestStart(prepareShift));
$('#daily-shift').addEventListener('click', () => startRide(daily));
function startRide(ride) {
  if (!ride) return;
  requestStart(() => {
    saveEnabled = true;
    begin(ride.mode, ride.seed, ride.district, null, ride.ruleset);
    if(game.advanced && innerWidth<=850)scrollDeskTarget($('#work-title'));
    saveShift();
    if (sound) { audio.ensure(); audio.cue('start'); }
  });
}
$('#help').addEventListener('click', () => { helpWasPaused = game.paused; act({ type: 'pause', paused: true }); $('#help-dialog').showModal(); });
function closeHelp() { $('#help-dialog').close(); act({ type: 'pause', paused: helpWasPaused }); }
$('#close-help').addEventListener('click', closeHelp);
$('#help-dialog').addEventListener('cancel', event => { event.preventDefault(); closeHelp(); });
['#intro', '#upgrade-dialog', '#review-dialog'].forEach(id => $(id).addEventListener('cancel', event => event.preventDefault()));
$('#retry').addEventListener('click', () => {begin(game.mode,game.seed,game.startRegion,null,game.ruleset);saveShift();});
$('#next-shift').addEventListener('click', () => {$('#review-dialog').close();openNewShift(false);});
$('#resume-saved').addEventListener('click',()=>{
  if (!saves.record) return;
  try {
    const restored = replayRun(saves.record, {city});
    if (restored.gameOver) throw Error('This shift already ended');
    if (!restored.paused) restored.dispatch({type:'pause',paused:true});
    restored.selectedDeliveryId = restoreSelection(restored, saves.record);
    begin(restored.mode,restored.seed,restored.startRegion,restored);
    saveEnabled=true;saveShift();
    game.flash('Shift restored. Resume when you are ready.',6);
  }catch {
    $('#resume-saved').hidden=$('#resume-summary').hidden=true;$('#resume-note').hidden=false;text('#resume-note','This saved shift could not be restored. Start a fresh shift below.');
  }
});
$('#export-run').addEventListener('click', () => {
  const record = game.exportRun(), url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a'); link.href = url; link.download = `send-it-${game.mode}-${String(game.seed).replace(/[^a-z0-9_-]/gi, '_').slice(0,60)}.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('#reload').addEventListener('click', () => location.reload());

function zoom(factor) { renderer.zoomAt(renderer.viewWidth / 2, renderer.viewHeight / 2, factor); renderer.draw(true); }
$('#zoom-in').addEventListener('click', () => zoom(1.2));
$('#zoom-out').addEventListener('click', () => zoom(1 / 1.2));
$('#fit-map').addEventListener('click', () => { renderer.resetView(); $('#region-view').value=''; renderer.focusRegionId=null; renderer.draw(true); });
$('#region-view').addEventListener('change',event=>{
  const region=city.regions.find(r=>r.id===event.target.value);
  renderer.focusRegionId=region?.id??null;
  if(region)renderer.focusBounds(region.bounds);else renderer.resetView();
  renderer.draw(true);render();
});
function focusContract(d) {
  $('#region-view').value='route';renderer.focusRegionId=null;
  if(renderer.focusOfferPreview())return;
  const rider=game.courierById(d.courierId);
  const route=game.routeBetween(d.pickupId,d.dropoffId);
  const points=route.map(id=>game.nodeById(id));
  if(rider){points.push(rider);if(rider.deliveryId===d.id)for(const id of rider.path.slice(rider.pathIndex))points.push(game.nodeById(id));}
  else if(game.tick===0)points.push(game.nodeById(game.depotNodeId));
  renderer.focusBounds({x1:Math.min(...points.map(p=>p.x))-45,y1:Math.min(...points.map(p=>p.y))-45,x2:Math.max(...points.map(p=>p.x))+45,y2:Math.max(...points.map(p=>p.y))+45});
}
$('#show-tour').addEventListener('click',()=>$('#find-route').click());
$('#find-route').addEventListener('click',()=>{
  const d=game.deliveryById(game.selectedDeliveryId);if(!d)return;
  focusContract(d);
  renderer.draw(true);render();
  if(innerWidth<=850)scrollDeskTarget(canvas,matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth');
});
// The mobile shortcuts navigate the existing desk; they never change the run.
const panelLinks=[...document.querySelectorAll('.mobile-desk-nav a')];
let navFrame=0;
function scrollDeskTarget(target,behavior='instant'){
  // Scroll the document explicitly: scrollIntoView can lose the offset when
  // the canvas lives inside its clipped map surface.
  const inset = $('.desk-toolbar').getBoundingClientRect().height + 8;
  const top = (target.id === 'contract-title' ? mobileOfferTop(target) : target.getBoundingClientRect().top) + window.scrollY - inset;
  window.scrollTo({top:Math.max(0,top),behavior});
}
function syncPanelNavigation(){
  navFrame=0;if(innerWidth>850)return;
  const toolbar=$('.desk-toolbar').getBoundingClientRect();
  // A section is current once its heading reaches the upper third of the
  // usable view, including an offer preview that cannot align at the top.
  const edge=toolbar.bottom+Math.min(160,(innerHeight-toolbar.height-60)*.3);
  const atBottom=window.scrollY+innerHeight>=document.documentElement.scrollHeight-2;
  let current=panelLinks[0],nearest=-Infinity;
  for(const link of panelLinks){const top=$(link.getAttribute('href')).getBoundingClientRect().top;if((top<=edge||atBottom&&top<innerHeight-60)&&top>nearest){current=link;nearest=top;}}
  for(const link of panelLinks){if(link===current)link.setAttribute('aria-current','location');else link.removeAttribute('aria-current');}
}
for(const link of panelLinks)link.addEventListener('click',event=>{
  event.preventDefault();const target=$(link.getAttribute('href'));
  scrollDeskTarget(target);
  if(target.tagName!=='CANVAS'){target.tabIndex=-1;target.focus({preventScroll:true});}
  syncPanelNavigation();
});
for(const type of ['scroll','resize'])window.addEventListener(type,()=>{if(!navFrame)navFrame=requestAnimationFrame(syncPanelNavigation);},{passive:true});
syncPanelNavigation();
canvas.addEventListener('wheel', event => { event.preventDefault(); const rect = canvas.getBoundingClientRect(); renderer.zoomAt(event.clientX - rect.left, event.clientY - rect.top, event.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
canvas.addEventListener('pointerdown', event => {
  if(event.pointerType==='touch') {
    touches.set(event.pointerId,{x:event.clientX,y:event.clientY});canvas.setPointerCapture(event.pointerId);
    if(touches.size===2) {const [a,b]=[...touches.values()];pinchDistance=Math.hypot(a.x-b.x,a.y-b.y);if(pointer)pointer.moved=true;return;}
  }
  if (!event.isPrimary || event.button !== 0) return;
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, moved: false };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', event => {
  if(touches.has(event.pointerId))touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
  if(touches.size===2) {
    const [a,b]=[...touches.values()],distance=Math.hypot(a.x-b.x,a.y-b.y),rect=canvas.getBoundingClientRect();
    if(pinchDistance>0&&distance>0)renderer.zoomAt((a.x+b.x)/2-rect.left,(a.y+b.y)/2-rect.top,distance/pinchDistance);
    pinchDistance=distance;return;
  }
  if (!pointer || pointer.id !== event.pointerId) return;
  if (Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 6) pointer.moved = true;
  if (pointer.moved) renderer.pan(event.clientX - pointer.x, event.clientY - pointer.y);
  pointer.x = event.clientX; pointer.y = event.clientY;
});
canvas.addEventListener('pointerup', event => {
  if(touches.has(event.pointerId)) {
    touches.delete(event.pointerId);
    if(pinchDistance) {pinchDistance=0;pointer=null;touches.clear();if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);return;}
  }
  if (!pointer || pointer.id !== event.pointerId) return;
  if (!pointer.moved) {
    const rect = canvas.getBoundingClientRect(), p = renderer.screenToWorld(event.clientX - rect.left, event.clientY - rect.top);
    const hit = game.nearestEntity(p.x, p.y, 24 / renderer.scale);
    if (hit?.type === 'delivery') select(hit.id);
    else if (hit?.type === 'courier') {
      game.selectedCourierId = hit.id;
      game.selectedDeliveryId = game.courierById(hit.id)?.deliveryId ?? null;
      const selected=game.deliveryById(game.selectedDeliveryId);
      if(selected&&queueFilter!=='all'&&selected.status!==queueFilter)queueFilter='all';
      render();
    }
  }
  pointer = null; if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
});
canvas.addEventListener('pointercancel', () => { pointer = null;touches.clear();pinchDistance=0; });
canvas.addEventListener('lostpointercapture', event => {if(pointer?.id===event.pointerId)pointer=null;touches.delete(event.pointerId);if(touches.size<2)pinchDistance=0;});
window.addEventListener('keydown', event => {
  if (!game) return;
  const radio = event.target.closest?.('[data-radio]');
  // Holding Enter generates repeated native clicks. Sending must always
  // require a new key press, even when the preview updates under focus.
  if ((radio || event.target.id === 'advance') && event.repeat && event.key === 'Enter') event.preventDefault();
  if (event.defaultPrevented || event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest?.('input,textarea,select,[contenteditable=true]') || dialogs.some(id => $(id).open)) return;
  if (['1', '2', '3'].includes(event.key) && !event.shiftKey && !document.querySelector('dialog[open]')) {
    const button = document.querySelectorAll('[data-radio]')[Number(event.key) - 1];
    if (!button.disabled && button.getClientRects().length) {
      event.preventDefault();
      button.focus({preventScroll:true});
      button.scrollIntoView({block:'nearest',behavior:'instant'});
      button.click();
    }
    return;
  }
  if (!broadcastDraft && !event.shiftKey && !document.querySelector('dialog[open]')) {
    if (event.key === 'n') {event.preventDefault();showNextUnsent();return;}
    if (event.key === 'j' && !$('#advance').hidden) {event.preventDefault();$('#advance').click();return;}
  }
  const queued = event.target.closest?.('.job-select');
  if (queued && ['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
    event.preventDefault();
    const jobs = [...document.querySelectorAll('.job-card:not([hidden]) .job-select')];
    const index = jobs.indexOf(queued) + (event.key === 'ArrowUp' ? -1 : 1);
    const target = event.key === 'Home' ? jobs[0] : event.key === 'End' ? jobs.at(-1) : jobs[index];
    if (target) {
      select(target.closest('.job-card').dataset.job, true);
      target.focus();
    }
    return;
  }
  if (radio && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault();
    const buttons = [...document.querySelectorAll('[data-radio]:enabled')];
    const next = buttons[buttons.indexOf(radio) + (event.key === 'ArrowLeft' ? -1 : 1)];
    if (next) {
      next.focus();
      if (broadcastDraft?.channel !== next.dataset.radio) previewOrBroadcast(next.dataset.radio);
    }
    return;
  }
  if (event.key === 'Escape' && broadcastDraft) {
    const button = document.querySelector('[data-radio=' + broadcastDraft.channel + ']');
    $('#cancel-preview').click();
    button.focus();
    return;
  }
  if (event.key === ' ' && event.target.closest?.('button,a,summary')) return;
  if (event.key === ' ') { event.preventDefault(); $('#pause').click(); }
  if (event.key === '+' || event.key === '=') zoom(1.2);
  if (event.key === '-') zoom(1 / 1.2);
  if (event.key === '0') $('#fit-map').click();
  if (event.key === 'Escape') { game.selectedDeliveryId = game.selectedCourierId = null; render(); }
});
function pauseForInterruption() {
  if (!game || !saveEnabled) return;
  // Closing a help panel after returning from another window must not
  // silently restart the clock, even if the panel paused it first.
  helpWasPaused = soundWasPaused = radioWasPaused = wellbeingWasPaused = true;
  if (!game.paused) act({type:'pause', paused:true});
  else saveShift();
  audio.suspend();
}
document.addEventListener('visibilitychange', () => {
  if (!game) return;
  accumulator = 0; lastTime = performance.now();
  if (document.hidden) pauseForInterruption();
  else if ($('#intro').open) updateDaily();
  else if (saveEnabled) { game.flash('The desk paused while you were away. Resume when ready.', 8); render(); }
});
window.addEventListener('pagehide', pauseForInterruption);
window.addEventListener('send-it:pause-and-save', pauseForInterruption);
const params = new URLSearchParams(location.search);
try {
  const inner=params.get('city')==='inner-ring';
  text('#loading-detail',inner?'Loading the Inner Ring street map.':'Loading Berlin’s complete street map. The first visit may take a moment.');
  city=await (inner?loadInnerRing:loadBerlinCity)({signal:AbortSignal.timeout(120000)});
  performance.mark('send-it:city-loaded');
  text('#scope-name',inner?'⌁ BERLIN · INNER RING':'⌁ BERLIN · FULL CITY');
  text('#scope-eyebrow',inner?'BERLIN / INNER RING':'BERLIN / FULL CITY');
  text('#map-credits',inner?'© OpenStreetMap · Berlin Open Data':'Berlin Open Data');
  $('#map-credits').title = 'Map sources, attribution and accuracy';
  $('#region-view').options[0].textContent=inner?'Whole Inner Ring':'Whole Berlin';
  text('#scope-link',inner?'Explore the full city':'Play the original Inner Ring');$('#scope-link').href=inner?'?city=berlin':'?city=inner-ring';
  text('#city-summary',`${city.metadata.areaKm2.toLocaleString()} km² · ${city.regions.length} official localities · one connected operating map`);
  $('#start-region-field').hidden=inner;
  if(inner)text('#scope-help','This original scenario operates inside the S41 / S42 Ringbahn. Map views change the camera without changing the operating area.');
  for(const region of city.regions) {
    const option=document.createElement('option');option.value=region.id;option.textContent=region.name;$('#region-view').append(option);
    if(!inner&&region.depot!=null)$('#start-region').append(option.cloneNode(true));
  }
  if([...$('#start-region').options].some(o=>o.value===params.get('district')))$('#start-region').value=params.get('district');
  for(const control of document.querySelectorAll('button,select')) control.disabled=false;
  $('#shift-length').value = Object.hasOwn(SHIFT_MODES, params.get('mode')) ? params.get('mode') : 'training';
  $('#prepare-shift').dataset.start = $('#shift-length').value;
  const requestedRuleset=params.get('ruleset');
  const ruleset=(inner?['berlin-dispatch-v2',GEOGRAPHIC_RULESET]:FULL_CITY_RULESETS).includes(requestedRuleset)?requestedRuleset:undefined;
  const puzzle=!inner && (PUZZLES.find(p=>p.id===params.get('puzzle')) ??
    (ruleset===PUZZLE_RULESET && puzzleBySeed(params.get('seed'))));
  const advanced = !inner && ADVANCED_SHIFTS.find(shift => shift.id === params.get('advanced'));
  const profile = advancedByRuleset(ruleset);
  let today;
  if (!inner && params.get('daily') === 'challenge') {
    try { today = dailyChallenge(city.regions); }
    catch (error) { console.warn('Daily challenge unavailable', error); }
  }
  const ride = today || advanced;
  if(puzzle)begin('training',puzzle.seed,puzzle.district,null,PUZZLE_RULESET);
  else if (ride) begin(ride.mode, ride.seed, ride.district, null, ride.ruleset);
  else if (profile) begin(profile.mode, params.get('seed') || profile.seed,
    $('#start-region').value === 'citywide' ? profile.district : $('#start-region').value, null, profile.ruleset);
  else begin($('#shift-length').value,params.get('seed') || createSeed(),undefined,null,ruleset===PUZZLE_RULESET?undefined:ruleset);
  $('.setup-bike').replaceChildren(createBikeIconElement('cargo'));
  checkSavedShift();
  updateDaily();
  $('#map-loading').hidden=true;$('#intro').showModal();performance.mark('send-it:desk-ready');requestAnimationFrame(frame);
} catch(error) {
  console.error('Berlin map startup failed',error);
  $('#map-loading').hidden=true;
  $('#fatal-error').hidden=false;
  $('#fatal-message').textContent='The Berlin map could not load. Check your connection and reload; this desk needs its local city data.';
}
