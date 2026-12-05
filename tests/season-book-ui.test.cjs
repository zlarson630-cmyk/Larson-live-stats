const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
const {OWNER,PLAYER,key,fixture}=require('./helpers/season-book-fixtures.cjs');
function harness({book=fixture(),failure=null,pending=null}={}){
 const dom=new JSDOM('<main><section id="careerBook"></section></main>',{url:'https://lls.test/',runScripts:'outside-only'}),w=dom.window,calls=[];
 w.BasketballRosterEditor={parse:s=>s?s.split('\n').map(line=>{const [number,name]=line.split(',').map(x=>x.trim());return{number,name};}):[]};
 const client={rpc:async(name,args)=>{
  calls.push({name,args:JSON.parse(JSON.stringify(args))});if(pending)await pending;
  if(failure)return{error:{message:failure}};
  const row=args.import_data||args.player_data||args.link_data||args.record_data;
  if(name==='save_basketball_season_import'){
   const next={...row,id:row.id||'new-import',version:(args.expected_version||0)+1};book.imports=book.imports.filter(x=>x.id!==next.id);book.imports.push(next);return{data:next};
  }
  if(name==='save_basketball_player'){
   const next={...row,id:row.id||'new-player',version:(args.expected_version||0)+1};book.players=book.players.filter(x=>x.id!==next.id);book.players.push(next);return{data:next};
  }
  if(name==='save_basketball_player_season'){book.memberships.push({...row,version:1});return{data:{...row,version:1}};}
  if(name==='save_basketball_school_record'){const next={...row,id:row.id||'record-1',version:(args.expected_version||0)+1};book.records=book.records.filter(x=>x.id!==next.id);book.records.push(next);return{data:next};}
  if(name==='reconcile_basketball_season_metric'){
   const next={season_key:args.team_season,player_id:args.athlete_id,metric:args.stat_key,import_version:args.expected_import_version,game_revision:args.expected_game_revision};book.reconciliations.push(next);return{data:next};
  }
  throw Error(name);
 }};
 for(const path of ['season-book-core.js','school-records.js','season-book.js'])w.eval(fs.readFileSync(path,'utf8'));
 const render=()=>w.SeasonBookUI.render({client,owner:OWNER,seasonKey:key(2026),book,refresh:async()=>render()});render();
 const text=()=>w.document.getElementById('careerBook').textContent;
 const click=label=>{const b=[...w.document.querySelectorAll('button')].find(x=>x.textContent===label);assert.ok(b,'Missing button '+label);b.click();};
 const set=(name,value)=>{const input=w.document.querySelector(`[name="${name}"]`);assert.ok(input,'Missing input '+name);if(input.type==='checkbox')input.checked=value;else input.value=value;input.dispatchEvent(new w.Event('change',{bubbles:true}));return input;};
 const flush=async()=>{for(let i=0;i<15;i++)await new Promise(resolve=>setImmediate(resolve));};
 const submit=async()=>{w.document.querySelector('form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await flush();};
 return{w,dom,client,calls,book,text,click,set,submit,flush,render,close:()=>dom.window.close()};
}
test('career display counts each prior import once plus four coach games and the live opener',()=>{
 const h=harness();try{
  assert.equal(h.w.document.querySelector('.career-number').textContent,'874');assert.match(h.text(),/126 points to 1,000/);
  assert.match(h.text(),/Verified import/);assert.match(h.text(),/0 team game logs entered \/ 2 expected/);
  h.book.seasons[0].manual.push({id:'partial',game_day:'2024-12-01',opponent:'Past',points:120,opponent_points:100,players:[{player_id:PLAYER,name:'Example Player',stats:{pts:100}}]});h.render();
  assert.equal(h.w.document.querySelector('.career-number').textContent,'874');assert.match(h.text(),/Game logs differ/);
 }finally{h.close();}
});
test('season import saves per-stat totals, preserves zero and omits blank values with version checking',async()=>{
 const h=harness();try{
  h.click('Import season totals');h.set('importSeason','2024');h.set('import-pts','286');h.set('import-reb','0');h.set('import-ast','');h.set('importSource','Coach checked season sheet');h.set('importVerified',true);await h.submit();
  const call=h.calls.find(c=>c.name==='save_basketball_season_import');assert.deepEqual(call.args.import_data.totals,{pts:286,reb:0});assert.equal(call.args.expected_version,1);assert.equal(call.args.import_data.season_key,key(2024));assert.equal(call.args.import_data.player_id,PLAYER);
  assert.equal(h.w.document.querySelector('.career-number').textContent,'874');assert.equal(h.w.SeasonBookUI.isEditing(),false);
 }finally{h.close();}
});
test('reconciliation is explicit and passes the reviewed import version and game revision',async()=>{
 const b=fixture();b.seasons[0].manual=[100,186].map((pts,i)=>({id:'fresh-'+i,game_day:`2024-12-0${i+1}`,opponent:'Past '+i,points:200,opponent_points:50,players:[{player_id:PLAYER,name:'Example Player',stats:{pts}}]}));
 const h=harness({book:b});try{
  assert.equal(h.calls.length,0);h.click('Verify points game logs');assert.equal(h.calls.length,0);h.set('allGames',true);await h.submit();
  const call=h.calls.find(c=>c.name==='reconcile_basketball_season_metric');assert.equal(call.args.expected_import_version,1);assert.equal(call.args.expected_game_revision,'revision-2024');assert.equal(call.args.all_games_confirmed,true);
  assert.match(h.text(),/Verified game logs/);assert.equal(h.w.document.querySelector('.career-number').textContent,'874');
  b.seasons[0].game_revision='revision-after-edit';b.seasons[0].manual[0].players[0].stats.pts=101;h.render();assert.match(h.text(),/game logs need review/);assert.equal(h.w.document.querySelector('.career-number').textContent,'874');
 }finally{h.close();}
});
test('a failed import preserves the form and does not advertise a saved result',async()=>{
 const h=harness({failure:'This import changed. Reload before editing.'});try{
  h.click('Import season totals');h.set('import-pts',473);h.set('importSource','Updated coach sheet');await h.submit();
  assert.equal(h.w.document.querySelector('[name="import-pts"]').value,'473');assert.match(h.text(),/Reload before editing/);assert.equal(h.w.SeasonBookUI.isEditing(),true);
 }finally{h.close();}
});
test('school records are separate benchmarks and distinguish points to tie and break',async()=>{
 const h=harness();try{
  h.click('Add school record');h.set('holder','Former Example');h.set('period','2001–2004');h.set('recordValue',900);h.set('recordSource','Fictional school archive');h.set('recordVerified',true);await h.submit();
  assert.equal(h.w.document.querySelector('.career-number').textContent,'874');assert.match(h.text(),/26 points to tie; 27 to break/);assert.equal(h.calls[0].name,'save_basketball_school_record');
 }finally{h.close();}
});
test('clearing an account while a request is pending prevents stale private content from returning',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),h=harness({pending});try{
  h.click('Import season totals');h.set('importSource','Coach sheet');const task=h.submit();h.w.SeasonBookUI.clear();release();await task;await h.flush();
  assert.equal(h.text(),'');assert.equal(h.w.SeasonBookUI.isEditing(),false);
 }finally{h.close();}
});
test('retrying an import after its roster link saved does not recreate the existing link',async()=>{
 const book=fixture();book.memberships=book.memberships.filter(m=>m.season_key!==key(2024));book.imports=book.imports.filter(m=>m.season_key!==key(2024));
 const h=harness({book});let links=0,imports=0;
 h.client.rpc=async(name,args)=>{
  if(name==='save_basketball_player_season'){links++;return links===1?{data:{...args.link_data,version:1}}:{error:{message:'This link changed. Reload before editing.'}};}
  if(name==='save_basketball_season_import'){imports++;return imports===1?{error:{message:'Import unavailable; try again.'}}:{data:{...args.import_data,id:'saved',version:1}};}
  throw Error(name);
 };
 try{
  h.click('Import season totals');h.set('importSeason','2024');h.set('import-pts',286);h.set('importSource','Coach sheet');await h.submit();
  assert.equal(links,1);assert.equal(imports,1);assert.match(h.text(),/Import unavailable/);assert.equal(book.memberships.some(m=>m.season_key===key(2024)),false);
  await h.submit();assert.equal(links,1);assert.equal(imports,2);assert.equal(h.w.SeasonBookUI.isEditing(),false);
 }finally{h.close();}
});
test('a partly created profile can be corrected while retrying its season link',async()=>{
 const b=fixture();b.players=[];b.memberships=[];b.imports=[];const h=harness({book:b}),profiles=[];let links=0;
 h.client.rpc=async(name,args)=>{
  if(name==='save_basketball_player'){profiles.push(args);return{data:{...args.player_data,id:PLAYER,version:profiles.length}};}
  if(name==='save_basketball_player_season'){links++;return links===1?{error:{message:'Link unavailable; try again.'}}:{data:{...args.link_data,version:1}};}
  throw Error(name);
 };
 try{
  h.click('Add player');h.set('name','Example Spelling');h.set('firstSeason',2025);await h.submit();assert.match(h.text(),/Link unavailable/);
  h.set('name','Example Player');h.set('firstSeason',2024);await h.submit();
  assert.equal(profiles.length,2);assert.equal(profiles[1].expected_version,1);assert.equal(profiles[1].player_data.id,PLAYER);assert.equal(profiles[1].player_data.name,'Example Player');assert.equal(profiles[1].player_data.first_season,2024);assert.equal(links,2);
 }finally{h.close();}
});
test('historical game-only coverage stays unverified and future performances do not set earlier records',()=>{
 const b=fixture();b.imports=b.imports.filter(i=>i.season_key!==key(2024));b.seasons[0].manual=[{id:'partial',game_day:'2024-12-01',opponent:'Past',points:30,opponent_points:20,players:[{player_id:PLAYER,name:'Example Player',stats:{pts:20}}]}];
 b.memberships.push({...b.memberships[0],season_key:key(2027)});b.seasons.push({season_key:key(2027),manual:[{id:'future',game_day:'2027-12-01',opponent:'Future',points:60,opponent_points:40,players:[{player_id:PLAYER,name:'Example Player',stats:{pts:50}}]}],finals:[]});
 b.records=[{id:'single',school:'example school',program:'boys',level:'varsity',scope:'game',metric:'pts',holder:'Former Example',period:'2000',source:'School archive',value:40,verified:true}];
 const h=harness({book:b});try{assert.match(h.text(),/Game logs · season coverage unverified/);assert.match(h.text(),/12 points to tie; 13 to break/);assert.doesNotMatch(h.text(),/has surpassed/);}finally{h.close();}
});
test('opening an earlier season does not select a career profile that starts in the future',()=>{
 const b=fixture();b.players[0].first_season=2027;const h=harness({book:b});try{assert.match(h.text(),/No career profiles start by this season/);assert.equal(h.w.document.querySelector('.career-number'),null);}finally{h.close();}
});
