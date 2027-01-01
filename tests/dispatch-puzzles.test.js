import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BerlinPlaytest, FIXED_STEP, replayRun } from '../src/game-berlin-playtest.js';
import { decodeInnerRing } from '../src/inner-ring-city.js';
import { PUZZLES, PUZZLE_RULESET, netEarnings } from '../src/dispatch-puzzles.js';
import { ADVANCE_LIMIT, advanceToEvent, canAdvance, nextUnsent } from '../src/desk-advance.js';
import { challengeText, collectPostcard, makeChallengeURL, postcardFor } from '../src/shift-postcard.js';
import { rewindPuzzle } from '../src/puzzle-rewind.js';
import { jobState } from '../src/desk-state.js';

const city = decodeInnerRing(JSON.parse(readFileSync(new URL('../generated/berlin-city.json', import.meta.url))));
const create = p => new BerlinPlaytest({ city, ruleset: PUZZLE_RULESET, seed:p.seed, startRegion:p.district });
function send(g, index, rider) {
  const d = g.deliveries[index];
  if (!d || d.status !== 'waiting' || d.called) return;
  if (rider) assert.ok(g.dispatch({type:'prefer', jobId:d.id, riderId:g.couriers.find(c => c.name === rider).id}));
  assert.ok(g.dispatch({type:'radio', jobId:d.id, channel:'open'}));
}

function finish(g, respond = () => {}) {
  for (let i=0; i<32 && !g.gameOver; i++) {
    const event=advanceToEvent(g);
    assert.ok(event.seconds > 0 && event.seconds <= ADVANCE_LIMIT + 1e-8);
    assert.ok(g.paused && !g.upgradePending);
    if (!g.gameOver) respond(g, event);
  }
  assert.ok(g.gameOver);
  assert.equal(advanceToEvent(g), null);
  assert.equal(g.radioUsed(), 0);
  assert.equal(g.failed, 0);
  return g;
}

for (const p of PUZZLES) {
  test(p.name + ' rewards deliberate calls over broadcasting the entire queue', () => {
    const all = create(p);
    const open = g => g.deliveries.forEach((job,i) => {if (g.radioUsed() < g.radioSlots) send(g,i);});
    open(all);
    finish(all, open);
    assert.equal(all.outcome,'target-missed');
    assert.equal(netEarnings(all), {encore:48,soundcheck:50,'night-market':21}[p.id]);
    assert.equal(all.reputation,100);
    const passed = all.deliveries.find(job => job.status === 'passed');
    assert.equal(jobState(all,passed).terminal,true);
    assert.equal(passed.called,false);

    const g=create(p);
    assert.equal(netEarnings(g),0);
    assert.equal(canAdvance(g),false);
    assert.ok(g.deliveries.every(d => g.deliveryFeasibility(d).best));
    assert.ok(g.dispatch({type:'speed',speed:2}));
    if (p.id === 'encore') {send(g,1);send(g,2);}
    if (p.id === 'soundcheck') send(g,2,'Kira');
    if (p.id === 'night-market') {send(g,1,'Brian');send(g,2,'Mauro');}
    const arrivals=[];
    finish(g, (game, event) => {
      if(event.newJob)arrivals.push(game.elapsed);
      if(p.id === 'soundcheck') {
        send(g,3);
        if(g.deliveries[3]?.status === 'claimed') send(g,1);
      }
      if(p.id === 'night-market') {send(g,3);send(g,4);send(g,5);}
    });
    assert.deepEqual(arrivals.map(t => Math.round(t)), p.jobs.filter(j=>j.at>0).map(j=>j.at));
    assert.equal(g.outcome,'success');
    assert.equal(netEarnings(g),p.gold);
    const card=postcardFor(g);
    assert.equal(card.stamps.filter(s=>s.earned).length,3);
    assert.match(challengeText(g),/€\d+ net/);
    const url = new URL(makeChallengeURL(g,'https://example.test/?old=1'));
    assert.equal(url.searchParams.get('ruleset'),PUZZLE_RULESET);
    assert.equal(url.searchParams.get('district'),p.district);
    assert.equal(url.searchParams.get('seed'),p.seed);
    const record = g.exportRun();
    assert.deepEqual(replayRun(record,{city}).exportRun(),record);
    const id = p.id === 'encore' ? 'd2' : 'd3';
    const branch = rewindPuzzle(g,id,city);
    assert.ok(branch.paused && !branch.gameOver);
    assert.equal(branch.selectedDeliveryId,id);
    assert.equal(branch.deliveryById(id).called,false);
    assert.equal(branch.actions.length,record.actions.findIndex(a=>a.jobId===id));
    assert.deepEqual(g.exportRun(),record);
    assert.equal(rewindPuzzle(branch,id,city),null);
    assert.equal(rewindPuzzle(g,'unknown',city),null);
    const saved=collectPostcard(collectPostcard([],card),postcardFor(all));
    assert.deepEqual(saved,[card]);
  });
}

test('Encore admits a second itinerary by trading fee for time', () => {
  const g=create(PUZZLES[0]);
  send(g,1);
  assert.equal(advanceToEvent(g).reason,'claim');
  assert.ok(g.dispatch({type:'client-call',jobId:'d0'}));
  send(g,0);
  finish(g);
  assert.equal(netEarnings(g),56);
  assert.equal(g.outcome,'success');
  assert.deepEqual(postcardFor(g).stamps.map(s=>s.earned),[true,false,true]);
  assert.equal(g.shiftReview().feesConceded,10);
});

test('passing a live bonus offer frees its slot without refunding the bonus', () => {
  const g=create(PUZZLES[0]);
  assert.ok(g.dispatch({type:'bonus',jobId:'d0'}));
  g.dispatch({type:'pause',paused:false});
  while(g.elapsed<33)g.update(FIXED_STEP);
  send(g,0);
  finish(g);
  assert.equal(g.shiftReview().passed,3);
  assert.equal(g.reputation,100);
  assert.equal(netEarnings(g),-5);
});

test('a puzzle identifier never silently changes an ordinary seed, duration or region', () => {
  const options = {city,seed:'ENCORE',startRegion:'mitte'};
  const g=new BerlinPlaytest(options);
  assert.equal(g.puzzle,undefined);
  assert.equal(g.config.arrivals,120);
  for(const changes of [{seed:'missing'}, {startRegion:'kreuzberg'}, {mode:'standard'}])
    assert.throws(()=>new BerlinPlaytest({...options,ruleset:PUZZLE_RULESET,...changes}),/puzzle opening/);
});

test('ordinary clock waits for fresh offers and advances without losing a replay tick', () => {
  const g=new BerlinPlaytest({city,seed:'BERLIN-1',startRegion:'mitte',mode:'training'});
  const before=g.exportRun();
  assert.ok(nextUnsent(g));
  assert.equal(advanceToEvent(g),null);
  assert.deepEqual(g.exportRun(),before);
  send(g,0);send(g,1);
  assert.equal(advanceToEvent(g).reason,'claim');
  let result;
  for(let i=0;i<10 && !nextUnsent(g);i++)result=advanceToEvent(g);
  assert.equal(result.reason,'spawn');
  assert.equal(result.newJob,nextUnsent(g).id);
  assert.equal(advanceToEvent(g),null);
  const record=g.exportRun();
  assert.deepEqual(replayRun(record,{city}).exportRun(),record);
});

test('a long quiet interval stops at the limit, an upgrade, or a rolled-over warning', () => {
  for (const speed of [1,2]) {
    const mock={ speed,dispatchLog:Array(300).fill({action:'call'}), deliveries:[], elapsed:0, tick:1,
      activeDeliveries:()=>[], dispatch(a){this.paused=a.paused;},
      update(step){this.elapsed+=step*this.speed;} };
    assert.equal(advanceToEvent(mock).reason,'limit');
    assert.ok(Math.abs(mock.elapsed-ADVANCE_LIMIT)<1e-7);
    mock.update=function(){this.dispatchLog.shift();this.dispatchLog.push({action:'rider-warning'});};
    assert.equal(advanceToEvent(mock).reason,'rider-warning');
    mock.update=function(){this.upgradePending=true;};
    assert.equal(advanceToEvent(mock).reason,'upgrade');
    assert.equal(advanceToEvent(mock),null);
  }
});

test('the first volunteer releases a slot even with unsent work on a full radio', () => {
  const g=new BerlinPlaytest({city,seed:'BERLIN-1',startRegion:'citywide',mode:'standard'});
  send(g,0);send(g,1);send(g,2);
  assert.equal(nextUnsent(g).id,'d3');
  assert.equal(g.radioUsed(),3);
  const event=advanceToEvent(g);
  assert.equal(event.reason,'claim');
  assert.ok(event.jobId);
  assert.ok(g.radioUsed()<3 && g.paused);
  assert.equal(canAdvance(g),false);
});
