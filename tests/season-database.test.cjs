const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createSeasonDatabase} = require('./helpers/season-database.cjs');
const Core = require('../season-book-core.js');

// Fictional fixtures only. These tests execute the real migrations in disposable PostgreSQL.
const OWNER='00000000-0000-4000-8000-000000000001';
const OTHER='00000000-0000-4000-8000-000000000002';
const COACH='00000000-0000-4000-8000-000000000003';
const key=(year=2026,school='example school',program='boys',level='varsity')=>`${school}|${program}|${year}–${String(year+1).slice(-2)}|${level}`;
const RPCS={player:'save_basketball_player',membership:'save_basketball_player_season',import:'save_basketball_season_import',entry:'save_basketball_season_entry',record:'save_basketball_school_record'};
const cases=[];
const check=(name,run)=>cases.push({name,run});

async function fixture(db){
 async function as(user=OWNER,role='authenticated'){
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user||'']);
  if(role!=='postgres')await db.exec(`set role ${role}`);
 }
 async function admin(sql,args=[]){await as(OWNER,'postgres');return db.query(sql,args);}
 async function save(type,data,version=null,user=OWNER){
  await as(user);const r=await db.query(`select public.${RPCS[type]}($1::jsonb,$2::integer) as result`,[JSON.stringify(data),version]);return r.rows[0].result;
 }
 async function book(season=key(),user=OWNER,account=user){
  await as(user);return (await db.query('select public.read_basketball_career_book($1::uuid,$2::text) as result',[account,season])).rows[0].result;
 }
 async function review(player,metric,imported,revision,season=key(),confirmed=true,user=OWNER){
  await as(user);return (await db.query('select public.reconcile_basketball_season_metric($1,$2::uuid,$3,$4::integer,$5,$6::boolean) as result',[season,player.id||player,metric,imported.version,revision,confirmed])).rows[0].result;
 }
 async function canonical(season=key()){
  const b=await book(season);const s=b.seasons.find(row=>row.season_key===season);
  return (await admin('select basketball_private.book_canonical_games($1::uuid,$2,$3::jsonb) as result',[OWNER,season,JSON.stringify(s)])).rows[0].result;
 }
 const player=async (data={})=>save('player',{school:'example school',program:'boys',name:'Example Athlete',first_season:2024,graduation_year:2028,...data});
 const member=async (athlete,season=key(),data={})=>save('membership',{season_key:season,player_id:athlete.id,name:athlete.name,number:'11',...data});
 const imported=async (athlete,totals,season=key(),data={})=>save('import',{season_key:season,player_id:athlete.id,totals,expected_games:2,source:'Fictional coach summary',verified:true,...data});
 const line=(athlete,stats={},data={})=>({name:athlete.name,number:'11',player_id:athlete.id,stats,...data});
 const entry=async (athlete,stats={},data={})=>save('entry',{season_key:key(),game_day:'2026-11-24',opponent:'Tournament A',points:80,opponent_points:60,players:[line(athlete,stats)],...data});
 async function final(id='LIVE-1',data={},owner=OWNER){
  const {season=key(),day='2026-12-02',points=10,roster=[{number:'11',name:'Example Athlete'}],...state}=data;
  const [school,program,seasonLabel,level]=season.split('|');
  const s={sport:'basketball',libraryStatus:'completed',finished:true,home:school,away:'Other School',scores:{home:80,away:60},
   teamSeasons:{home:{program,season:seasonLabel,level},away:{program,season:seasonLabel,level}},
   finalAt:day+'T20:00:00Z',scoringMode:'streamlined',phoneBookStats:false,statCoveragePartial:false,
   rosters:{home:roster,away:[]},events:Array.from({length:Math.floor(points/2)},()=>({team:'home',kind:'score',points:2,scorer:'11'})),...state};
  await admin('insert into public.live_games(id,owner_id,state) values($1,$2::uuid,$3::jsonb)',[id,owner,JSON.stringify(s)]);
  return s;
 }
 async function revision(season=key()){return (await book(season)).seasons.find(s=>s.season_key===season).game_revision;}
 await admin('truncate auth.users cascade');
 await admin('truncate basketball_private.season_book_audit restart identity');
 await admin("insert into auth.users(id,email,email_confirmed_at) values($1,'owner@example.test',now()),($2,'other@example.test',now()),($3,'coach@example.test',now())",[OWNER,OTHER,COACH]);
 await admin('insert into directory_private.season_preview_accounts(user_id) values($1),($2)',[OWNER,OTHER]);
 await admin('insert into public.basketball_season_coaches(owner_id,season_key,coach_id) values($1,$2,$3)',[OWNER,key(),COACH]);
 return {db,as,admin,save,book,review,canonical,player,member,imported,line,entry,final,revision};
}
const denied=error=>error.code==='42501';
const stale=error=>error.code==='40001';

check('all migrations execute with RLS, private helpers and explicit authenticated-only RPC grants',async f=>{
 const relations=(await f.admin(`select relname,relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and relname in ('basketball_players','basketball_player_seasons','basketball_season_imports','basketball_season_reconciliations','basketball_school_records','basketball_season_entries')`)).rows;
 assert.equal(relations.length,6);assert.ok(relations.every(row=>row.relrowsecurity));
 const grants=(await f.admin(`select p.proname,has_function_privilege('anon',p.oid,'EXECUTE') anon,has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where (n.nspname='public' and (p.proname like 'save_basketball_%' or p.proname in ('read_basketball_career_book','reconcile_basketball_season_metric'))) or (n.nspname='basketball_private' and p.proname like 'book_%')`)).rows;
 assert.ok(grants.length>=18);assert.ok(grants.every(row=>row.anon===false));
 assert.ok(grants.filter(row=>row.proname.startsWith('book_')).every(row=>!row.authenticated));
 assert.ok(grants.filter(row=>!row.proname.startsWith('book_')).every(row=>row.authenticated));
 const writes=(await f.admin(`select has_table_privilege('authenticated','public.basketball_players','INSERT') player_insert,
  has_any_column_privilege('authenticated','public.basketball_season_entries','INSERT') entry_insert,
  has_any_column_privilege('authenticated','public.basketball_season_entries','UPDATE') entry_update,
  has_table_privilege('authenticated','basketball_private.season_book_audit','SELECT') audit_read`)).rows[0];
 assert.deepEqual(writes,{player_insert:false,entry_insert:false,entry_update:false,audit_read:false});
});

check('anonymous, coach and another preview owner cannot read or mutate an owner book',async f=>{
 const p=await f.player();await f.member(p);await f.entry(p,{pts:20});
 await f.as(null,'anon');await assert.rejects(f.db.query('select public.read_basketball_career_book($1::uuid,$2)',[OWNER,key()]),denied);
 await f.as(null);await assert.rejects(f.db.query('select public.read_basketball_career_book($1::uuid,$2)',[OWNER,key()]),denied);
 for(const user of [COACH,OTHER]){
  await assert.rejects(f.book(key(),user,OWNER),denied);
  await f.as(user);assert.equal((await f.db.query('select * from public.basketball_players')).rows.length,0);
  assert.equal((await f.db.query('select * from public.basketball_season_entries')).rows.length,0);
 }
 await assert.rejects(f.save('player',{school:'example school',program:'boys',name:'Coach cannot write',first_season:2026},null,COACH),denied);
 await assert.rejects(f.save('player',{...p,name:'Stolen'},1,OTHER),denied);
 await assert.rejects(f.save('entry',{...(await f.book()).seasons[0].manual[0],players:[]},1,OTHER),denied);
 await assert.rejects(f.save('membership',{season_key:key(),player_id:p.id,name:p.name,number:'11'},null,OTHER),denied);
 await f.as();await assert.rejects(f.db.query("insert into public.basketball_season_entries(owner_id,season_key,game_day,opponent,points,opponent_points,players) values($1,$2,'2026-12-01','Denied',0,0,'[]')",[OWNER,key()]),denied);
 await assert.rejects(f.db.query('select * from basketball_private.season_book_audit'),denied);
});

check('permanent profiles and explicit season membership survive jersey changes without crossing scope',async f=>{
 const p=await f.player();await f.member(p,key(2024),{number:'03'});await f.member(p,key(),{number:'11'});
 await f.imported(p,{pts:286},key(2024));
 const girls=await f.player({program:'girls',name:'Other program'});await f.member(girls,key(2026,'example school','girls'));
 const jv=await f.player({name:'JV player'});await f.member(jv,key(2026,'example school','boys','jv'));
 const b=await f.book();assert.equal(b.players.some(row=>row.id===girls.id),false);
 assert.ok(Number.isInteger(b.active_season_year));assert.ok(b.active_season_year>=2020&&b.active_season_year<=2200);
 assert.deepEqual(b.seasons.map(row=>row.season_key),[key(2024),key()]);
 assert.deepEqual(b.memberships.map(row=>row.number),['3','11']);
 assert.equal(b.imports[0].totals.pts,286);
 await assert.rejects(f.member(p,key(2025,'other school')),denied);
 await assert.rejects(f.save('player',{...p,school:'other school'},1),/cannot change school/);
 await assert.rejects(f.save('player',{...p,name:'Changed'},0),stale);
 const updated=await f.save('player',{...p,name:'Updated Name'},1);assert.equal(updated.version,2);
 await assert.rejects(f.save('membership',{season_key:key(),player_id:p.id,name:p.name,number:'12'},null),stale);
 const updatedLink=await f.save('membership',{season_key:key(),player_id:p.id,name:p.name,number:'12'},1);assert.equal(updatedLink.version,2);
});

check('manual saves validate counts, dates, shooting, player ownership and normalized duplicate games',async f=>{
 const p=await f.player();await f.member(p);
 const saved=await f.entry(p,{pts:20,reb:0,ast:3});
 assert.equal(saved.version,1);assert.equal(saved.players[0].stats.reb,0);assert.equal(saved.live_game_id,null);
 await assert.rejects(f.entry(p,{pts:2},{opponent:' tournament   a '}),error=>error.code==='23505');
 await assert.rejects(f.entry(p,{pts:-1},{game_day:'2026-11-25'}),/valid whole-number/);
 await assert.rejects(f.entry(p,{pts:1.2},{game_day:'2026-11-25'}),/valid whole-number/);
 await assert.rejects(f.entry(p,{pts:'2'},{game_day:'2026-11-25'}),/valid whole-number/);
 await assert.rejects(f.entry(p,{points:2},{game_day:'2026-11-25'}),/valid whole-number/);
 await assert.rejects(f.entry(p,{pts:1000},{game_day:'2026-11-25'}),/valid whole-number/);
 await assert.rejects(f.entry(p,{fgm:5,fga:4},{game_day:'2026-11-25'}),/shooting/);
 await assert.rejects(f.entry(p,{tm:5,fgm:4},{game_day:'2026-11-25'}),/shooting/);
 await assert.rejects(f.entry(p,{pts:81},{game_day:'2026-11-25'}),/exceed/);
 await assert.rejects(f.entry(p,{pts:1},{game_day:'2026-02-30'}));
 await assert.rejects(f.entry(p,{pts:1},{game_day:'2026-11-25',points:1.5}));
 await assert.rejects(f.entry(p,{}, {game_day:'2026-11-25',players:[f.line(p,{pts:2},{dnp:true})]}),/DNP/);
 await assert.rejects(f.entry(p,{}, {game_day:'2026-11-25',players:[f.line(p,{pts:2}),f.line(p,{pts:3})]}),/each player once/);
 const foreign=await f.save('player',{school:'example school',program:'boys',name:'Other owner',first_season:2026},null,OTHER);
 await assert.rejects(f.entry(p,{}, {game_day:'2026-11-25',players:[f.line(foreign,{pts:2})]}),denied);
 await assert.rejects(f.save('entry',{...saved,players:[f.line(p,{pts:21})]},0),stale);
 const edited=await f.save('entry',{...saved,players:[f.line(p,{pts:21})]},1);assert.equal(edited.version,2);
 const audit=(await f.admin("select before_row,after_row from basketball_private.season_book_audit where entity='season_entry' order by id desc limit 1")).rows[0];
 assert.equal(audit.before_row.players[0].stats.pts,20);assert.equal(audit.after_row.players[0].stats.pts,21);
});


check('duplicate identities are rejected after explicit and implicit player links resolve',async f=>{
 const p=await f.player();await f.member(p);
 const mixed=[f.line(p,{pts:15,reb:2}),{number:'11',name:p.name,stats:{pts:15,ast:2}}];
 await assert.rejects(f.entry(p,{}, {players:mixed}),/each player once/);
 await assert.rejects(f.entry(p,{}, {players:[f.line(p,{pts:15}),{name:p.name,stats:{pts:15}}]}),/each player once/);
 await f.final('BASIC',{scoringMode:'basic',points:0});
 await assert.rejects(f.entry(p,{}, {live_game_id:'BASIC',players:mixed}),/each player once/);
 assert.equal((await f.book()).seasons[0].manual.length,0);
});

check('historical season imports remain authoritative while incomplete games are entered',async f=>{
 const p=await f.player();await f.member(p,key(2024));
 const imported=await f.imported(p,{pts:286,reb:90},key(2024));
 await f.entry(p,{pts:120,reb:40},{season_key:key(2024),game_day:'2024-11-20',points:150});
 const b=await f.book();const career=Core.career(b,p.id,'pts',key());
 assert.equal(career.total,286);assert.equal(career.seasons[0].source,'import');assert.equal(career.seasons[0].gameTotal,120);
 assert.equal(career.complete,false);assert.deepEqual(career.missingSeasons,[key(2025),key()]);
 await assert.rejects(f.review(p,'pts',imported,await f.revision(key(2024)),key(2024)),/number of entered games/);
 assert.deepEqual((await f.book()).imports[0].totals,{pts:286,reb:90});
});

check('reconciliation requires confirmation, verified imports, every expected game, complete fields and equality',async f=>{
 const p=await f.player();await f.member(p);const imported=await f.imported(p,{pts:30,reb:7});
 await f.entry(p,{pts:10,reb:3});const second=await f.entry(p,{pts:20},{game_day:'2026-11-25',opponent:'Tournament B'});
 const revision=await f.revision();
 await assert.rejects(f.review(p,'pts',imported,revision,key(),false),/Confirm/);
 await assert.rejects(f.review(p,'reb',imported,revision),/complete recorded value/);
 await assert.rejects(f.review(p,'pts',{...imported,version:0},revision),stale);
 await assert.rejects(f.review(p,'pts',imported,'stale-browser-token'),stale);
 const ptsReview=await f.review(p,'pts',imported,revision);assert.equal(ptsReview.metric,'pts');assert.equal(ptsReview.game_revision,revision);
 const b=await f.book();assert.equal(b.reconciliations.length,1);
 const s=b.seasons.find(row=>row.season_key===key());
 const games=Core.canonicalGames(s.finals,s.manual,b.memberships).games;
 const result=Core.seasonMetric({player_id:p.id,season_key:key(),metric:'pts',games,imported,reconciliation:ptsReview,game_revision:revision});
 assert.equal(result.source,'games');assert.equal(result.reconciled,true);
 const edited=await f.save('entry',{...second,players:[f.line(p,{pts:20,reb:5})]},second.version);
 await assert.rejects(f.review(p,'reb',imported,await f.revision()),/differ/);
 assert.equal(edited.version,2);
 const unverified=await f.save('import',{...imported,verified:false},1);
 await assert.rejects(f.review(p,'pts',unverified,await f.revision()),/Verify the imported total/);
});

check('editing logs, player links or imports invalidates approval without deleting its evidence',async f=>{
 const p=await f.player();const m=await f.member(p);const i=await f.imported(p,{pts:10},key(),{expected_games:1});
 const entry=await f.entry(p,{pts:10});const firstRevision=await f.revision();await f.review(p,'pts',i,firstRevision);
 const changed=await f.save('entry',{...entry,players:[f.line(p,{pts:11})]},1);
 let b=await f.book();assert.equal(b.reconciliations.length,1);assert.notEqual(b.seasons[0].game_revision,firstRevision);
 let result=Core.career(b,p.id,'pts',key()).seasons.find(s=>s.season_key===key());
 assert.equal(result.value,10);assert.equal(result.source,'import');assert.equal(result.stale,true);
 const secondRevision=await f.revision();await f.save('membership',{...m,name:'Example Athlete',number:'12'},1);
 assert.notEqual(await f.revision(),secondRevision);
 const editedImport=await f.save('import',{...i,totals:{pts:11},source:'Corrected fictional summary'},1);assert.equal(editedImport.version,2);
 await assert.rejects(f.save('import',{...i,totals:{pts:12}},1),stale);
 b=await f.book();assert.equal(b.reconciliations[0].import_version,1);assert.equal(b.imports[0].totals.pts,11);
 assert.equal((await f.admin("select count(*)::int n from basketball_private.season_book_audit where entity='season_import' and before_row is not null")).rows[0].n,1);
 assert.equal(changed.players[0].stats.pts,11);
});

check('live supplements fill missing fields once and preserve recorded zeros and partial observations',async f=>{
 const p=await f.player();await f.member(p);await f.final();
 const liveBefore=(await f.admin("select state from public.live_games where id='LIVE-1'")).rows[0].state;
 const saved=await f.entry(p,{reb:7,ast:3},{live_game_id:'LIVE-1',game_day:'1900-01-01',opponent:'Client spoof',points:999,opponent_points:999});
 assert.equal(saved.game_day,'2026-12-02');assert.equal(saved.opponent,'Other School');assert.equal(saved.points,80);
 const games=await f.canonical();assert.equal(games.length,1);assert.equal(games[0].id,'live:LIVE-1');
 const line=games[0].players.find(row=>row.player_id===p.id);
 assert.deepEqual([line.stats.pts,line.stats.reb,line.stats.ast,line.stats.pf,line.stats.fga],[10,7,3,0,5]);
 assert.equal(line.coverage.reb,true);assert.equal(line.coverage.fga,false);
 await assert.rejects(f.save('entry',{...saved,players:[f.line(p,{pts:11,reb:7})]},1),/Live recorded/);
 await assert.rejects(f.save('entry',{...saved,players:[f.line(p,{pf:1})]},1),/Live recorded/);
 await assert.rejects(f.save('entry',{...saved,players:[f.line(p,{fga:10})]},1),/Live recorded/);
 await assert.rejects(f.entry(p,{reb:7},{live_game_id:'LIVE-1'}),error=>error.code==='23505');
 const i=await f.imported(p,{pts:10,reb:7,fga:5},key(),{expected_games:1});
 await f.review(p,'reb',i,await f.revision());
 await assert.rejects(f.review(p,'fga',i,await f.revision()),/complete recorded value/);
 assert.deepEqual((await f.admin("select state from public.live_games where id='LIVE-1'")).rows[0].state,liveBefore);
});

check('basic team-only live finals allow explicit player lines and validate merged points',async f=>{
 const p=await f.player();await f.member(p);await f.final('BASIC',{scoringMode:'basic',points:0,roster:[],scores:{home:20,away:18}});
 await assert.rejects(f.entry(p,{pts:21},{live_game_id:'BASIC'}),/Merged player points exceed/);
 const saved=await f.entry(p,{pts:18,reb:3},{live_game_id:'BASIC'});assert.equal(saved.live_game_id,'BASIC');
 const games=await f.canonical();assert.equal(games.length,1);assert.equal(games[0].players[0].stats.pts,18);
 await f.final('NO-ROW',{points:0,roster:[]});
 await assert.rejects(f.entry(p,{reb:3},{live_game_id:'NO-ROW'}),/unambiguously/);
});

check('full-mode zeros cannot be replaced; partial full-mode counts cannot be certified complete',async f=>{
 const p=await f.player();await f.member(p);await f.final('FULL',{scoringMode:'full',points:0});
 await assert.rejects(f.entry(p,{reb:1},{live_game_id:'FULL'}),/Live recorded/);
 await f.final('PARTIAL',{scoringMode:'full',statCoveragePartial:true,events:[{team:'home',kind:'rebound',player:'11'}]});
 const s=await f.entry(p,{ast:4},{live_game_id:'PARTIAL'});
 await assert.rejects(f.save('entry',{...s,players:[f.line(p,{reb:7})]},1),/Live recorded/);
 const games=await f.canonical();const line=games.find(g=>g.id==='live:PARTIAL').players[0];
 assert.equal(line.stats.reb,1);assert.equal(line.coverage.reb,false);assert.equal(line.stats.ast,4);assert.equal(line.coverage.ast,true);
 const i=await f.imported(p,{reb:1},key(),{expected_games:2});await assert.rejects(f.review(p,'reb',i,await f.revision()),/complete recorded value/);
});

check('orphaned, trashed and reopened supplements stay attached and never count as new games',async f=>{
 const p=await f.player();await f.member(p);await f.final();const s=await f.entry(p,{reb:3},{live_game_id:'LIVE-1'});const revision=await f.revision();
 await f.admin("update public.live_games set state=state||'{\"finished\":false,\"libraryStatus\":\"in-progress\"}'::jsonb where id='LIVE-1'");
 assert.equal((await f.canonical()).length,0);assert.notEqual(await f.revision(),revision);
 await assert.rejects(f.save('entry',s,1),denied);
 await f.admin("update public.live_games set state=state||'{\"finished\":true,\"libraryStatus\":\"trash\"}'::jsonb where id='LIVE-1'");
 assert.equal((await f.canonical()).length,0);
 await f.admin("delete from public.live_games where id='LIVE-1'");
 const b=await f.book();assert.equal(b.seasons[0].manual[0].live_game_id,'LIVE-1');assert.equal((await f.canonical()).length,0);
 await assert.rejects(f.save('entry',{...s,live_game_id:null},1),/must remain attached/);
});

check('live ownership and season checks reject guessed IDs while same-day distinct finals remain distinct',async f=>{
 const p=await f.player();await f.member(p);await f.final('FOREIGN',{},OTHER);await f.final('OLD',{season:key(2025)});
 await assert.rejects(f.entry(p,{reb:3},{live_game_id:'FOREIGN'}),denied);
 await assert.rejects(f.entry(p,{reb:3},{live_game_id:'OLD'}),denied);
 await f.final('REMATCH-A');await f.final('REMATCH-B');
 await f.entry(p,{reb:3},{live_game_id:'REMATCH-A'});await f.entry(p,{reb:4},{live_game_id:'REMATCH-B'});
 assert.deepEqual((await f.canonical()).map(g=>g.id),['live:REMATCH-A','live:REMATCH-B']);
 await assert.rejects(f.entry(p,{pts:10},{game_day:'2026-12-02',opponent:' other   school '}),error=>error.code==='23505');
});

check('legacy manual/live overlap is retained, blocks approval and links only through explicit audited review',async f=>{
 const p=await f.player();await f.member(p);
 const raw=await f.entry(p,{pts:10,reb:3},{game_day:'2026-12-02',opponent:'Other School'});
 await f.final();const i=await f.imported(p,{pts:10},key(),{expected_games:1});
 assert.equal((await f.canonical()).length,1);assert.equal((await f.book()).seasons[0].manual.length,1);
 await assert.rejects(f.review(p,'pts',i,await f.revision()),/matching manual and live/);
 const linked=await f.save('entry',{...raw,live_game_id:'LIVE-1',players:[f.line(p,{reb:3})]},1);
 assert.equal(linked.id,raw.id);assert.equal(linked.version,2);assert.equal((await f.canonical()).length,1);
 await f.review(p,'pts',i,await f.revision());
 const audit=(await f.admin("select before_row,after_row from basketball_private.season_book_audit where entity='season_entry' and before_row is not null")).rows[0];
 assert.equal(audit.before_row.live_game_id,null);assert.equal(audit.before_row.players[0].stats.pts,10);
 assert.equal(audit.after_row.live_game_id,'LIVE-1');assert.deepEqual(audit.after_row.players[0].stats,{reb:3});
});

check('legacy whitespace duplicates remain intact but are excluded until reviewed',async f=>{
 const p=await f.player();await f.member(p);await f.entry(p,{pts:10});
 await f.admin("insert into public.basketball_season_entries(owner_id,season_key,game_day,opponent,points,opponent_points,players) values($1,$2,'2026-11-24','Tournament  A',80,60,$3::jsonb)",[OWNER,key(),JSON.stringify([f.line(p,{pts:10})])]);
 assert.equal((await f.book()).seasons[0].manual.length,2);assert.equal((await f.canonical()).length,0);
 const i=await f.imported(p,{pts:20});await assert.rejects(f.review(p,'pts',i,await f.revision()),/duplicate or conflicting/);
});

check('explicit DNP is zero coverage, unknown participation and contradictory legacy DNP remain unverified',async f=>{
 const p=await f.player();await f.member(p);await f.entry(p,{}, {players:[f.line(p,{}, {dnp:true})]});
 const i=await f.imported(p,{pts:0,reb:0},key(),{expected_games:1});
 await f.review(p,'pts',i,await f.revision());await f.review(p,'reb',i,await f.revision());
 await f.admin('update public.basketball_season_entries set players=$1::jsonb',[JSON.stringify([f.line(p,{pts:5},{dnp:true})])]);
 await assert.rejects(f.review(p,'pts',i,await f.revision()),/complete recorded/);
 await f.admin('update public.basketball_season_entries set players=$1::jsonb',[JSON.stringify([f.line(p,{pts:'0'})])]);
 await assert.rejects(f.review(p,'pts',i,await f.revision()),/complete recorded/);
 await f.admin("update public.basketball_season_entries set players='[]'");
 await assert.rejects(f.review(p,'pts',i,await f.revision()),/unambiguous player line/);
});

check('basic live DNP supplements can certify zero but recorded activity prevents DNP',async f=>{
 const p=await f.player();await f.member(p);await f.final('ZERO',{scoringMode:'basic',points:0});
 await f.entry(p,{}, {live_game_id:'ZERO',players:[f.line(p,{}, {dnp:true})]});
 const i=await f.imported(p,{pts:0,reb:0},key(),{expected_games:1});await f.review(p,'reb',i,await f.revision());
 await f.final('ACTIVE',{points:2});
 await assert.rejects(f.entry(p,{}, {live_game_id:'ACTIVE',players:[f.line(p,{}, {dnp:true})]}),/recorded live activity/);
});

check('supplements follow permanent identity rather than a reassigned jersey',async f=>{
 const a=await f.player();const am=await f.member(a);const b=await f.player({name:'Second Athlete'});await f.member(b,key(),{number:'20'});
 await f.final('UNNAMED',{roster:[{number:'11',name:''}]});await f.entry(a,{reb:7},{live_game_id:'UNNAMED'});
 await f.save('membership',{...am,number:'12'},1);
 await f.save('membership',{season_key:key(),player_id:b.id,name:b.name,number:'11'},1);
 const server=await f.canonical();const mapped=server[0].players.find(row=>row.player_id===b.id);
 assert.equal(mapped.stats.pts,10);assert.equal(mapped.stats.reb,undefined);
 const i=await f.imported(b,{reb:7},key(),{expected_games:1});await assert.rejects(f.review(b,'reb',i,await f.revision()),/complete recorded/);
 const book=await f.book(),s=book.seasons[0];const client=Core.canonicalGames(s.finals,s.manual,book.memberships).games;
 assert.deepEqual(client[0].players.find(row=>row.player_id===b.id).stats,mapped.stats);
});

check('ambiguous legacy names and conflicting live names cannot establish an athlete season',async f=>{
 const p=await f.player();await f.member(p);const same=await f.player();await f.member(same,key(),{number:'20'});
 await f.entry(p,{pts:10},{players:[{name:p.name,stats:{pts:10}}]});const i=await f.imported(p,{pts:10},key(),{expected_games:1});
 await assert.rejects(f.review(p,'pts',i,await f.revision()),/unambiguous player line/);
 await f.admin('delete from public.basketball_season_entries');
 await f.final('CONFLICT',{roster:[{number:'11',name:'Wrong Name'}]});
 await assert.rejects(f.review(p,'pts',i,await f.revision()),/unambiguous player line/);
 await assert.rejects(f.entry(p,{reb:3},{live_game_id:'CONFLICT'}),/roster link/);
});

check('school record benchmarks validate source and scope and never change player totals',async f=>{
 const p=await f.player();await f.member(p);await f.entry(p,{pts:20});
 const before=Core.career(await f.book(),p.id,'pts',key()).total;
 const data={school:'example school',program:'boys',level:'varsity',scope:'career',metric:'pts',holder:'Fictional Record Holder',period:'2010–2014',source:'Fictional school record book',verified:true,value:1234};
 const record=await f.save('record',data);assert.equal(record.version,1);
 assert.equal((await f.book()).records[0].value,1234);assert.equal(Core.career(await f.book(),p.id,'pts',key()).total,before);
 await assert.rejects(f.save('record',{...data,value:-1}),/valid record/);
 await assert.rejects(f.save('record',{...data,value:1.2}),/valid record/);
 await assert.rejects(f.save('record',{...data,source:''}),/valid record/);
 await assert.rejects(f.save('record',{...data,metric:'ppg'}),/valid record/);
 await assert.rejects(f.save('record',{...data,metric:'games',scope:'game'}),/valid record/);
 const avg=await f.save('record',{...data,scope:'season',metric:'ppg',value:22.4});assert.equal(avg.value,22.4);
 await assert.rejects(f.save('record',{...record,value:1235},0),stale);
 await assert.rejects(f.save('record',{...record,school:'other school'},1),/cannot move/);
 await assert.rejects(f.save('record',{...record,value:1235},1,OTHER),denied);
 const edited=await f.save('record',{...record,value:1235},1);assert.equal(edited.version,2);
});

check('four manual tournament games plus the live opener update a career exactly once',async f=>{
 const p=await f.player();for(const y of [2024,2025,2026])await f.member(p,key(y),{number:y===2026?'11':'3'});
 await f.imported(p,{pts:286,reb:90},key(2024));await f.imported(p,{pts:472},key(2025));
 for(const [i,pts] of [22,19,26,21].entries())await f.entry(p,{pts,reb:3,ast:2},{game_day:`2026-11-${23+i}`,opponent:'Tournament '+i});
 await f.final('OPENER',{points:28});await f.entry(p,{reb:7,ast:4},{live_game_id:'OPENER'});
 const b=await f.book();const career=Core.career(b,p.id,'pts',key());
 assert.equal(career.total,874);assert.equal(career.remaining,126);assert.equal(career.seasons[2].value,116);
 assert.equal((await f.canonical()).length,5);assert.equal(b.imports.length,2);assert.equal(b.seasons.find(s=>s.season_key===key()).manual.length,5);
});

test('the migration preserves populated legacy rows and normalized duplicates exactly',async()=>{
 const raw=[{name:'Legacy Athlete',stats:{pts:17,reb:0,ast:4,ta:6,notes:'Preserve original raw details'}},{name:'Unknown Line',stats:{pts:null}}];
 let prior;
 const db=await createSeasonDatabase({beforeCareerMigration:async database=>{
  await database.query("insert into auth.users(id,email,email_confirmed_at) values($1,'legacy@example.test',now())",[OWNER]);
  await database.query('insert into directory_private.season_preview_accounts(user_id) values($1)',[OWNER]);
  await database.query("insert into public.basketball_season_entries(owner_id,season_key,game_day,opponent,points,opponent_points,players,version) values($1,$2,'2026-11-24','Other School',60,59,$3::jsonb,7),($1,$2,'2026-11-24','Other  School',60,59,$3::jsonb,3)",[OWNER,key(),JSON.stringify(raw)]);
  prior=(await database.query('select * from public.basketball_season_entries order by id')).rows;
 }});
 try{
  const after=(await db.query('select * from public.basketball_season_entries order by id')).rows;
  assert.deepEqual(after.map(({live_game_id,...row})=>row),prior);
  assert.ok(after.every(row=>row.live_game_id===null));
  assert.deepEqual(after[0].players,raw);
 }finally{await db.close();}
});

test('private season-book database contracts',async t=>{
 const db=await createSeasonDatabase();
 try{for(const scenario of cases)await t.test(scenario.name,async()=>scenario.run(await fixture(db)));}
 finally{await db.close();}
});
