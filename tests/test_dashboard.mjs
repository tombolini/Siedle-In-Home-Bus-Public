import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
const source = await readFile(new URL('../firmware/packages/dashboard.js', import.meta.url), 'utf8');
const { entityPath, isOn, activityParts, canUnlock, MODES, german, modeLabel, modeSettingsVisible } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
test('name-based ESPHome paths retain case and encode reserved characters', () => {
  assert.equal(entityPath('button/Door opener'), '/button/Door%20opener');
  assert.equal(entityPath('number/Door station address'), '/number/Door%20station%20address');
  assert.equal(entityPath('switch/Entrance & side'), '/switch/Entrance%20%26%20side');
});
test('unlock fails closed for missing/disabled/offline/busy state', () => {
  const on={state:'ON',value:true}, off={state:'OFF',value:false}, button={id:'button/Door opener'};
  assert.equal(canUnlock(true,on,button,false),true);
  for (const args of [[false,on,button,false],[true,off,button,false],[true,undefined,button,false],[true,on,undefined,false],[true,on,button,true]]) assert.equal(canUnlock(...args),false);
  assert.equal(isOn({state:'OFF',value:false}),false);
});
test('restoring settings preserves active timer unless its mode or duration changes', async () => {
  const {restoreModePlan}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  assert.deepEqual(restoreModePlan('Once','Once',['switch/Auto open Monday']),{preserveMode:true,needsActivation:false,modeAfter:'Once'});
  assert.equal(restoreModePlan('Party','Party',['number/Once mode timeout']).preserveMode,true);
  for(const [current,desired,ids] of [['Once','Once',['number/Once mode timeout']],['Party','Party',['number/Party mode duration']],['Off','Once',[]],['Once','Party',[]]]) {
    assert.deepEqual(restoreModePlan(current,desired,ids),{preserveMode:false,needsActivation:true,modeAfter:'Off'});
  }
  assert.deepEqual(restoreModePlan('Once','Schedule',[]),{preserveMode:false,needsActivation:false,modeAfter:'Schedule'});
});
test('activity preserves complete human-readable messages', () => {
  assert.deepEqual(activityParts('18:35:23 - Unlock requested - your handset'), {time:'18:35:23',message:'Unlock requested - your handset'});
  assert.deepEqual(activityParts('+45s - Doorbell rang - entrance'),{time:'+45s',message:'Doorbell rang - entrance'});
  assert.deepEqual(activityParts('No activity since restart'),{time:'',message:'No activity since restart'});
});

test('German labels preserve original protocol option values and entity paths', () => {
  assert.deepEqual(MODES.map(m => m.value), ['Off', 'Once', 'Party', 'Schedule']);
  assert.deepEqual(MODES.map(m => m.label), ['Aus', 'Einmal', 'Party', 'Zeitplan']);
  assert.equal(modeLabel('Schedule'), 'Zeitplan');
  assert.equal(german('Door opener enabled'), 'Türöffnung erlauben');
  assert.equal(entityPath('switch/Door opener enabled'), '/switch/Door%20opener%20enabled');
  assert.equal(german('Unlock requested - your handset'), 'Am Haustelefon geöffnet');
  assert.equal(german('Unlock: Cancelled: door opener disabled'), 'Abgebrochen: gesperrt');
  assert.equal(german('Addresses learned: entrance 16, handset 20'), 'Adressen gelernt: Türstation 16, Haustelefon 20');
  assert.equal(german('<img src=x onerror=alert(1)>'), '<img src=x onerror=alert(1)>');
});
test('mode-specific settings are shown only for the selected mode', () => {
  const fields = ['Once mode timeout', 'Party mode duration', 'Auto open from', 'Auto open until'];
  assert.deepEqual(fields.filter(name => modeSettingsVisible(name, 'Off')), []);
  assert.deepEqual(fields.filter(name => modeSettingsVisible(name, 'Once')), ['Once mode timeout']);
  assert.deepEqual(fields.filter(name => modeSettingsVisible(name, 'Party')), ['Party mode duration']);
  assert.deepEqual(fields.filter(name => modeSettingsVisible(name, 'Schedule')), ['Auto open from', 'Auto open until']);
});
test('WiFi strength keeps the numerical reading independent of the visual label', async () => {
  const {wifiStrength}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  assert.deepEqual(wifiStrength(-35),{bars:4,label:'Sehr gut'});
  assert.deepEqual(wifiStrength(-65),{bars:2,label:'Ausreichend'});
  assert.deepEqual(wifiStrength(undefined),{bars:0,label:'Unbekannt'});
});

test('startup distinguishes unknown ringing data from confirmed empty state', async () => {
  const {lastRingText,mergeStartupStates,parseHistoryPage}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  assert.equal(lastRingText(undefined),'Lade…');assert.equal(lastRingText({state:'NA'}),'Lade…');
  assert.equal(lastRingText({state:''}),'Noch nicht geklingelt');
  assert.notEqual(lastRingText({state:'2025-01-13T09:00:00Z'}),'Noch nicht geklingelt');
  const states=new Map([['sensor/Rings today',{value:4}]]);
  mergeStartupStates(states,{'sensor/Rings today':{value:3},'text_sensor/Last ring':{state:'2025-01-13T09:00:00Z'}},1000);
  assert.equal(states.get('sensor/Rings today').value,4);assert.equal(states.get('text_sensor/Last ring').receivedAt,1000);
  assert.deepEqual(parseHistoryPage(['19.11. 13:15 - Doorbell rang - entrance']),['19.11. 13:15 - Doorbell rang - entrance']);
  for(const invalid of [{},null,Array(25).fill('x'),['x'.repeat(256)],[42]])assert.throws(()=>parseHistoryPage(invalid));
});

test('paginated history retries one changed snapshot and never mixes revisions',async()=>{
  const {readHistorySnapshot}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  for(const boundary of [2,3,4]){
    let calls=0,revision=1;
    const result=await readHistorySnapshot(async page=>{
      calls++;if(calls===boundary)revision=2;
      return {revision:String(revision),entries:[revision+':'+page]};
    });
    assert.deepEqual(result,['2:1','2:2','2:3','2:4']);assert.equal(calls,boundary+4);
  }
});
test('continuous history changes fail boundedly instead of retrying forever',async()=>{
  const {readHistorySnapshot}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  let calls=0;
  await assert.rejects(readHistorySnapshot(async()=>({revision:String(++calls),entries:[]})),/während des Ladens geändert/);
  assert.equal(calls,4);
});

test('restart history explains numeric causes and keeps unknown causes explicit',()=>{
  assert.equal(german('Device restarted, reason: reset=3, boot=1'),'Software-Neustart · Gerätestart 1');
  assert.equal(german('Device restarted, reason: reset=9, boot=2'),'Unterspannung · Gerätestart 2');
  assert.equal(german('Device restarted, reason: reset=99, boot=3'),'Neustartgrund 99 · Gerätestart 3');
});

test('addressed unlock sequences show observed span and never merge different or unknown sources',async()=>{
 const {groupUnlocks,unlockSequenceText}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const rx=(time,address=20,own='another')=>`${time} - Unlock requested - ${own} handset, address: ${address}, entrance: 16`;
 const entries=[rx('21.11. 17:06:16'),rx('21.11. 17:06:13')];
 const grouped=groupUnlocks(entries);assert.equal(grouped.length,1);assert.equal(grouped[0].duration,3);
 assert.match(unlockSequenceText(grouped[0]),/Adresse 20.*2 Öffnungsbefehle über 3 s/);
 assert.equal(groupUnlocks([entries[0],rx('21.11. 17:06:13',21)]).length,2);
 assert.equal(groupUnlocks([entries[0],rx('21.11. 17:06:11')]).length,2);
 assert.equal(groupUnlocks([entries[0],'21.11. 17:06:14 - Doorbell rang - entrance',entries[1]]).length,3);
 assert.equal(groupUnlocks(['21.11. 17:06:16 - Unlock requested - another handset','21.11. 17:06:13 - Unlock requested - another handset']).length,2);
 assert.equal(groupUnlocks([rx('22.11. 00:00:01'),rx('21.11. 23:59:58')])[0].duration,3);
 assert.equal(groupUnlocks([rx('+13s',20,'your'),rx('+10s',20,'your')])[0].duration,3);
 assert.equal(groupUnlocks([rx('+13s (previous boot)'),rx('+10s (previous boot)')]).length,2);
});

test('background snapshot replaces cached values while preserving concurrent live updates',async()=>{
 const {mergeStartupStates}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const map=new Map([
  ['switch/Door opener enabled',{state:'ON',value:true,liveRevision:2,confirmedSession:0}],
  ['text_sensor/Last ring',{state:'new live ring',liveRevision:4,confirmedSession:1}]
 ]);
 mergeStartupStates(map,{'switch/Door opener enabled':{state:'OFF'},'text_sensor/Last ring':{state:'old cached ring'}},100,{afterRevision:3,session:1});
 assert.equal(map.get('switch/Door opener enabled').state,'OFF');
 assert.equal(map.get('switch/Door opener enabled').confirmedSession,1);
 assert.equal(isOn(map.get('switch/Door opener enabled')),false);
 assert.equal(map.get('text_sensor/Last ring').state,'new live ring');
});
