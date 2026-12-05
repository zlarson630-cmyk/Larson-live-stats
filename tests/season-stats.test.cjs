const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const core=require('../season-book-core.js');
const KEY='jefferson|boys|2026–27|varsity',PLAYER='00000000-0000-4000-8000-000000000011';
class Element{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this._value='';this.checked=false;this.hidden=false;this.disabled=false;this.readOnly=false;this.listeners={};this.classes=new Set();this.classList={toggle:(name,on)=>{(on??!this.classes.has(name))?this.classes.add(name):this.classes.delete(name);},contains:name=>this.classes.has(name)};}
 set value(v){this._value=String(v??'');}get value(){return this._value;}
 set textContent(value){this._text=String(value??'');this.children=[];}get textContent(){return (this._text||'')+this.children.map(x=>x.textContent??String(x)).join('');}
 append(...items){for(const item of items){if(item&&typeof item==='object')item.parentElement=this;this.children.push(item);}}
 replaceChildren(...items){this._text='';this.children=[];this.append(...items);}
 setAttribute(name,value){this.attributes[name]=String(value);if(name==='id')this.id=String(value);}
 getAttribute(name){return this.attributes[name]??null;}
 addEventListener(type,callback){(this.listeners[type]??=[]).push(callback);}
 emit(type,event={}){const e={target:this,preventDefault(){this.defaultPrevented=true;},...event};for(const fn of this.listeners[type]||[])fn(e);if(this['on'+type])this['on'+type](e);if(this.parentElement)this.parentElement.emit(type,e);return e;}
 focus(){this.focused=true;}scrollIntoView(){}
 reset(){for(const input of this.querySelectorAll('input')){input.value='';input.checked=false;}}
 get nextElementSibling(){const children=this.parentElement?.children||[],index=children.indexOf(this);return children[index+1]||null;}
 matches(selector){
  if(selector==='input:not([readonly])')return this.tagName==='INPUT'&&!this.readOnly;
  if(selector==='input[type=number]')return this.tagName==='INPUT'&&this.type==='number';
  const field=selector.match(/^\[data-field=([^\]]+)\]$/);if(field)return this.dataset.field===field[1];
  return this.tagName===selector.toUpperCase();
 }
 querySelectorAll(selector){const found=[];for(const child of this.children){if(!child||typeof child!=='object')continue;if(child.matches(selector))found.push(child);found.push(...child.querySelectorAll(selector));}return found;}
 querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
 createTHead(){const e=new Element('thead');this.append(e);return e;}
 createTBody(){const e=new Element('tbody');this.append(e);return e;}
 createTFoot(){const e=new Element('tfoot');this.append(e);return e;}
 get tBodies(){return this.children.filter(e=>e.tagName==='TBODY');}
 get rows(){return this.children.filter(e=>e.tagName==='TR');}
 insertRow(){const e=new Element('tr');this.append(e);return e;}
}
function fixture({user='OWNER',preview=true,book=null,saveError=null,savePending=null,readAfterSaveError=false,readPending=null}={}){
 const nodes=new Map();const node=id=>{if(!nodes.has(id)){const e=new Element(['lines','totals'].includes(id)?'table':id==='entry'?'form':['date','opponent','points','against','entryFullStats','fullStats'].includes(id)?'input':'div');e.id=id;nodes.set(id,e);}return nodes.get(id);};
 for(const id of ['content','book','editor'])node(id).hidden=true;
 for(const id of ['date','opponent','points','against','entryFullStats','lines','entryTotals','saveGame','saveNext','cancel','add'])node('entryFields').append(node(id));node('entry').append(node('entryFields'));
 let current=user?{id:user}:null,authListener,readCount=0,savedCount=0;const calls=[],redirects=[],intervals=[];let disposed=0;
 let data=book||{players:[{id:PLAYER,name:'Malakhi Robinson',first_season:2024,school:'jefferson',program:'boys'}],memberships:[{player_id:PLAYER,season_key:KEY,name:'Malakhi Robinson',number:'11'}],imports:[],reconciliations:[],records:[],seasons:[{season_key:KEY,roster:'11, Malakhi Robinson',finals:[],manual:[],game_revision:'revision1'}]};
 const client={auth:{getSession:async()=>({data:{session:current?{user:current}:null}}),onAuthStateChange(fn){authListener=fn;return{data:{subscription:{unsubscribe(){}}}};}},rpc:async(name,args)=>{
  calls.push({name,args});
  if(name==='has_season_preview')return{data:preview};
  if(name==='read_basketball_career_book'){readCount++;if(readPending&&readCount===1)await readPending;if(readAfterSaveError&&savedCount)return{error:{message:'Read failed'}};return{data:structuredClone(data)};}
  if(name==='save_basketball_season_entry'){
   if(savePending)await savePending;if(saveError)return{error:{message:saveError}};savedCount++;
   const row={...structuredClone(args.entry_data),id:args.entry_data.id||'saved-'+savedCount,version:(args.expected_version||0)+1};
   const season=data.seasons.find(s=>s.season_key===KEY);season.manual=season.manual.filter(r=>r.id!==row.id);season.manual.push(row);season.game_revision='revision'+(savedCount+1);return{data:row};
  }
  throw Error('Unexpected RPC '+name);
 }};
 const document={getElementById:node,createElement:tag=>new Element(tag),visibilityState:'visible',addEventListener(){}};
 const context=vm.createContext({console,document,URLSearchParams,Date,Map,Set,Number,String,Object,Array,Promise,Math,structuredClone,location:{search:'?owner=OWNER&season='+encodeURIComponent(KEY),replace:url=>redirects.push(url)},setInterval:fn=>{intervals.push(fn);return intervals.length;},clearInterval(){disposed++;},setTimeout,clearTimeout,addEventListener(){},Live:{client},BasketballRosterEditor:{parse:text=>text?text.split('\n').map(row=>{const [number,name]=row.split(',').map(s=>s.trim());return{number,name};}):[]},SeasonBookCore:core,SeasonBookUI:{render(){},isEditing:()=>false}});context.window=context;
 vm.runInContext(fs.readFileSync('season-stats.js','utf8'),context);
 const flush=()=>new Promise(resolve=>setTimeout(resolve,0));
 function input(field,value,index=0){const row=node('lines').tBodies[0].rows[index],control=row.querySelector('[data-field='+field+']');if(control.type==='checkbox')control.checked=value;else control.value=value;control.emit('input');return control;}
 function gameMeta(){node('date').value='2026-11-24';node('opponent').value='Tournament A';node('points').value=60;node('against').value=55;}
 return{ctx:context,node,calls,redirects,intervals,input,gameMeta,flush,data,get savedCount(){return savedCount;},get disposed(){return disposed;},auth(next){current=next?{id:next}:null;authListener?.('SIGNED_OUT',current?{user:current}:null);},save(id='saveGame'){return node('entry').onsubmit({preventDefault(){},submitter:node(id)});}};
}
function liveGame(){return{id:'LIVE01',season_key:KEY,game_day:'2026-12-02',opponent:'Home opener',points:64,opponent_points:52,mode:'streamlined',partial:false,players:[{number:'11',name:'Malakhi Robinson',stats:{pts:18,pf:0,fgm:7,tm:2,ftm:2}}]};}

test('only preview owner loads the private book; signed-out/non-preview users never request it',async()=>{
 for(const settings of [{user:null},{preview:false},{user:'OTHER'}]){const f=fixture(settings);await f.flush();assert.equal(f.node('content').hidden,true);assert.equal(f.calls.filter(c=>c.name==='read_basketball_career_book').length,0);assert.ok(f.redirects.length);}
 const f=fixture();await f.flush();assert.equal(f.node('content').hidden,false);assert.equal(f.calls.filter(c=>c.name==='read_basketball_career_book').length,1);
});
test('quick entry saves PTS REB AST including zeros, then keeps roster and clears statistics',async()=>{
 const f=fixture();await f.flush();f.node('newGame').onclick();f.gameMeta();f.input('pts','22');f.input('reb','0');f.input('ast','3');await f.save('saveNext');
 const save=f.calls.find(c=>c.name==='save_basketball_season_entry');assert.deepEqual(structuredClone(save.args.entry_data.players[0].stats),{pts:22,reb:0,ast:3});assert.equal(save.args.entry_data.players[0].player_id,PLAYER);
 assert.equal(f.node('editor').hidden,false);assert.equal(f.node('lines').querySelector('[data-field=name]').value,'Malakhi Robinson');assert.equal(f.node('lines').querySelector('[data-field=pts]').value,'');assert.equal(f.node('opponent').value,'');assert.equal(f.node('date').value,'');
});
test('hiding extra statistics never drops existing values',async()=>{
 const f=fixture();await f.flush();f.node('newGame').onclick();f.gameMeta();f.input('pts',10);f.input('fgm',4);f.input('fga',9);f.node('entryFullStats').checked=true;f.node('entryFullStats').onchange();f.node('entryFullStats').checked=false;f.node('entryFullStats').onchange();await f.save();
 const stats=f.calls.find(c=>c.name==='save_basketball_season_entry').args.entry_data.players[0].stats;assert.equal(stats.fgm,4);assert.equal(stats.fga,9);
});
test('in-flight double submit writes only once and invalid/failed saves retain the draft',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve);const f=fixture({savePending:pending});await f.flush();f.node('newGame').onclick();f.gameMeta();f.input('pts',12);const first=f.save();await f.save('saveNext');assert.equal(f.calls.filter(c=>c.name==='save_basketball_season_entry').length,1);release();await first;
 const invalid=fixture();await invalid.flush();invalid.node('newGame').onclick();invalid.gameMeta();invalid.input('reb',1.5);await invalid.save();assert.equal(invalid.calls.filter(c=>c.name==='save_basketball_season_entry').length,0);assert.equal(invalid.node('lines').querySelector('[data-field=reb]').value,'1.5');assert.match(invalid.node('entryMessage').textContent,/whole numbers/);
 const failed=fixture({saveError:'Network unavailable'});await failed.flush();failed.node('newGame').onclick();failed.gameMeta();failed.input('pts',12);await failed.save();assert.equal(failed.node('editor').hidden,false);assert.equal(failed.node('lines').querySelector('[data-field=pts]').value,'12');assert.match(failed.node('entryMessage').textContent,/Network unavailable/);
});
test('supplement editor locks live points and recorded zero; writes only missing stats to original game',async()=>{
 const f=fixture();f.data.seasons[0].finals=[liveGame()];await f.flush();f.ctx.SeasonStatsPage.editSupplement(f.data.seasons[0].finals[0]);
 assert.equal(f.node('lines').querySelector('[data-field=pts]').readOnly,true);assert.equal(f.node('lines').querySelector('[data-field=pf]').readOnly,true);assert.equal(f.node('lines').querySelector('[data-field=pf]').value,'0');assert.equal(f.node('lines').querySelector('[data-field=reb]').readOnly,false);assert.equal(f.node('opponent').readOnly,true);
 f.input('reb',7);f.input('ast',3);await f.save();const saved=f.calls.find(c=>c.name==='save_basketball_season_entry').args.entry_data;assert.equal(saved.live_game_id,'LIVE01');assert.deepEqual(structuredClone(saved.players[0].stats),{reb:7,ast:3});assert.equal(f.ctx.SeasonStatsPage.getState().canonical.games.length,1);
});
test('a confirmed save followed by a failed refresh never asks user to resubmit',async()=>{
 const f=fixture({readAfterSaveError:true});await f.flush();f.node('newGame').onclick();f.gameMeta();f.input('pts',10);await f.save();assert.equal(f.savedCount,1);assert.match(f.node('status').textContent,/Saved successfully/);assert.equal(f.node('editor').hidden,true);
});
test('sign out clears private data immediately and a late response cannot reveal it',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),f=fixture({readPending:pending});await f.flush();f.auth(null);release();await f.flush();assert.equal(f.node('content').hidden,true);assert.equal(f.ctx.SeasonStatsPage.getState().book,null);assert.equal(f.node('history').children.length,0);
 const loaded=fixture();loaded.data.seasons[0].finals=[liveGame()];await loaded.flush();assert.equal(loaded.ctx.SeasonStatsPage.getState().canonical.games.length,1);let clears=0;loaded.ctx.SeasonBookUI.clear=()=>clears++;loaded.auth(null);
 assert.equal(loaded.ctx.SeasonStatsPage.getState().canonical.games.length,0);assert.equal(loaded.ctx.SeasonStatsPage.getState().members.length,0);assert.equal(loaded.node('seasonLabel').textContent,'');assert.equal(clears,1);assert.equal(loaded.disposed,1);
});
test('auto refresh leaves an active game or career-entry draft alone',async()=>{
 const f=fixture();await f.flush();const count=()=>f.calls.filter(c=>c.name==='read_basketball_career_book').length;
 f.node('newGame').onclick();f.input('pts',12);f.intervals[0]();await f.flush();assert.equal(count(),1);assert.equal(f.node('lines').querySelector('[data-field=pts]').value,'12');
 f.node('cancel').onclick();f.ctx.SeasonBookUI.isEditing=()=>true;f.intervals[0]();await f.flush();assert.equal(count(),1);
 f.ctx.SeasonBookUI.isEditing=()=>false;f.intervals[0]();await f.flush();assert.equal(count(),2);
});
test('season table uses an imported metric once while missing metrics use recorded games',async()=>{
 const f=fixture();f.data.seasons[0].manual=[{id:'first',season_key:KEY,game_day:'2026-11-24',opponent:'Tournament',points:60,opponent_points:50,players:[{player_id:PLAYER,name:'Malakhi Robinson',number:'11',stats:{pts:22,reb:7,ast:0}}]}];
 f.data.imports=[{season_key:KEY,player_id:PLAYER,totals:{pts:350,reb:0},verified:true,expected_games:20,version:1}];await f.flush();
 const cells=f.node('totals').tBodies[0].rows[0].children;assert.equal(cells[1].textContent,'350');assert.equal(cells[2].textContent,'0');assert.equal(cells[3].textContent,'0*');
 assert.equal(f.node('record').children[1].textContent,'1Game logs');
});
test('partial season values carry a marker until the missing live statistic is supplied',async()=>{
 const f=fixture();f.data.seasons[0].manual=Array.from({length:4},(_,i)=>({id:'tournament-'+i,season_key:KEY,game_day:'2026-11-'+(23+i),opponent:'Tournament '+i,points:60,opponent_points:50,players:[{player_id:PLAYER,name:'Malakhi Robinson',number:'11',stats:{pts:22,reb:3,ast:2}}]}));f.data.seasons[0].finals=[liveGame()];await f.flush();
 const cells=()=>f.node('totals').tBodies[0].rows[0].children;
 assert.equal(cells()[1].textContent,'106');assert.equal(cells()[2].textContent,'12*');assert.equal(cells()[3].textContent,'8*');assert.equal(cells()[4].textContent,'0*');assert.match(cells()[2].title,/some game values are unknown/);assert.equal(cells()[2].getAttribute('aria-describedby'),'partialCoverage');
 f.ctx.SeasonStatsPage.editSupplement(liveGame());f.input('reb',7);await f.save();assert.equal(cells()[2].textContent,'19');assert.equal(cells()[2].querySelector('sup'),null);assert.equal(cells()[3].textContent,'8*');
 f.node('fullStats').checked=true;f.node('fullStats').onchange();assert.equal(cells()[10].textContent,'—');
 const unlinked=fixture();unlinked.data.memberships=[];unlinked.data.seasons[0].manual=structuredClone(f.data.seasons[0].manual.filter(g=>!g.live_game_id));for(const game of unlinked.data.seasons[0].manual)delete game.players[0].player_id;unlinked.data.seasons[0].finals=[liveGame()];await unlinked.flush();assert.equal(unlinked.node('totals').tBodies[0].rows[0].children[2].textContent,'12*');
});
test('DNP saves an explicit absence without stale numbers and save-next clears that choice',async()=>{
 const f=fixture();await f.flush();f.node('newGame').onclick();f.gameMeta();f.input('pts',22);const dnp=f.input('dnp',true);dnp.emit('change');await f.save('saveNext');
 const row=f.calls.find(c=>c.name==='save_basketball_season_entry').args.entry_data.players[0];assert.equal(row.dnp,true);assert.deepEqual(structuredClone(row.stats),{});
 assert.equal(f.node('lines').querySelector('[data-field=dnp]').checked,false);assert.equal(f.node('lines').querySelector('[data-field=pts]').value,'');
});
test('linking a retained duplicate reuses its ID and version, reveals conflicts, and counts one game',async()=>{
 const f=fixture(),live=liveGame(),legacy={id:'legacy01',season_key:KEY,game_day:live.game_day,opponent:live.opponent,points:64,opponent_points:52,version:4,players:[{name:'Malakhi Robinson',number:'11',stats:{pts:20,reb:7,ast:3}}]};
 f.data.seasons[0].finals=[live];f.data.seasons[0].manual=[legacy];await f.flush();assert.equal(f.ctx.SeasonStatsPage.getState().canonical.games.length,1);assert.equal(f.node('history').children.length,2);
 f.ctx.SeasonStatsPage.editSupplement(live,legacy);assert.match(f.node('entryMessage').textContent,/saved 20, live 18/);assert.equal(f.node('lines').querySelector('[data-field=pts]').value,'18');await f.save();
 const call=f.calls.find(c=>c.name==='save_basketball_season_entry');assert.equal(call.args.entry_data.id,'legacy01');assert.equal(call.args.expected_version,4);assert.equal(call.args.entry_data.live_game_id,live.id);assert.deepEqual(structuredClone(call.args.entry_data.players[0].stats),{reb:7,ast:3});
 assert.equal(f.ctx.SeasonStatsPage.getState().canonical.games.length,1);assert.equal(f.node('history').children.length,1);assert.match(f.node('history').textContent,/Live Stats \+ manual stats/);
});
test('supplement requires a profile link and cannot move a saved line to another player by jersey',async()=>{
 const f=fixture();f.data.memberships=[];f.data.seasons[0].finals=[liveGame()];await f.flush();f.ctx.SeasonStatsPage.editSupplement(liveGame());assert.equal(f.node('lines').querySelector('[data-field=reb]').disabled,true);assert.match(f.node('lines').textContent,/Link profile above/);
 const linked=fixture(),other='00000000-0000-4000-8000-000000000022';linked.data.seasons[0].finals=[liveGame()];await linked.flush();linked.ctx.SeasonStatsPage.editSupplement(liveGame(),{id:'legacy',version:1,players:[{player_id:other,name:'Different Player',number:'11',stats:{reb:12}}]});
 assert.equal(linked.node('editor').dataset.unmatched,'true');await linked.save();assert.equal(linked.calls.filter(c=>c.name==='save_basketball_season_entry').length,0);assert.match(linked.node('entryMessage').textContent,/unmatched saved players/);
});
test('an explicit refresh waits for an older read and fetches current data afterward',async()=>{
 let release;const first=new Promise(resolve=>release=resolve),f=fixture({readPending:first});await f.flush();const refresh=f.ctx.SeasonStatsPage.refresh();release();await refresh;
 assert.equal(f.calls.filter(c=>c.name==='read_basketball_career_book').length,2);assert.equal(f.node('content').hidden,false);
});
test('an unrelated book refresh cannot discard a successful pending game save',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),f=fixture({savePending:pending});await f.flush();f.node('newGame').onclick();f.gameMeta();f.input('pts',14);const save=f.save();await f.ctx.SeasonStatsPage.refresh();release();await save;
 assert.equal(f.savedCount,1);assert.match(f.node('status').textContent,/Box score saved/);assert.equal(f.node('editor').hidden,true);assert.equal(f.ctx.SeasonStatsPage.getState().canonical.games.length,1);
});
test('real page DOM integrates quick entry, current totals and prior-season career totals',async()=>{
 const {JSDOM}=require('jsdom'),scenario=require('./helpers/season-book-fixtures.cjs'),book=scenario.fixture(),calls=[];
 const dom=new JSDOM(fs.readFileSync('season-stats.html','utf8'),{url:'https://lls.test/season-stats.html?owner='+scenario.OWNER+'&season='+encodeURIComponent(scenario.key(2026)),runScripts:'outside-only'}),w=dom.window;
 const flush=async()=>{for(let i=0;i<8;i++)await new Promise(resolve=>setImmediate(resolve));};
 w.Live={client:{auth:{getSession:async()=>({data:{session:{user:{id:scenario.OWNER}}}}),onAuthStateChange(){}},rpc:async(name,args)=>{
  calls.push({name,args});if(name==='has_season_preview')return{data:true};
  if(name==='read_basketball_career_book')return{data:structuredClone(book)};
  if(name==='save_basketball_season_entry'){const row={...structuredClone(args.entry_data),id:'new-manual',version:1};book.seasons[2].manual.push(row);book.seasons[2].game_revision='after-manual';return{data:row};}
  throw Error('Unexpected RPC '+name);
 }}};
 try{
  for(const path of ['basketball-roster-editor.js','season-book-core.js','school-records.js','season-book.js','season-stats.js'])w.eval(fs.readFileSync(path,'utf8'));
  await flush();const $=id=>w.document.getElementById(id);assert.equal($('content').hidden,false);assert.equal(w.document.querySelector('.career-number').textContent,'874');assert.equal($('totals').tBodies[0].rows[0].cells[1].textContent,'116');
  $('newGame').click();for(const [id,value] of [['date','2026-12-03'],['opponent','Test opponent'],['points','50'],['against','47']])$(id).value=value;
  for(const [field,value] of [['pts','14'],['reb','0'],['ast','3'],['stl','2']]){const input=$('lines').querySelector(`[data-field=${field}]`);input.value=value;input.dispatchEvent(new w.Event('input',{bubbles:true}));}
  $('entryFullStats').checked=true;$('entryFullStats').dispatchEvent(new w.Event('change'));$('entryFullStats').checked=false;$('entryFullStats').dispatchEvent(new w.Event('change'));
  $('entry').dispatchEvent(new w.SubmitEvent('submit',{bubbles:true,cancelable:true,submitter:$('saveNext')}));await flush();
  assert.equal(calls.filter(c=>c.name==='save_basketball_season_entry').length,1);assert.equal(book.seasons[2].manual.at(-1).players[0].stats.stl,2);assert.equal(w.document.querySelector('.career-number').textContent,'888');assert.equal($('totals').tBodies[0].rows[0].cells[1].textContent,'130');assert.equal($('editor').hidden,false);assert.equal($('lines').querySelector('[data-field=pts]').value,'');
 }finally{w.close();}
});
