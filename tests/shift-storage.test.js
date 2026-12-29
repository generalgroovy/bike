import test from 'node:test';
import assert from 'node:assert/strict';
import { BerlinPlaytest, replayRun } from '../src/game-berlin-playtest.js';
import { ShiftStorage, hasProgress, restoreSelection } from '../src/shift-storage.js';

function setup() {
  const game = new BerlinPlaytest({seed:'RECOVER'});
  const data = new Map(), city = game.exportRun().city;
  const storage = { getItem:key=>data.get(key) ?? null, setItem:(key,value)=>data.set(key,value), removeItem:key=>data.delete(key) };
  const make = () => new ShiftStorage(city, () => storage);
  const slot = make();
  assert.equal(slot.load(), 'empty');
  return {game, city, make, slot, storage, data};
}

test('resume includes committed offers before time starts, excluding previews and housekeeping', () => {
  const {game, city, slot, make} = setup();
  game.dispatch({type:'pause',paused:true});
  assert.equal(slot.save(game,0),'empty');
  const blank = game.exportRun();
  for (const type of ['radio','prefer','bonus','client-call']) {
    const record = {...blank,actions:[{type}]};
    assert.ok(hasProgress(record,city));
    assert.ok(!hasProgress(record,'other-city'));
    assert.ok(!hasProgress({...record,review:{outcome:'success'}},city));
  }
  assert.ok(!hasProgress({...blank,actions:[null,{type:'radio',accepted:false}]},city));
  game.dispatch({type:'bonus',jobId:'d0'});
  game.dispatch({type:'radio',jobId:'d0',channel:'open'});
  assert.equal(slot.save(game,100), 'saved');
  const fresh = make();
  assert.equal(fresh.load(),'ready');
  assert.deepEqual(replayRun(fresh.record).exportRun(), game.exportRun());
  assert.equal(fresh.record.selectedJob,'d0');
  assert.ok(!Object.hasOwn(game.exportRun(),'selectedJob'));
});

test('restore only focuses an active parcel and supports earlier replay-only records', () => {
  const game = { selectedDeliveryId:'d1', activeDeliveries:()=>[{id:'d0'},{id:'d1'},{id:'d2'}] };
  assert.equal(restoreSelection(game,{selectedJob:'d2'}),'d2');
  assert.equal(restoreSelection(game,{}),'d1');
  assert.equal(restoreSelection(game,{selectedJob:'d9'}),'d0');
  assert.equal(restoreSelection({...game,activeDeliveries:()=>[]},{}),null);
});

test('storage denial throttles retries, keeps the prior save and recovers on the next action', () => {
  const {game,slot,storage,data} = setup();
  game.dispatch({type:'bonus',jobId:'d0'});
  const set = storage.setItem;
  let attempts = 0;
  storage.setItem = () => { attempts++; throw Error('quota'); };
  assert.equal(slot.save(game,0),'unavailable');
  for(let t=10;t<5000;t+=10)assert.equal(slot.save(game,t,true),null);
  assert.equal(attempts,1);
  assert.equal(data.size,0);
  assert.equal(slot.record,null);
  storage.setItem = set;
  assert.equal(slot.save(game,4999),'saved');
  assert.equal(slot.save(new BerlinPlaytest({seed:'FRESH'}),5000),'preserved');
  assert.equal(slot.record.seed,game.seed);
  const denied = new ShiftStorage('blocked',()=>{throw Error('denied');});
  assert.equal(denied.load(),'unavailable');
  assert.equal(denied.save(game,0),'unavailable');
});

test('stale tabs cannot overwrite a different save or remove it at closing', () => {
  const {game,make,slot,data} = setup();
  const other = make();
  other.load();
  game.dispatch({type:'bonus',jobId:'d0'});
  assert.equal(slot.save(game,1),'saved');
  const retained = data.get(slot.key);
  assert.equal(other.save(game,2),'conflict');
  game.finishShift('target-missed');
  assert.equal(other.save(game,3),'conflict');
  assert.equal(data.get(slot.key),retained);
  assert.equal(slot.save(game,4),'finished');
  assert.equal(data.size,0);
});
