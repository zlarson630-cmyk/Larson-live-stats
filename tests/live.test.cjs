const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const crypto=require('node:crypto');
const fs=require('node:fs');
function app(storage=new Map(),search=''){
 const nodes=new Map(),listeners=new Map();
 let activeElement=null;
 const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',checked:false,open:false,showModal(){this.open=true},close(){this.open=false},textContent:'',innerHTML:'',parentElement:{style:{}},style:{},setAttribute(k,v){this[k]=v},classList:{add(){},remove(){},toggle(){},contains(c){return c==='hide'&&id==='subSheet'}},focus(){activeElement=this},blur(){activeElement=null},addEventListener(){},querySelectorAll(){return []},querySelector(){return node('panel')},scrollIntoView(){}});return nodes.get(id);};
 const ctx=vm.createContext({console,structuredClone,URLSearchParams,Date,Math,Promise,crypto,AbortSignal,
 document:{getElementById:node,get activeElement(){return activeElement},querySelectorAll:()=>[],addEventListener(type,handler){listeners.set(type,handler)},removeEventListener(){}},
 localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],removeItem:k=>storage.delete(k),getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
 location:{pathname:'/',search},history:{replaceState(){}},
 setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},alert(){},confirm:()=>true,prompt:()=>null,
 BroadcastChannel:class{postMessage(){}close(){}},Live:{client:null,watch(){return ()=>{}}}});
 ctx.window=ctx;ctx.addEventListener=()=>{};
 vm.runInContext(fs.readFileSync('basketball-box-score.js','utf8'),ctx);
 vm.runInContext(fs.readFileSync('basketball-jersey.js','utf8'),ctx);
 vm.runInContext(fs.readFileSync('basketball-roster-editor.js','utf8'),ctx);
 vm.runInContext(fs.readFileSync('soccer-brand.js','utf8'),ctx);ctx.SoccerBrand.logo=()=>{};
 vm.runInContext(fs.readFileSync('basketball.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
 vm.runInContext(fs.readFileSync('pending-saves.js','utf8'),ctx);
 vm.runInContext(fs.readFileSync('cloud.js','utf8'),ctx);
 const press=(key,options={})=>listeners.get('keydown')({key,target:activeElement,preventDefault(){},...options});
 return {ctx,node,press,storage,run:s=>vm.runInContext(s,ctx)};
}
const initial={id:'ABC123',home:'Home',away:'Away',scores:{home:0,away:0},colors:{home:'#ffffff',away:'#c62828'},fouls:{home:0,away:0},timeouts:{home:5,away:5},period:1,seconds:480,running:false,startedAt:null,events:[],version:1};
function cloud(a,{conflicts=0,fail=false,disconnect=false,loseResponse=false,game=initial}={}){
 let row=structuredClone(game), calls=0,offline=false;
 a.ctx.Live.read=async()=>{
  if(offline)throw Error('offline');
  return {state:structuredClone(row)};
 };
 a.ctx.Live.client={from:()=>({update:({state})=>{
  calls++;
  const filters=new Map();
  const q={
   eq(key,value){filters.set(key,value);return q},
   is(key,value){filters.set(key,value);return q},
   async select(){
    if(fail)return {status:403,error:Error('denied')};
    if(disconnect){disconnect=false;offline=true;return {status:0,error:Error('offline')};}
    if(filters.has('state'))return {error:Error('Request URL is too long')};
    assert.equal(filters.get('id'),row.id);
    if(conflicts-->0){row.scores.home++;row.version++;}
    const matches=row.version==null
     ?filters.get('state->>version')===null
     :filters.get('state->version')===JSON.stringify(row.version);
    if(!matches)return {data:[]};
    row=state;
    if(loseResponse){loseResponse=false;offline=true;return {status:0,error:Error('offline')};}
    return {data:[{state:row}]};
   }
  };
  return q;
 }})};
 a.run("cloudMode=true;owner=true;ownerId='A';id='ABC123'");a.ctx.seed=game;a.run('state=structuredClone(seed)');
 return {row:()=>row,calls:()=>calls,reconnect(){offline=false},replace(game){row=game}};
}
test('signed-out scorer cannot create or save a device-only game',async()=>{const a=app();a.node('localMode').checked=true;await a.run('createGame()');assert.match(a.node('sync').textContent,/NOT CREATED/);assert.equal(a.run('state'),null);assert.equal(await a.run('write(()=>{})'),false);});
test('cloud saves serialize and retry a conflicting update without losing points',async()=>{
 const a=app(), db=cloud(a,{conflicts:1});
 await a.run("Promise.all([write(s=>s.scores.home+=2),write(s=>s.scores.away+=3)])");
 assert.equal(db.row().scores.home,3);assert.equal(db.row().scores.away,3);assert.equal(db.calls(),3);assert.equal(a.run('pendingWrites'),0);
});
test('public viewers cannot submit writes',async()=>{
 const a=app(),db=cloud(a);a.run('owner=false');assert.equal(await a.run('write(s=>s.scores.home++)'),false);assert.equal(db.calls(),0);
});
test('rejected cloud save keeps confirmed state and reports unsaved action',async()=>{
 const a=app();cloud(a,{fail:true});assert.equal(await a.run('write(s=>s.scores.home+=3)'),false);assert.equal(a.run('state.scores.home'),0);assert.match(a.node('sync').textContent,/Not saved/);
});
test('retry checks an ambiguous save before repeating a score, foul, timeout, clock action or undo',async()=>{
 const actions=[
  ['score', 'write(s=>s.scores.home+=2)', (s)=>s.scores.home, 2],
  ['foul', "foul('home')", (s)=>s.fouls.home, 1],
  ['timeout', "timeout('home')", (s)=>s.timeouts.home, 4],
  ['clock', 'toggleClock()', (s)=>s.running, true],
  ['undo', 'undo()', (s)=>s.events.length, 1],
 ];
 for(const [label,action,stat,expected] of actions){
  const a=app();
  const db=cloud(a,{loseResponse:true,game:{...initial,events:[{id:'first'},{id:'last'}]}});
  // The legacy foul handler does not return its write promise.
  const save=a.run(action)??a.run('writeQueue');
  assert.equal(a.node('basketballSaveStatus').textContent,'Saving…',label);
  await new Promise(setImmediate);
  assert.equal(a.node('basketballSaveRecovery').open,true,label);
  assert.equal(a.node('basketballSaveStatus').textContent,'Couldn’t confirm save',label);
  assert.equal(stat(db.row()),expected,label);
  assert.equal(await a.run('write(s=>s.scores.home+=99)'),false,label);
  db.reconnect();
  a.ctx.retryBasketballSaveNow();
  await save;
  assert.equal(db.calls(),1,label);
  assert.equal(stat(a.run('state')),expected,label);
  assert.equal(a.node('basketballSaveStatus').textContent,'Saved',label);
  assert.equal(a.node('basketballSaveRecovery').open,false,label);
 }
});

test('retry sends the original action if a dropped connection prevented it from saving',async()=>{
 const a=app(),db=cloud(a,{disconnect:true});
 const save=a.run("timeout('away')");
 await new Promise(setImmediate);
 assert.equal(db.row().timeouts.away,5);
 assert.equal(a.node('basketballSaveRecovery').open,true);
 db.reconnect();
 a.ctx.retryBasketballSaveNow();
 assert.equal(await save,true);
 assert.equal(db.calls(),2);
 assert.equal(db.row().timeouts.away,4);
 assert.equal(db.row().saveReceipts.length,1);
});

test('an ambiguous action is never reapplied on top of an intervening game change',async()=>{
 const a=app(),db=cloud(a,{disconnect:true});
 const save=a.run('toggleClock()');
 await new Promise(setImmediate);
 db.replace({...db.row(),version:2,period:2});
 db.reconnect();
 a.ctx.retryBasketballSaveNow();
 assert.equal(await save,false);
 assert.equal(db.calls(),1);
 assert.equal(a.run('state.period'),2);
 assert.equal(a.run('state.running'),false);
 assert.match(a.node('sync').textContent,/game changed/);
});

test('public subscription catches up on reconnect, polls and cleans up',async()=>{
 let cb,refresh,removed=0,reads=0,last,status;
 const client={from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{id:'ABC123',home_score:++reads}})}),channel:()=>({on(event,filter,fn){assert.equal(filter.table,'live_scoreboards');return this},subscribe(fn){cb=fn;return this}}),removeChannel(){removed++}};
 const ctx=vm.createContext({window:{supabase:{createClient:()=>client},addEventListener(){},removeEventListener(){}},document:{addEventListener(){},removeEventListener(){}},setInterval:fn=>(refresh=fn,1),clearInterval(){}});
 vm.runInContext(fs.readFileSync('live.js','utf8'),ctx);
 const stop=ctx.window.Live.watch('ABC123',x=>last=x,x=>status=x);
 await new Promise(setImmediate);assert.equal(last.home_score,1);
 cb('CHANNEL_ERROR');assert.match(status,/Reconnecting/);cb('SUBSCRIBED');await new Promise(setImmediate);assert.equal(last.home_score,2);
 await refresh();assert.equal(last.home_score,3);stop();await refresh();assert.equal(reads,3);assert.equal(removed,1);
});

test('all missed shot types keep scores, fouls and scoring runs intact; support assignment and undo',async()=>{
 const a=app();cloud(a);
 await a.run("score('home',2)");a.run('closePicker()');
 for(const [team,points] of [['home',1],['away',2],['home',3]]){
  await a.run(`miss('${team}',${points})`);
  assert.match(a.node('pickerTitle').textContent,/Who missed/);
  assert.match(a.node('pickerHint').textContent,new RegExp(points===1?'Miss FT':`Miss ${points} PT`));
  await a.run("pickerValue('23')");
  assert.equal(a.run('state.events[0].scorer'),'23');
  assert.match(a.run('eventHtml(state.events[0])'),/Shooter: #23/);
  assert.doesNotMatch(a.run('eventHtml(state.events[0])'),/Assist:/);
 }
 assert.equal(a.run('state.scores.home'),2);assert.equal(a.run('state.scores.away'),0);
 assert.equal(a.run('state.fouls.home'),0);assert.match(a.node('run').textContent,/2–0 run/);
 assert.match(a.node('recent').textContent,/Miss 3 PT · #23/);
 await a.run('undo()');assert.equal(a.run('state.events.length'),3);assert.equal(a.run('state.scores.home'),2);
 a.run('reload()');assert.equal(a.run('state.events[0].points'),2);
});
test('cloud misses save privately without score changes and cannot be recorded by public viewers',async()=>{
 const a=app(),db=cloud(a);await a.run("miss('away',3)");
 assert.equal(db.row().events[0].kind,'miss');assert.equal(db.row().events[0].points,3);
 assert.equal(db.row().scores.away,0);a.run('owner=false;closePicker()');
 await a.run("miss('home',1)");assert.equal(db.calls(),1);assert.equal(a.run('pickerEvent'),null);
});
test('switching possession saves a large legacy cloud game and preserves its data',async()=>{
 const a=app();
 const logo='data:image/png;base64,'+'A'.repeat(100000);
 const game={...initial,version:null,possession:'home',logos:{home:logo}};
 const db=cloud(a,{game});
 assert.equal(await a.run('togglePossession()'),true);
 assert.equal(db.row().possession,'away');
 assert.equal(a.run('state.possession'),'away');
 assert.match(a.node('awayStatus').textContent,/◀/);
 assert.equal(db.row().logos.home,logo);
 assert.equal(await a.run('togglePossession()'),true);
 assert.equal(db.row().possession,'home');
 assert.equal(db.calls(),2);
});

test('keyboard records shots by visible side and assigns jersey numbers and assists',async()=>{
 const a=app();
 cloud(a,{game:{...initial,rosters:{home:[{number:'00',name:'Casey'}]}}});
 for(const [key,team,points,kind] of [
  ['a','away',2,'miss'],['s','away',3,'miss'],['d','away',2,'score'],['f','away',3,'score'],
  ['j','home',3,'score'],['k','home',2,'score'],['l','home',3,'miss'],[';','home',2,'miss']
 ]){
  await a.press(key);
  assert.equal(a.run('state.events[0].team'),team,key);
  assert.equal(a.run('state.events[0].points'),points,key);
  assert.equal(a.run('state.events[0].kind'),kind,key);
  a.press('Escape');
 }
 assert.match(a.run("shotButton('home',3,'score')"),/aria-keyshortcuts="J"/);
 assert.match(a.run("shotButton('away',2,'miss')"),/aria-keyshortcuts="A"/);
 assert.doesNotMatch(a.run("shotButton('home',1,'score')"),/aria-keyshortcuts/);
 await a.press('j');
 a.press('0');
 assert.equal(a.node('pickerJersey').value,'0');
 a.node('pickerJersey').value='00';
 await a.press('Enter');
 assert.equal(a.run('state.events[0].scorer'),'00');
 assert.equal(a.run('pickerField'),'assist');
 await a.press('n');
 assert.equal(a.run('state.events[0].assist'),'no-assist');

 await a.run('write(s=>s.screenSidesSwapped=true)');
 assert.match(a.run("shotButton('home',3,'score')"),/aria-keyshortcuts="F"/);
 await a.press('d');
 assert.equal(a.run('state.events[0].team'),'home');
 a.press('Escape');
 await a.press('k');
 assert.equal(a.run('state.events[0].team'),'away');
 a.node('pickerJersey').value='11';
 await a.press('Enter');
 a.node('pickerJersey').value='23';
 await a.press('Enter');
 assert.equal(a.run('state.events[0].assist'),'23');
 assert.equal(a.run('pickerEvent'),null);
});
test('space toggles the clock once per press and shortcuts ignore other inputs and viewers',async()=>{
 const a=app(),db=cloud(a);
 await a.press(' ');
 assert.equal(db.row().running,true);
 await a.press(' ',{repeat:true});
 assert.equal(db.calls(),1);
 await a.press(' ');
 assert.equal(db.row().running,false);
 await a.press('d',{target:{closest:()=>({})}});
 assert.equal(db.calls(),2);
 a.run('owner=false');
 await a.press('j');
 await a.press(' ');
 assert.equal(db.calls(),2);
});

test('broadcast groups live stats, period scores, and recent plays without exposing untracked stats',async()=>{
 const a=app();
 const game={...initial,period:2,scores:{home:5,away:2},events:[
  {team:'home',kind:'score',points:3,period:2,time:'3:00',scorer:'11',assist:'23'},
  {team:'home',kind:'score',points:2,period:1,time:'1:00',scorer:'12',assist:'no-assist'},
  {team:'away',kind:'score',points:2,period:1,time:'2:00',scorer:'4',assist:null}
 ]};
 cloud(a,{game});
 a.run('render()');
 const html=a.node('bc-dashboard').innerHTML;
 assert.match(html,/bc-players/);
 assert.match(html,/Score by period/);
 assert.match(html,/<th scope="row">Home<\/th><td>2<\/td><td>3<\/td><td>5<\/td>/);
 assert.match(html,/Full game flow/);
 assert.match(html,/Home 5–0/);
 assert.doesNotMatch(html,/#no-assist|#na|Rebounds/);
 a.run("id='NEW123';state={...state,events:[]};render()");
 assert.match(a.node('bc-dashboard').innerHTML,/<th scope="row">Home<\/th><td>—<\/td><td>—<\/td><td>5<\/td>/);
});

test('a second shot tap cannot replace the open scorer picker',async()=>{
 const a=app(),db=cloud(a);
 await a.run("Promise.all([score('home',2),score('home',2)])");
 const id=db.row().events[0].id;
 await a.run("score('home',2)");
 assert.equal(db.row().scores.home,2);
 assert.equal(db.row().events.length,1);
 assert.equal(a.run('pickerEvent'),id);
 await a.run("pickerValue('11')");
 assert.equal(db.row().events[0].scorer,'11');
 assert.equal(a.run('pickerField'),'assist');
});

test('picker reports when a second scorer removes its play before assignment',async()=>{
 const a=app(),db=cloud(a);
 await a.run("score('home',2)");
 db.row().events=[];
 db.row().scores.home=0;
 db.row().version++;
 await a.run("pickerValue('11')");
 assert.equal(db.calls(),1);
 assert.equal(a.run('pickerEvent'),null);
 assert.match(a.node('scorerToast').textContent,/play was removed/);
});

test('a stale scorer cannot edit a game finalized or trashed by another tab',async()=>{
 for(const status of ['completed','trash']){
  const a=app(),db=cloud(a);
  db.row().libraryStatus=status;
  db.row().version++;
  assert.equal(await a.run('write(s=>s.scores.home+=2)'),false);
  assert.equal(db.calls(),0);
  assert.equal(a.run('state.libraryStatus'),status);
 }
});

test('clock ticks update both clocks without rebuilding the scoring controls',()=>{
 const a=app();
 cloud(a,{game:{...initial,running:true,startedAt:1000}});
 a.ctx.Date=class extends Date{static now(){return 5000}};
 a.node('scoreControls').innerHTML='unchanged controls';
 a.node('events').innerHTML='unchanged flow';
 a.run('tickBasketballClock()');
 assert.equal(a.node('clock').textContent,'7:56');
 assert.equal(a.node('bc-clock').textContent,'7:56');
 assert.equal(a.node('scoreControls').innerHTML,'unchanged controls');
 assert.equal(a.node('events').innerHTML,'unchanged flow');
});

test('the scorer copies a public media URL for the current game and supports manual copy on phones',async()=>{
 const a=app();cloud(a);
 a.ctx.URL=URL;
 a.ctx.location.href='https://example.org/lls/basketball.html?game=ABC123&private=unused#score';
 let copied;
 a.ctx.navigator={clipboard:{writeText:async url=>{copied=url;}}};
 const shared=[];
 a.ctx.Live.client.from=table=>{
  assert.equal(table,'basketball_media_shares');
  return {upsert:async row=>{shared.push(row.game_id);return {error:null};}};
 };
 await a.ctx.copyBasketballMediaLink();
 assert.equal(copied,'https://example.org/lls/view.html?game=ABC123');
 assert.match(a.node('basketballMediaStatus').textContent,/copied/);
 a.run("id='XYZ789'");a.ctx.navigator={};
 a.node('basketballMediaFallback').select=()=>{};
 await a.ctx.copyBasketballMediaLink();
 assert.equal(a.node('basketballMediaFallback').value,'https://example.org/lls/view.html?game=XYZ789');
 assert.equal(a.node('basketballMediaFallback').hidden,false);
 a.run('state.demo=true');await a.ctx.copyBasketballMediaLink();
 assert.deepEqual(shared,['ABC123','XYZ789']);
});

test('reopening basketball recovers both queued actions once, including a lost acknowledgement',async()=>{
 for(const loss of ['disconnect','loseResponse']){
  const first=app(),db=cloud(first,{[loss]:true});
  first.run("write(s=>s.scores.home+=2);write(s=>s.scores.away+=3)");
  await new Promise(setImmediate);
  assert.equal(first.storage.size,2);
  const reopened=app(new Map(first.storage)),server=cloud(reopened,{game:db.row()});
  reopened.ctx.Live.client.auth={getSession:async()=>({data:{session:{user:{id:'A'}}}})};
  reopened.ctx.Live.read=async()=>({state:structuredClone(server.row()),owner_id:'A'});
  assert.equal(reopened.run("PendingSaves.list('B','ABC123').length"),0);
  await reopened.run("joinGame('ABC123')");await reopened.run('writeQueue');
  assert.deepEqual({...server.row().scores},{home:2,away:3});
  assert.equal(server.row().saveReceipts.length,2);
  assert.equal(reopened.storage.size,0);
 }
});
