import {JSDOM} from 'jsdom';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import test from 'node:test';
const source=(await readFile(new URL('../firmware/packages/dashboard.js',import.meta.url),'utf8')).replace(/^export /gm,'');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const storedRing='2025-01-13T09:00:00Z';
const history=['13.01. 10:00:00 - Doorbell rang - entrance','12.01. 08:00:00 - Unlock requested - your handset'];
function fixture({startup,failHistory=false,historyRevision=()=> '1',entries=history,cachedView,healthAck}={}) {
  const dom=new JSDOM('<!doctype html><html><head></head><body></body></html>',{url:'http://siedle.test/',runScripts:'outside-only'});
  const w=dom.window, requests=[], downloads=[];
  w.HTMLElement.prototype.scrollIntoView=function(){};
  const baseNow=Date.now();let offset=0;const intervals=[];
  w.Date.now=()=>baseNow+offset;
  const actualInterval=w.setInterval.bind(w);w.setInterval=(fn,ms)=>{intervals.push(fn);return actualInterval(fn,ms);};
  class Events {
    static current;static OPEN=1;
    readyState=1;closed=false;
    constructor(){Events.current=this;this.handlers={};}
    addEventListener(name,fn){this.handlers[name]=fn;}
    emit(name,data){this.handlers[name]?.({data:JSON.stringify(data)});}
    close(){this.closed=true;this.readyState=2;}
  }
  w.EventSource=Events;w.AbortSignal=AbortSignal;
  w.URL.createObjectURL=blob=>{downloads.push(blob);return 'blob:test';};w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){};
  w.fetch=async (path,options={})=>{
    requests.push({path,method:options.method||'GET'});
    if(path==='/siedle/status')return {ok:true,json:()=>typeof startup==='function'?startup():startup||Promise.resolve({uptime:503,boot_count:1,states:{
      'text_sensor/Last ring':{state:storedRing,value:storedRing},
      'text_sensor/Last activity':{state:history[0],value:history[0]},
      'sensor/Rings today':{state:'1',value:1},'text_sensor/Firmware version':{state:'3.8.7',value:'3.8.7'}
    }})};
    if(path.startsWith('/siedle/history/'))return {ok:!failHistory,status:failHistory?404:200,headers:{get:()=>historyRevision(path)},json:async()=>path.endsWith('/1')?entries:[]};
    throw new Error('Unexpected request '+path);
  };
  if(cachedView)w.sessionStorage.setItem('siedle-view-v1',cachedView);
  if(healthAck)w.localStorage.setItem('siedle-health-v1',healthAck);
  w.eval(source);
  return {advance:ms=>{offset+=ms;for(const fn of intervals)fn();},dom,w,events:Events.current,currentEvents:()=>Events.current,requests,downloads,readBlob:blob=>new Promise(resolve=>{const r=new w.FileReader();r.onload=()=>resolve(JSON.parse(r.result));r.readAsText(blob);})};
}
test('reload shows loading, then restored ringing and history before the full event enumeration',async()=>{
  const f=fixture();try{
    assert.equal(f.w.document.getElementById('last-ring').textContent,'Lade…');
    f.events.onopen();await sleep(120);
    assert.notEqual(f.w.document.getElementById('last-ring').textContent,'Noch nicht geklingelt');
    assert.equal(f.w.document.getElementById('rings-today').textContent,'1');
    assert.match(f.w.document.getElementById('activity').textContent,/Geklingelt|geklingelt|Klingel/);
    f.w.document.getElementById('open-history').click();await sleep(80);
    assert.equal(f.w.document.querySelectorAll('#long-history li').length,2);
    assert.equal(f.w.document.getElementById('history-status').textContent,'2 Einträge');
    assert.ok(f.requests.every(r=>r.method==='GET'));
  }finally{f.dom.window.close();}
});
test('a delayed startup snapshot cannot overwrite a newer live ring',async()=>{
  let finish;const pending=new Promise(resolve=>{finish=resolve;});const f=fixture({startup:pending});
  try{
    f.events.onopen();f.events.emit('state',{id:'text_sensor/Last ring',state:'2025-01-13T14:00:00Z'});
    finish({uptime:500,states:{'text_sensor/Last ring':{state:storedRing}}});await sleep(120);
    assert.match(f.w.document.getElementById('last-ring').textContent,/15:00/);
  }finally{f.dom.window.close();}
});
test('failed history export states the read error instead of asserting an empty device history',async()=>{
  const f=fixture({failHistory:true});try{
    f.events.onopen();await sleep(120);f.w.document.getElementById('export-diagnostics').click();await sleep(120);
    const exported=await f.readBlob(f.downloads.at(-1));
    assert.equal(exported.history,null);assert.match(exported.historyError,/404/);
    assert.equal(exported.diagnostics.uptime,503);
  }finally{f.dom.window.close();}
});
test('reconnection discards in-flight responses from the previous connection',async()=>{
  let finish;const pending=new Promise(resolve=>{finish=resolve;});const f=fixture({startup:pending});
  try{
    f.events.onopen();f.events.onerror();f.events.onopen();
    f.events.emit('state',{id:'text_sensor/Last ring',state:'2025-01-13T14:00:00Z'});
    finish({uptime:1,states:{'text_sensor/Last ring':{state:storedRing}}});await sleep(120);
    assert.match(f.w.document.getElementById('last-ring').textContent,/15:00/);
    assert.ok(f.requests.every(r=>r.method==='GET'));
  }finally{f.dom.window.close();}
});

test('live heartbeat recovers a page marked offline after a stream stall',async()=>{
  const f=fixture();try{
    f.events.onopen();await sleep(100);
    f.events.emit('state',{id:'switch/Door opener enabled',value:true,state:'ON'});
    f.events.emit('state',{id:'button/Door opener'});await sleep(80);
    assert.equal(f.w.document.getElementById('unlock').disabled,false);
    f.advance(46000);assert.equal(f.w.document.getElementById('unlock').disabled,true);
    f.events.emit('ping',{uptime:550});await sleep(100);
    assert.equal(f.w.document.getElementById('connection').textContent,'Verbunden');
    assert.equal(f.w.document.getElementById('unlock').disabled,false);
    assert.ok(f.requests.every(r=>r.method==='GET'));
  }finally{f.dom.window.close();}
});
test('events from a connection already marked closed do not revive it',async()=>{
  const f=fixture();try{
    f.events.onopen();await sleep(100);f.events.readyState=0;f.events.onerror();
    f.events.emit('ping',{uptime:600});f.events.emit('state',{id:'text_sensor/Last ring',state:'2030-01-01T00:00:00Z'});
    await sleep(80);assert.notEqual(f.w.document.getElementById('connection').textContent,'Verbunden');
  }finally{f.dom.window.close();}
});
test('history view handles a concurrent revision change by starting a fresh read',async()=>{
  let changing=false,calls=0;
  const f=fixture({historyRevision:()=>changing?String(++calls===1?1:2):'1'});try{
    f.events.onopen();await sleep(100);changing=true;
    f.w.document.getElementById('open-history').click();await sleep(100);
    assert.equal(f.w.document.getElementById('history-status').textContent,'2 Einträge');
    assert.equal(calls,6);
  }finally{f.dom.window.close();}
});

for(const trigger of ['focus','online','visibilitychange','pageshow'])test(trigger+' reuses a healthy stream and refreshes data without sending commands',async()=>{
 const f=fixture();try{
  f.events.onopen();await sleep(80);
  const old=f.events, before=f.requests.filter(r=>r.path==='/siedle/status').length;
  Object.defineProperty(f.w.document,'visibilityState',{configurable:true,value:'visible'});
  if(trigger==='visibilitychange')f.w.document.dispatchEvent(new f.w.Event(trigger));
  else if(trigger==='pageshow')f.w.dispatchEvent(new f.w.PageTransitionEvent(trigger,{persisted:true}));
  else f.w.dispatchEvent(new f.w.Event(trigger));
  assert.equal(old.closed,false);assert.equal(f.currentEvents(),old);
  assert.ok(f.requests.filter(r=>r.path==='/siedle/status').length>before);
  await sleep(100);
  assert.equal(f.w.document.getElementById('connection').textContent,'Verbunden');
  assert.ok(f.requests.every(r=>r.method==='GET'));
 }finally{f.dom.window.close();}
});

test('recent and full history render addressed sequences as one activity',async()=>{
 const f=fixture({entries:['21.11. 17:06:16 - Unlock requested - another handset, address: 20, entrance: 16','21.11. 17:06:13 - Unlock requested - another handset, address: 20, entrance: 16']});
 try{
  f.events.onopen();await sleep(100);
  assert.equal(f.w.document.querySelectorAll('#activity li').length,1);
  assert.equal(f.w.document.querySelectorAll('#activity .activity-tag svg').length,2);
  assert.equal(f.w.document.querySelector('#activity .activity-message').textContent,'An anderem Haustelefon geöffnet');
  assert.match(f.w.document.getElementById('activity').textContent,/Haustelefon 20.*Türstation 16.*2 Öffnungsbefehle über 3 s/);
  f.w.document.getElementById('open-history').click();await sleep(80);
  assert.equal(f.w.document.querySelectorAll('#long-history li').length,1);
  assert.match(f.w.document.getElementById('long-history').textContent,/17:06:13.*17:06:16/);
 }finally{f.dom.window.close();}
});

test('Home Assistant API loss leaves local controls, mode and browser connection running',async()=>{
 const f=fixture();try{
  f.events.onopen();
  f.events.emit('state',{id:'switch/Door opener enabled',value:true,state:'ON'});
  f.events.emit('state',{id:'button/Door opener'});
  f.events.emit('state',{id:'select/Auto open',state:'Party'});
  f.events.emit('state',{id:'binary_sensor/API connected',value:true,state:'ON'});
  await sleep(90);
  f.events.emit('state',{id:'binary_sensor/API connected',value:false,state:'OFF'});
  f.events.emit('state',{id:'text_sensor/Last activity',state:'21.11. 17:00:00 - API disconnected'});
  await sleep(90);
  assert.equal(f.w.document.getElementById('api-connected').textContent,'Getrennt');
  assert.equal(f.w.document.getElementById('connection').textContent,'Verbunden');
  assert.equal(f.w.document.getElementById('unlock').disabled,false);
  assert.equal(f.w.document.querySelector('[data-mode="Party"]').getAttribute('aria-checked'),'true');
  assert.equal(f.currentEvents(),f.events);assert.equal(f.events.closed,false);
  f.events.emit('state',{id:'binary_sensor/API connected',value:true,state:'ON'});
  f.events.emit('state',{id:'text_sensor/Last activity',state:'21.11. 17:00:05 - API restored'});
  await sleep(90);
  assert.equal(f.w.document.getElementById('api-connected').textContent,'Verbunden');
  assert.equal(f.currentEvents(),f.events);assert.ok(f.requests.every(r=>r.method==='GET'));
 }finally{f.dom.window.close();}
});
test('slow startup shows skeletons instead of false permission or mode defaults',async()=>{
 let finish;const pending=new Promise(resolve=>{finish=resolve;});const f=fixture({startup:pending});try{
  const d=f.w.document;
  assert.equal(d.getElementById('opener-state').textContent,'Lade…');
  assert.equal(d.getElementById('opener-state').classList.contains('skeleton'),true);
  assert.equal(d.getElementById('permission').closest('.setting-row').dataset.loading,'true');
  assert.equal(d.querySelectorAll('[data-mode][aria-checked="true"]').length,0);
  assert.equal(d.getElementById('capture-panel'),null);
  f.events.onopen();f.events.emit('state',{id:'select/Auto open',state:'Schedule'});
  f.events.emit('state',{id:'switch/Door opener enabled',state:'NA'});await sleep(80);
  assert.equal(d.getElementById('auto-panel').classList.contains('settings-loading'),true);
  assert.equal(d.getElementById('auto-help').hidden,true);
  assert.equal(d.getElementById('permission-pill').classList.contains('skeleton'),true);
  finish({states:{}});f.events.emit('state',{id:'switch/Door opener enabled',value:true,state:'ON'});await sleep(80);
  assert.equal(d.getElementById('permission').checked,true);
  assert.equal(d.getElementById('permission-pill').classList.contains('skeleton'),false);
 }finally{f.dom.window.close();}
});
test('first event-stream opening retains an earlier HTTP snapshot and avoids a duplicate fetch',async()=>{
 const f=fixture({startup:Promise.resolve({uptime:300,states:{
  'select/Auto open':{state:'Party'},'number/Party mode duration':{state:'4',value:4},
  'switch/Door opener enabled':{state:'ON',value:true},'text_sensor/Auto open status':{state:'armed'}
 }})});try{
  const d=f.w.document;await sleep(80);
  assert.equal(d.querySelector('[data-mode="Party"]').getAttribute('aria-checked'),'true');
  f.events.onopen();await sleep(80);
  assert.equal(d.querySelector('[data-mode="Party"]').getAttribute('aria-checked'),'true');
  assert.equal(d.getElementById('permission-pill').textContent,'Freigegeben');
  assert.equal(f.requests.filter(r=>r.path==='/siedle/status').length,1);
 }finally{f.dom.window.close();}
});

const cachedStatus={uptime:503,states:{
 'text_sensor/Last ring':{state:storedRing},'text_sensor/Last activity':{state:history[0]},
 'switch/Door opener enabled':{state:'ON',value:true},'select/Auto open':{state:'Party'},
 'number/Party mode duration':{state:'4',value:4},'text_sensor/Auto open status':{state:'armed'}
}};
test('tab resume preserves visible values, activity nodes, open history and inputs while reading fresh status',async()=>{
 let finish,calls=0;const pending=new Promise(resolve=>{finish=resolve;});
 const f=fixture({startup:()=>++calls===1?Promise.resolve(cachedStatus):pending});try{
  const d=f.w.document;f.events.onopen();f.events.emit('state',{id:'button/Door opener'});
  f.events.emit('state',{id:'number/Door station address',state:'16',value:16,min_value:0,max_value:31});await sleep(100);
  d.getElementById('setup').open=true;
  const address=d.querySelector('#setup-entities input');address.value='17';address.dispatchEvent(new f.w.Event('input'));
  d.getElementById('open-history').click();await sleep(80);
  const activity=d.querySelector('#activity li'),row=d.querySelector('#long-history li'),mode=d.querySelector('[data-mode="Party"]');
  assert.equal(d.getElementById('unlock').disabled,false);
  f.w.dispatchEvent(new f.w.Event('focus'));await sleep(80);
  assert.equal(f.currentEvents(),f.events);assert.equal(f.events.closed,false);
  assert.equal(d.getElementById('last-ring').classList.contains('skeleton'),false);
  assert.equal(d.querySelector('#activity li'),activity);assert.equal(d.querySelector('#long-history li'),row);
  assert.equal(mode.getAttribute('aria-checked'),'true');assert.equal(address.value,'17');
  assert.equal(d.getElementById('history-panel').open,true);assert.equal(d.getElementById('unlock').disabled,true);
  assert.equal(d.getElementById('unlock').dataset.keepAppearance,'true');
  assert.equal(mode.dataset.keepAppearance,'true');
  d.getElementById('unlock').click();assert.ok(f.requests.every(r=>r.method==='GET'));
  finish({uptime:520,states:{...cachedStatus.states,'switch/Door opener enabled':{state:'OFF',value:false},'select/Auto open':{state:'Off'},'text_sensor/Auto open status':{state:'off'}}});await sleep(120);
  assert.equal(d.getElementById('permission').checked,false);
  assert.equal(d.getElementById('unlock').dataset.keepAppearance,undefined);
  assert.equal(d.querySelector('[data-mode="Off"]').getAttribute('aria-checked'),'true');
  assert.equal(d.getElementById('unlock').disabled,true);assert.equal(address.value,'17');
  assert.equal(d.querySelector('#activity li'),activity);assert.equal(d.querySelector('#long-history li'),row);
 }finally{f.dom.window.close();}
});
test('ring command setting is shown with decimal and hex value and a hint to read the telegram',async()=>{
 const f=fixture({startup:()=>Promise.resolve(cachedStatus)});try{
  const d=f.w.document;f.events.onopen();
  f.events.emit('state',{id:'number/Ring command',state:'49',value:49,min_value:0,max_value:63});await sleep(100);
  const setup=d.getElementById('setup');
  assert.match(setup.textContent,/Klingel-Befehl/);assert.match(setup.textContent,/0x31 = 49/);
  assert.match(setup.querySelector('#setup-entities .address-hint').textContent,/dez\. 49 · hex 0x31/);
 }finally{f.dom.window.close();}
});
test('resume replaces a stalled stream but keeps the last values and ignores obsolete responses/events',async()=>{
 let finish,calls=0;const pending=new Promise(resolve=>{finish=resolve;});
 const f=fixture({startup:()=>++calls===1?Promise.resolve(cachedStatus):pending});try{
  const d=f.w.document;f.events.onopen();f.events.emit('state',{id:'button/Door opener'});await sleep(90);
  const before=d.getElementById('last-ring').textContent;
  f.advance(46000);f.w.dispatchEvent(new f.w.Event('focus'));await sleep(80);
  assert.equal(f.events.closed,true);const replacement=f.currentEvents();assert.notEqual(replacement,f.events);
  assert.equal(d.getElementById('last-ring').textContent,before);assert.equal(d.getElementById('last-ring').classList.contains('skeleton'),false);
  assert.equal(d.getElementById('permission').checked,true);assert.equal(d.getElementById('unlock').disabled,true);
  f.events.emit('state',{id:'text_sensor/Last ring',state:'2030-01-01T00:00:00Z'});
  replacement.onopen();replacement.emit('state',{id:'button/Door opener'});
  replacement.emit('state',{id:'text_sensor/Last ring',state:'2025-01-13T14:00:00Z'});
  replacement.emit('state',{id:'switch/Door opener enabled',state:'OFF',value:false});
  finish(cachedStatus);await sleep(100);
  assert.match(d.getElementById('last-ring').textContent,/15:00/);
  assert.equal(d.getElementById('permission').checked,false);assert.equal(d.getElementById('unlock').disabled,true);
  assert.ok(f.requests.every(r=>r.method==='GET'));
 }finally{f.dom.window.close();}
});
test('failed refresh retains cache and blocks unconfirmed permissions',async()=>{
 let calls=0;const f=fixture({startup:()=>++calls===1?Promise.resolve(cachedStatus):Promise.reject(new Error('Status unavailable'))});try{
  const d=f.w.document;f.events.onopen();f.events.emit('state',{id:'button/Door opener'});await sleep(90);
  const before=d.getElementById('last-ring').textContent;
  f.w.dispatchEvent(new f.w.Event('focus'));await sleep(700);
  assert.equal(d.getElementById('last-ring').textContent,before);
  assert.equal(d.getElementById('permission').checked,true);assert.equal(d.getElementById('unlock').disabled,true);
  assert.equal(d.getElementById('connection').textContent,'Stand nicht bestätigt');
 }finally{f.dom.window.close();}
});

test('reload restores the last button/mode presentation but never restores control authority or secrets',async()=>{
 const first=fixture({startup:Promise.resolve(cachedStatus)});let cached;
 try{
  first.events.onopen();first.events.emit('state',{id:'button/Door opener'});
  first.events.emit('state',{id:'text_sensor/Last opener result',state:'Sent'});
  first.events.emit('state',{id:'text_sensor/Fallback password',state:'do-not-cache'});
  await sleep(100);
  first.w.dispatchEvent(new first.w.PageTransitionEvent('pagehide',{persisted:true}));
  cached=first.w.sessionStorage.getItem('siedle-view-v1');
  assert.ok(cached);assert.equal(cached.includes('do-not-cache'),false);
 }finally{first.dom.window.close();}
 let finish;const pending=new Promise(resolve=>{finish=resolve;});
 const f=fixture({startup:pending,cachedView:cached});try{
  const d=f.w.document;
  assert.equal(d.getElementById('unlock').disabled,true);
  assert.equal(d.getElementById('unlock').dataset.keepAppearance,'true');
  assert.equal(d.getElementById('opener-state').textContent,'Bereit');
  const party=d.querySelector('[data-mode="Party"]');
  assert.equal(party.getAttribute('aria-checked'),'true');assert.equal(party.disabled,true);
  assert.equal(party.dataset.keepAppearance,'true');
  assert.equal(d.getElementById('last-ring').classList.contains('skeleton'),false);
  d.getElementById('unlock').dispatchEvent(new f.w.MouseEvent('click',{bubbles:true}));
  assert.ok(f.requests.every(r=>r.method==='GET'));
  f.events.onopen();finish({states:{...cachedStatus.states,'switch/Door opener enabled':{state:'OFF',value:false}}});await sleep(100);
  assert.equal(d.getElementById('unlock').disabled,true);
  assert.equal(d.getElementById('unlock').dataset.keepAppearance,undefined);
  assert.equal(party.disabled,false);assert.equal(party.dataset.keepAppearance,undefined);
 }finally{f.dom.window.close();}
});
test('a real verification failure removes retained enabled appearance',async()=>{
 let calls=0;const f=fixture({startup:()=>++calls===1?Promise.resolve(cachedStatus):Promise.reject(new Error('failed'))});try{
  const d=f.w.document;f.events.onopen();f.events.emit('state',{id:'button/Door opener'});await sleep(100);
  f.w.dispatchEvent(new f.w.Event('focus'));await sleep(80);
  assert.equal(d.getElementById('unlock').dataset.keepAppearance,'true');
  await sleep(620);
  assert.equal(d.getElementById('unlock').disabled,true);
  assert.equal(d.getElementById('unlock').dataset.keepAppearance,undefined);
 }finally{f.dom.window.close();}
});

const healthStatus=(overrides={})=>({uptime:503,boot_count:7,brownout_resets:2,reset_reason:9,api_disconnects:0,api_enabled:true,states:{'binary_sensor/API connected':{state:'ON',value:true},'sensor/Boot count':{state:'7',value:7},'sensor/Brownout resets':{state:'2',value:2},'sensor/API disconnects':{state:'0',value:0}},...overrides});
test('brownout acknowledgement survives reload but a new brownout returns with a working diagnostic export',async()=>{
 let ack;const f=fixture({startup:Promise.resolve(healthStatus())});
 try{
  f.events.onopen();await sleep(100);
  const banner=f.w.document.querySelector('[data-kind="brownout"]');assert.match(banner.textContent,/Unterspannung/);
  banner.querySelector('.small-button').click();await sleep(100);
  const report=await f.readBlob(f.downloads.at(-1));assert.equal(report.diagnostics.reset_reason,9);assert.equal(report.diagnostics.brownout_resets,2);assert.ok(report.history.length);
  banner.querySelector('.icon-button').click();assert.equal(f.w.document.getElementById('health-notices').hidden,true);
  ack=f.w.localStorage.getItem('siedle-health-v1');
 }finally{f.dom.window.close();}
 const restored=fixture({startup:Promise.resolve(healthStatus()),healthAck:ack});
 try{
  restored.events.onopen();await sleep(100);assert.equal(restored.w.document.getElementById('health-notices').hidden,true);
  restored.events.emit('state',{id:'sensor/Brownout resets',state:'3',value:3});await sleep(100);
  assert.ok(restored.w.document.querySelector('[data-kind="brownout"]'));
  assert.ok(restored.requests.every(r=>r.method==='GET'));
 }finally{restored.dom.window.close();}
});
test('API incidents reappear once per new interruption and distinguish recovery from an outage',async()=>{
 const f=fixture({startup:Promise.resolve(healthStatus({brownout_resets:0,reset_reason:1,states:{'binary_sensor/API connected':{state:'ON',value:true}}}))});
 try{
  f.events.onopen();await sleep(100);assert.equal(f.w.document.getElementById('health-notices').hidden,true);
  f.events.emit('state',{id:'binary_sensor/API connected',state:'OFF',value:false});await sleep(100);
  assert.match(f.w.document.querySelector('[data-kind="api"]').textContent,/ist nicht verbunden/);
  f.w.document.querySelector('[data-kind="api"] .icon-button').click();assert.equal(f.w.document.getElementById('health-notices').hidden,true);
  f.events.emit('state',{id:'sensor/API disconnects',state:'1',value:1});await sleep(90);
  assert.equal(f.w.document.getElementById('health-notices').hidden,true,'delayed counter belongs to the dismissed incident');
  f.events.emit('state',{id:'binary_sensor/API connected',state:'ON',value:true});await sleep(90);
  f.events.emit('state',{id:'binary_sensor/API connected',state:'OFF',value:false});await sleep(90);
  assert.ok(f.w.document.querySelector('[data-kind="api"]'));
  f.events.emit('state',{id:'binary_sensor/API connected',state:'ON',value:true});await sleep(90);
  assert.match(f.w.document.querySelector('[data-kind="api"]').textContent,/war unterbrochen/);
  f.w.document.querySelector('[data-kind="api"] .icon-button').click();
  f.events.emit('state',{id:'sensor/API disconnects',state:'3',value:3});await sleep(90);
  assert.ok(f.w.document.querySelector('[data-kind="api"]'),'a brief unobserved interruption is detected by its counter');
 }finally{f.dom.window.close();}
});
test('MQTT-only builds and cached unconfirmed device states do not invent API warnings',async()=>{
 const f=fixture({startup:Promise.resolve(healthStatus({api_enabled:false,brownout_resets:0,reset_reason:1,states:{'binary_sensor/API connected':{state:'OFF',value:false}}}))});
 try{
  f.events.onopen();await sleep(100);assert.equal(f.w.document.getElementById('health-notices').hidden,true);
  f.w.dispatchEvent(new f.w.PageTransitionEvent('pagehide',{persisted:true}));
  const cachedView=f.w.sessionStorage.getItem('siedle-view-v1');
  const pending=fixture({startup:new Promise(()=>{}),cachedView});
  try{await sleep(90);assert.equal(pending.w.document.getElementById('health-notices').hidden,true);}finally{pending.dom.window.close();}
 }finally{f.dom.window.close();}
});
test('an already recovered API interruption is visible on page opening and acknowledgement survives reload',async()=>{
 const status=healthStatus({brownout_resets:0,reset_reason:1,api_disconnects:4,states:{'binary_sensor/API connected':{state:'ON',value:true}}});let ack;
 const f=fixture({startup:Promise.resolve(status)});
 try{
  f.events.onopen();await sleep(100);assert.match(f.w.document.querySelector('[data-kind="api"]').textContent,/war unterbrochen/);
  f.w.document.querySelector('[data-kind="api"] .icon-button').click();ack=f.w.localStorage.getItem('siedle-health-v1');
 }finally{f.dom.window.close();}
 const g=fixture({startup:Promise.resolve(status),healthAck:ack});
 try{g.events.onopen();await sleep(100);assert.equal(g.w.document.getElementById('health-notices').hidden,true);}finally{g.dom.window.close();}
});

test('an API counter arriving before the disconnected state does not duplicate an acknowledged incident',async()=>{
 const f=fixture({startup:Promise.resolve(healthStatus({brownout_resets:0,reset_reason:1,states:{'binary_sensor/API connected':{state:'ON',value:true}}}))});
 try{
  f.events.onopen();await sleep(100);
  f.events.emit('state',{id:'sensor/API disconnects',state:'1',value:1});await sleep(90);
  f.w.document.querySelector('[data-kind="api"] .icon-button').click();
  f.events.emit('state',{id:'binary_sensor/API connected',state:'OFF',value:false});await sleep(90);
  assert.equal(f.w.document.getElementById('health-notices').hidden,true);
  f.events.emit('state',{id:'sensor/API disconnects',state:'2',value:2});await sleep(90);
  assert.ok(f.w.document.querySelector('[data-kind="api"]'));
 }finally{f.dom.window.close();}
});
