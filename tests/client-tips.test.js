import test from 'node:test';
import assert from 'node:assert/strict';
import { previewKey } from '../src/broadcast-preview.js';
import { bookRoute, payClientTip, tipState, tipDeck, planTip } from '../src/client-tips.js';
import { tipLine } from '../src/opportunity-desk.js';
import { collectPostcard, postcardFor } from '../src/shift-postcard.js';
import { ADVANCED_SHIFTS, CLASSIC_ADVANCED_SHIFTS, advancedByRuleset } from '../src/advanced-shifts.js';

function setup(kind, amount = 40) {
  const legs = kind === 'express' ? ['single'] : ['out', 'back'];
  const jobs = ['single', 'out', 'back'].map((leg,i) => ({ id:'d' + i, leg, specialRun:1, status:'waiting' }));
  const run = { jobs: jobs.map(j => ({leg:j.leg,jobId:j.id})), tip: { kind, by:30, amount, legs } };
  const crew = ['Kira','Mauro','Brian'].map((name,i) => ({ id:'c' + i, name, completed:1 }));
  const game = {
    ruleset:'berlin-dispatch-v10', mode:'standard', clientTips:true, fullCity:true, startRegion:'mitte', seed:'STAMPS',
    completed:30, config:{target:26}, bestChain:9, outcome:'success',
    cash:10, startingCash:10, score:0, elapsed:11, opportunities:[run], deliveries:jobs, couriers:crew,
    deliveryById:id=>jobs.find(j=>j.id===id), courierById:id=>crew.find(r=>r.id===id),
    dispatchLog:[], logDispatch(...args){ this.dispatchLog.push(args); }
  };
  return {game, run, jobs, crew};
}

test('Express pays at handover including the cutoff tick, once, independently of concessions', () => {
  for (const [seconds, paid] of [[29,64],[30,64],[30+1/60,0]]) {
    const {game,run,jobs:[job]}=setup('express',64);
    Object.assign(job, { status:'claimed', deadlineAt:70, extended:true, reward:17, bonusPaid:5 });
    assert.equal(payClientTip(game, job),0);
    Object.assign(job, { status:'completed', completedAt:seconds });
    game.elapsed=seconds;
    assert.equal(payClientTip(game,job),paid);
    assert.equal(payClientTip(game,job),0);
    assert.equal(tipState(game,run), paid ? 'paid' : 'expired');
    assert.equal(game.cash,10+paid);
    assert.equal(job.reward,17);
    assert.equal(game.dispatchLog.length,paid ? 1 : 0);
    assert.equal(game.score,paid*10);
  }
});

test('pair settlement uses both actual riders, even in reverse completion order, never invitations', () => {
  for (const kind of ['team','soloist']) for (const same of [true,false]) {
    const {game,run,jobs:[solo,out,back]}=setup(kind);
    Object.assign(solo,{status:'completed',courierId:'c2'});
    Object.assign(back,{status:'completed',courierId:'c0'});
    assert.equal(payClientTip(game,back),0);
    Object.assign(out,{status:'claimed',preferredRiderId:same?'c1':'c0',courierId:same?'c0':'c1'});
    assert.equal(payClientTip(game,solo),0);
    const matches=same===(kind==='soloist');
    assert.equal(tipState(game,run),matches?'open':'mismatch');
    out.status='completed';
    assert.equal(payClientTip(game,out),matches?40:0);
    assert.equal(payClientTip(game,back),0);
    assert.equal(tipState(game,run),matches?'paid':'mismatch');
    assert.equal(game.cash,matches?50:10);
  }
});

test('passing a required leg or failing on tour ends only its own tip', () => {
  for (const status of ['passed','failed']) {
    const {game,run,jobs:[,out,back]}=setup('team');
    out.status=status;
    Object.assign(back,{status:'completed',courierId:'c0'});
    assert.equal(payClientTip(game,back),0);
    assert.equal(tipState(game,run),'missed');
    assert.match(tipLine(game,run),/tip missed/);
  }
});

test('the preview names the qualifying rider or the express risk without deciding the result', () => {
  const {game,run,jobs:[,out,back],crew}=setup('soloist');
  Object.assign(out,{status:'claimed',courierId:'c1'});
  const before=JSON.stringify(game);
  assert.match(tipLine(game,run,back,{rider:crew[0]}), /Mauro needs Return · Try an invitation/);
  assert.match(tipLine(game,run,back,{rider:crew[1]}), /Looks possible/);
  assert.equal(JSON.stringify(game),before);
  const sprint=setup('express');
  const lead=sprint.crew[0];
  const forecast={rider:lead,rows:[{rider:lead,finishIn:20}]};
  assert.match(tipLine(sprint.game,sprint.run,sprint.jobs[0],forecast), /19s · Likely too late/);
  assert.equal(tipState(sprint.game,sprint.run),'open');
  const key = () => previewKey(sprint.jobs[0], 'open', forecast, sprint.game);
  const draft = key();
  sprint.game.elapsed++;
  assert.equal(key(),draft);
  sprint.game.elapsed=31;
  assert.notEqual(key(),draft);
});

test('a deterministic deck preserves the opening and adapts to a disconnected or departed partner', () => {
  const { game, crew } = setup('team');
  assert.deepEqual(tipDeck({...game,clientTips:false}),[]);
  const deck=tipDeck(game);
  assert.deepEqual(deck,tipDeck(game));
  assert.equal(deck[0],null);
  assert.deepEqual(deck.slice(1,4).sort(),['express','soloist','team']);
  for (const c of crew) Object.assign(c,{stops:[],radioOn:true,baseSpeed:8,fatigue:0});
  Object.assign(game,{ nodeById:()=>({x:0,y:0}),routeTravelCost:()=>Infinity,courierETA:()=>0 });
  const plan=()=>planTip(game,{request:'team',kind:'freight'},{anchor:crew[0],ready:1},8);
  assert.equal(plan().kind,'soloist');
  game.routeTravelCost=()=>50;
  assert.equal(plan().kind,'team');
  crew[1].offDuty=true;
  crew[2].radioOn=false;
  assert.equal(plan().kind,'soloist');
});

test('two actual tips earn the new stamp in full shifts only, and past challenges retain their goals', () => {
  const {game,jobs}=setup('team');
  assert.equal(postcardFor(game).stamps[1].earned,false);
  for (const job of jobs.slice(0,2)) Object.assign(job,{status:'completed',clientTip:40});
  const card=postcardFor(game);
  assert.equal(card.stamps[1].id,'tips');
  assert.equal(card.stamps[1].earned,true);
  assert.deepEqual(collectPostcard([],card),[card]);
  assert.equal(postcardFor({...game,mode:'training'}).stamps[1].id,'flow');
  assert.equal(postcardFor({...game,ruleset:'berlin-dispatch-v9'}).stamps[1].id,'flow');
  for(const [i,shift] of CLASSIC_ADVANCED_SHIFTS.entries()){
    assert.equal(advancedByRuleset(shift.ruleset).goal,[530,510,520][i]);
    assert.notEqual(shift.ruleset,ADVANCED_SHIFTS[i].ruleset);
  }
});

test('only acceptance closes a competing plan, including its future pickup, without charging reputation', () => {
  for (const leg of ['single','out','back']) {
    const { game,run,jobs }=setup('team');
    game.reputation=100;
    const invalidated=[];
    game.invalidateDeliberations=id=>invalidated.push(id);
    if (leg==='single') delete run.jobs[2].jobId;
    const chosen=jobs.find(j=>j.leg===leg);
    for(const j of jobs) j.called=true;
    bookRoute(game,chosen);
    assert.equal(run.booked,undefined);
    chosen.status='claimed';
    bookRoute(game,chosen);
    bookRoute(game,chosen);
    const solo=leg==='single';
    assert.equal(run.booked,solo?'solo':'pair');
    assert.deepEqual(invalidated,[solo?'d1':'d0']);
    assert.equal(jobs[solo?1:0].called,false);
    assert.equal(jobs[solo?1:0].clientClosed,true);
    assert.equal(Boolean(run.jobs[2].closed),solo);
    assert.equal(tipState(game,run),solo?'declined':'open');
    assert.equal(game.reputation,100);
  }
});
