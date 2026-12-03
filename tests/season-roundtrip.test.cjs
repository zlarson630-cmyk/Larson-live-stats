const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const {createSeasonDatabase}=require('./helpers/season-database.cjs');
const {OWNER,key}=require('./helpers/season-book-fixtures.cjs');

// This adapter runs the browser's exact RPC payloads against the real migrations.
// Every request receives an authenticated transaction; fixture setup stays outside it.
function databaseClient(db){
 const signatures={
  has_season_preview:[],read_basketball_career_book:[['account_id','uuid'],['team_season','text']],
  save_basketball_player:[['player_data','jsonb'],['expected_version','integer']],
  save_basketball_player_season:[['link_data','jsonb'],['expected_version','integer']],
  save_basketball_season_import:[['import_data','jsonb'],['expected_version','integer']],
  save_basketball_season_entry:[['entry_data','jsonb'],['expected_version','integer']],
  save_basketball_school_record:[['record_data','jsonb'],['expected_version','integer']],
  reconcile_basketball_season_metric:[['team_season','text'],['athlete_id','uuid'],['stat_key','text'],['expected_import_version','integer'],['expected_game_revision','text'],['all_games_confirmed','boolean']]
 };
 return{
  auth:{getSession:async()=>({data:{session:{user:{id:OWNER}}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
  async rpc(name,args={}){
   try{
    assert.ok(Object.hasOwn(signatures,name),'Unexpected RPC '+name);const signature=signatures[name];
    const data=await db.transaction(async tx=>{
     await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[OWNER]);await tx.exec('set local role authenticated');
     const values=signature.map(([field,type])=>type==='jsonb'?JSON.stringify(args[field]):args[field]??null);
     return(await tx.query(`select public.${name}(${signature.map(([,type],i)=>'$'+(i+1)+'::'+type).join(',')}) as result`,values)).rows[0].result;
    });return{data};
   }catch(error){return{error:{message:error.message,code:error.code}};}
  }
 };
}
async function liveFinal(db,id,day,points){
 const state={sport:'basketball',finished:true,libraryStatus:'completed',home:'Example School',away:'Fictional Opponent '+id,
  scores:{home:64,away:52},teamSeasons:{home:{program:'boys',season:'2026–27',level:'varsity'}},
  finalAt:day+'T20:00:00Z',scoringMode:'streamlined',statCoveragePartial:false,
  rosters:{home:[{number:'11',name:'Example Player'}],away:[]},
  events:Array.from({length:points/2},()=>({kind:'score',team:'home',points:2,scorer:'11'}))};
 await db.query('insert into public.live_games(id,owner_id,state) values($1,$2::uuid,$3::jsonb)',[id,OWNER,JSON.stringify(state)]);return state;
}
async function app(db){
 const dom=new JSDOM(fs.readFileSync('season-stats.html','utf8'),{url:'https://lls.test/season-stats.html?'+new URLSearchParams({owner:OWNER,season:key(2026)}),runScripts:'outside-only'});
 const w=dom.window,client=databaseClient(db);w.Live={client};
 for(const path of ['basketball-roster-editor.js','season-book-core.js','school-records.js','season-book.js','season-stats.js'])w.eval(fs.readFileSync(path,'utf8'));
 const $=selector=>w.document.querySelector(selector);
 async function until(predicate){const start=Date.now();while(!predicate()){if(Date.now()-start>7000)throw Error('UI did not settle: '+w.document.body.textContent.slice(-1800));await new Promise(resolve=>setTimeout(resolve,10));}}
 const click=label=>{const button=[...w.document.querySelectorAll('button')].find(b=>b.textContent===label);assert.ok(button,'Missing button '+label);button.click();};
 const set=(selector,value)=>{const input=$(selector);assert.ok(input,'Missing input '+selector);if(input.type==='checkbox')input.checked=value;else input.value=String(value);input.dispatchEvent(new w.Event('input',{bubbles:true}));input.dispatchEvent(new w.Event('change',{bubbles:true}));return input;};
 const submit=()=>$('#careerBook form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
 const career=()=>$('.career-number')?.textContent;
 await until(()=>w.SeasonStatsPage?.getState().book!==null&&w.SeasonStatsPage?.getState().book!==undefined);
 return{dom,w,client,$,until,click,set,submit,career,close:()=>dom.window.close()};
}

test('owner page → PostgreSQL round trip: imports, four coach games, live finals, supplements and reconciliation',{timeout:60000},async()=>{
 const db=await createSeasonDatabase();let h;
 try{
  await db.query("insert into auth.users(id,email,email_confirmed_at) values($1,'owner@example.test',now())",[OWNER]);
  await db.query('insert into directory_private.season_preview_accounts values($1)',[OWNER]);
  await db.query('insert into public.account_roster_libraries(owner_id,rosters) values($1,$2::jsonb)',[OWNER,JSON.stringify({'example school|boys|2026–27':'11, Example Player'})]);
  const originalLive=await liveFinal(db,'LIVE05','2026-12-02',28);h=await app(db);
  assert.equal(h.$('#content').hidden,false);assert.equal(h.w.SeasonStatsPage.getState().canonical.games.length,1);

  h.click('Add player');h.set('[name=roster]','0');h.set('[name=firstSeason]',2024);h.set('[name=graduation]',2028);h.submit();
  await h.until(()=>h.w.SeasonStatsPage.getState().book.players.length===1&&!h.w.SeasonBookUI.isEditing());
  const player=h.w.SeasonStatsPage.getState().book.players[0];assert.equal(player.name,'Example Player');assert.equal(h.career(),'28');

  h.$('#newGame').click();
  for(const [i,pts] of [22,19,26,21].entries()){
   h.set('#date','2026-11-'+(23+i));h.set('#opponent','Fictional Tournament '+i);h.set('#points',70);h.set('#against',60);
   h.set('#lines [data-field=pts]',pts);h.set('#lines [data-field=reb]',3);h.set('#lines [data-field=ast]',2);
   await h.$('#entry').onsubmit({preventDefault(){},submitter:h.$('#saveNext')});
   assert.equal(h.$('#entryMessage').textContent,'');assert.equal(h.$('#lines [data-field=pts]').value,'');
  }
  h.$('#cancel').click();assert.equal(h.career(),'116');assert.equal(h.w.SeasonStatsPage.getState().canonical.games.length,5);

  for(const [season,pts] of [[2024,286],[2025,472]]){
   h.click('Import season totals');h.set('[name=importSeason]',season);h.set('[name=import-pts]',pts);h.set('[name=expectedGames]',2);h.set('[name=importSource]','Fictional coach season summary');h.set('[name=importVerified]',true);h.submit();
   await h.until(()=>!h.w.SeasonBookUI.isEditing()&&h.w.SeasonStatsPage.getState().book.imports.length===(season===2024?1:2));
  }
  assert.equal(h.career(),'874');assert.match(h.$('#careerBook').textContent,/126 points to 1,000/);
  assert.equal(h.$('#totals tbody tr td:nth-child(2)').textContent,'116');

  h.w.SeasonStatsPage.editSupplement(h.w.SeasonStatsPage.getState().finals[0]);
  assert.equal(h.$('#lines [data-field=pts]').readOnly,true);assert.equal(h.$('#lines [data-field=pts]').value,'28');
  assert.equal(h.$('#lines [data-field=pf]').value,'0');h.set('#lines [data-field=reb]',7);h.set('#lines [data-field=ast]',3);
  await h.$('#entry').onsubmit({preventDefault(){},submitter:h.$('#saveGame')});
  assert.equal(h.$('#entryMessage').textContent,'');assert.equal(h.career(),'874');assert.equal(h.w.SeasonStatsPage.getState().canonical.games.length,5);
  assert.equal(h.w.SeasonStatsPage.getState().canonical.games.find(g=>g.id==='live:LIVE05').players[0].stats.reb,7);
  assert.deepEqual((await db.query('select state from public.live_games where id=$1',['LIVE05'])).rows[0].state,originalLive);

  async function pastGame(pts,i,id=null,version=null){
   const result=await h.client.rpc('save_basketball_season_entry',{entry_data:{...(id?{id}:{}),season_key:key(2024),game_day:'2024-12-0'+(i+1),opponent:'Fictional Past '+i,points:200,opponent_points:60,players:[{player_id:player.id,name:player.name,stats:{pts}}]},expected_version:version});
   assert.equal(result.error,undefined);return result.data;
  }
  const first=await pastGame(100,0);await h.w.SeasonStatsPage.refresh();assert.equal(h.career(),'874');
  assert.match(h.$('#careerBook').textContent,/Game logs differ from the imported points total by 186/);
  await pastGame(186,1);await h.w.SeasonStatsPage.refresh();assert.equal(h.career(),'874');
  assert.equal((await db.query('select count(*)::int as n from public.basketball_season_reconciliations')).rows[0].n,0);
  h.click('Verify points game logs');h.set('[name=allGames]',true);h.submit();await h.until(()=>h.$('#careerBook').textContent.includes('Verified game logs'));
  assert.equal(h.career(),'874');assert.equal((await db.query('select count(*)::int as n from public.basketball_season_reconciliations')).rows[0].n,1);

  await pastGame(101,0,first.id,first.version);await h.w.SeasonStatsPage.refresh();assert.equal(h.career(),'874');assert.match(h.$('#careerBook').textContent,/game logs need review/);
  assert.ok((await db.query("select count(*)::int as n from basketball_private.season_book_audit where entity='season_entry' and before_row is not null")).rows[0].n>0);

  h.click('Add school record');h.set('[name=holder]','Former Example');h.set('[name=period]','2001–2004');h.set('[name=recordValue]',900);h.set('[name=recordSource]','Fictional school archive');h.set('[name=recordVerified]',true);h.submit();
  await h.until(()=>h.w.SeasonStatsPage.getState().book.records.length===1&&!h.w.SeasonBookUI.isEditing());assert.equal(h.career(),'874');assert.match(h.$('#careerBook').textContent,/Former Example · 900/);

  await liveFinal(db,'LIVE06','2026-12-04',20);await h.w.SeasonStatsPage.refresh();assert.equal(h.career(),'894');
  assert.equal(h.w.SeasonStatsPage.getState().canonical.games.length,6);assert.match(h.$('#careerBook').textContent,/106 points to 1,000/);
 }finally{h?.close();await db.close();}
});
