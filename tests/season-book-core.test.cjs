const {test}=require('node:test'),assert=require('node:assert/strict');
const Book=require('../season-book-core');
test('count and date validation keep unknown values distinct from recorded zeros',()=>{
 assert.equal(Book.validCount(0),true);
 for(const value of [null,undefined,'0',-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])assert.equal(Book.validCount(value),false);
 assert.equal(Book.validDay('2024-02-29'),true);
 assert.equal(Book.validDay('2026-02-29'),false);
});
test('jersey normalization preserves 0 versus 00 and never creates a player identity',()=>{
 assert.equal(Book.jersey('01'),'1');
 assert.equal(Book.jersey('00'),'00');
 assert.equal(Book.jersey('0'),'0');
 assert.equal(Book.jersey('Unassigned'),null);
});
test('canonical serialization does not depend on object property insertion order',()=>{
 assert.equal(Book.stableStringify({b:1,a:{z:3,c:2}}),Book.stableStringify({a:{c:2,z:3},b:1}));
});
const key='jefferson|boys|2026–27|varsity';
const member=(season_key=key,extra={})=>({player_id:'athlete-1',season_key,name:'Example Athlete',number:'11',...extra});
const line=(stats={},extra={})=>({player_id:'athlete-1',number:'11',name:'Example Athlete',stats,...extra});
const manual=(id,stats={},extra={})=>({id,season_key:key,game_day:'2026-11-'+String(20+Number(id)||21).padStart(2,'0'),
 opponent:'Opponent '+id,points:80,opponent_points:60,players:[line(stats)],...extra});
const final=(id,stats={},extra={})=>({id,season_key:key,game_day:'2026-12-02',opponent:'Opponent '+id,
 points:64,opponent_points:52,mode:'streamlined',players:[line(stats)],...extra});
const imported=(totals={pts:286},extra={})=>({id:'import-1',player_id:'athlete-1',season_key:key,totals,
 expected_games:2,source:'Fictional test archive',verified:true,version:1,...extra});
const canonical=(finals=[],entries=[],members=[member()])=>Book.canonicalGames(finals,entries,members);
const metric=(extra={})=>Book.seasonMetric({player_id:'athlete-1',season_key:key,metric:'pts',games:[],...extra});
const review=(extra={})=>({player_id:'athlete-1',season_key:key,metric:'pts',import_version:1,game_revision:'revision-1',...extra});

test('tracking modes preserve live zero, untracked missing values and partial lower bounds',()=>{
 const streamlined=Book.liveLines(final('a',{pts:18,pf:0,fgm:8,fga:8}))[0];
 assert.equal(streamlined.stats.pf,0);
 assert.equal(streamlined.coverage.pf,true);
 assert.equal(streamlined.stats.reb,undefined);
 assert.equal(streamlined.stats.fga,8);
 assert.equal(streamlined.coverage.fga,false);
 const full=Book.liveLines(final('a',{pts:18},{mode:'full'}))[0];
 assert.equal(full.stats.reb,0);assert.equal(full.coverage.reb,true);
 const partial=Book.liveLines(final('a',{pts:18,reb:3,fga:8},{mode:'full',partial:true}))[0];
 assert.equal(partial.stats.reb,3);assert.equal(partial.coverage.reb,false);
 assert.equal(partial.stats.ast,undefined);assert.equal(partial.coverage.fga,false);
 const phone=Book.liveLines(final('a',{pts:18,fgm:8,fga:8},{mode:'basic',phone:true,attempts:true}))[0];
 assert.equal(phone.coverage.pts,true);assert.equal(phone.coverage.fga,true);
 const basic=Book.liveLines(final('a',{}, {mode:'basic'}));
 assert.equal(basic.length,1);assert.deepEqual(basic[0].stats,{});
});

test('live statistics win over supplement fields including recorded zero and partial counts',()=>{
 const live=final('a',{pts:18,pf:0,reb:2,fgm:8,fga:8});
 const supplement=manual('s',{pts:25,pf:3,reb:7,ast:4,blk:0,fga:15},{live_game_id:'a'});
 const snapshot=JSON.stringify({live,supplement});
 const result=canonical([live],[supplement]);
 assert.equal(result.games.length,1);assert.equal(result.games[0].id,'live:a');
 assert.equal(result.games[0].source_id,'a');
 const player=result.games[0].players[0];
 assert.deepEqual([player.stats.pts,player.stats.pf,player.stats.reb,player.stats.ast,player.stats.blk,player.stats.fga],[18,0,2,4,0,8]);
 assert.equal(player.coverage.reb,false);assert.equal(player.coverage.ast,true);assert.equal(player.coverage.fga,false);
 assert.equal(result.excluded[0].reason,'linked-supplement');
 assert.equal(JSON.stringify({live,supplement}),snapshot);
});

test('basic live finals accept missing per-player statistics without a second game',()=>{
 const result=canonical([final('a',{}, {mode:'basic'})],[manual('s',{pts:18,reb:7,ast:3},{live_game_id:'a'})]);
 assert.equal(result.games.length,1);
 assert.equal(result.games[0].players[0].stats.pts,18);
 assert.equal(result.games[0].players[0].coverage.pts,true);
});

test('a conflicting DNP supplement cannot certify untouched live statistics',()=>{
 const live=final('a',{pts:18}),supplement=manual('s',{}, {live_game_id:'a',players:[line({reb:7},{dnp:true})]});
 const result=canonical([live],[supplement]);
 assert.equal(result.games[0].players[0].stats.pts,18);
 assert.equal(result.games[0].players[0].conflict,true);
 const points=metric({games:result.games,imported:imported({pts:18},{expected_games:1}),game_revision:'revision-1'});
 assert.equal(points.value,18);assert.equal(points.source,'import');assert.equal(points.canReconcile,false);
 assert.equal(points.recordedGames,0);assert.equal(points.missingGames,1);
});

test('additional supplement players require basic scoring and an explicit season identity',()=>{
 const supplement=manual('s',{pts:18},{live_game_id:'a'});
 const basic=canonical([final('a',{}, {mode:'basic',players:[]})],[supplement]);
 assert.equal(basic.games[0].players.length,1);assert.equal(basic.games[0].players[0].stats.pts,18);
 const standard=canonical([final('a',{}, {players:[]})],[supplement]);
 assert.equal(standard.games[0].players.length,0);
 const unknown=canonical([final('a',{}, {mode:'basic',players:[]})],[{...supplement,players:[line({pts:18},{player_id:'not-a-member'})]}]);
 assert.equal(unknown.games[0].players.length,0);
});

test('orphan and reopened live supplements never become independent games',()=>{
 const supplement=manual('s',{pts:18},{live_game_id:'a'});
 assert.equal(canonical([],[supplement]).games.length,0);
 assert.equal(canonical([final('a',{pts:18},{finished:false})],[supplement]).games.length,0);
 assert.equal(canonical([],[supplement]).excluded[0].reason,'inactive-supplement');
});

test('stable game IDs deduplicate copies but preserve same-day live rematches',()=>{
 const game=final('a',{pts:18});
 assert.equal(canonical([game,game]).games.length,1);
 assert.equal(canonical([game,{...game,id:'b'}]).games.length,2);
 assert.equal(canonical([game,{...game,points:65}]).games[0].book_conflict,true);
});

test('matching historical games remain retained for review without doubling a live final',()=>{
 const live=final('a',{pts:18},{opponent:'Other School'});
 const raw=manual('1',{pts:18,reb:7},{game_day:live.game_day,opponent:' other   school '});
 const result=canonical([live],[raw]);
 assert.equal(result.games.length,1);assert.equal(result.games[0].players[0].stats.reb,undefined);
 assert.equal(result.games[0].book_conflict,true);
 assert.equal(result.excluded[0].entry.players[0].stats.reb,7);
 assert.equal(result.excluded[0].reason,'live-match');assert.deepEqual(result.excluded[0].live_ids,['a']);
 const linked=canonical([live],[{...raw,live_game_id:'a'}]);
 assert.equal(linked.games.length,1);assert.equal(linked.games[0].players[0].stats.reb,7);
 assert.equal(linked.games[0].book_conflict,false);
});

test('ambiguous manual matchups are excluded and cannot quietly certify a season',()=>{
 const raw=manual('1',{pts:10});
 const result=canonical([],[raw,{...raw,id:'2',opponent:' opponent   1 '}]);
 assert.equal(result.games.length,0);assert.equal(result.excluded.length,2);
 assert.ok(result.excluded.every(row=>row.reason==='duplicate-manual'));
});

test('permanent identities are explicitly scoped to a season and never guessed across years',()=>{
 const older='jefferson|boys|2025–26|varsity';
 const memberships=[member(),member(older,{number:'3'}),member(key,{player_id:'other-athlete',name:'Different Athlete',number:'3'})];
 assert.equal(Book.resolvePlayer({name:'Example Athlete',number:'3'},memberships,older,{live:true}).player_id,'athlete-1');
 assert.equal(Book.resolvePlayer({name:'Example Athlete',number:'3'},memberships,key,{live:true}).player_id,null);
 assert.equal(Book.resolvePlayer({name:'Example Athlete'},memberships,key).player_id,'athlete-1');
 assert.equal(Book.resolvePlayer({player_id:'unknown'},memberships,key).player_id,null);
 assert.equal(Book.resolvePlayer({name:'Example Athlete',number:'11'},memberships,undefined,{live:true}).player_id,null);
 const duplicateNames=[member(),member(key,{player_id:'second',number:'20'})];
 assert.equal(Book.resolvePlayer({name:'Example Athlete'},duplicateNames,key).player_id,null);
 assert.equal(Book.resolvePlayer({player_id:'second'},duplicateNames,key).player_id,'second');
});

test('live jersey mapping allows unnamed roster rows but rejects an incompatible recorded name',()=>{
 const unnamed=final('a',{}, {players:[{number:'11',name:null,stats:{pts:4}}]});
 assert.equal(canonical([unnamed]).games[0].players[0].player_id,'athlete-1');
 const wrong=final('a',{}, {players:[{number:'11',name:'Different Athlete',stats:{pts:4}}]});
 assert.equal(canonical([wrong]).games[0].players[0].player_id,null);
});

test('duplicate jersey or athlete lines cannot double career contributions',()=>{
 const result=canonical([final('a',{}, {players:[line({pts:10}),line({pts:20})]})]);
 assert.ok(result.games[0].players.every(row=>row.conflict));
 const total=metric({games:result.games});
 assert.equal(total.value,null);assert.equal(total.recordedGames,0);assert.equal(total.missingGames,1);
});

test('imported points remain authoritative during reconstruction and at matching totals before approval',()=>{
 const partial=metric({imported:imported(),games:canonical([],[manual('1',{pts:120})]).games,game_revision:'revision-1'});
 assert.equal(partial.value,286);assert.equal(partial.gameTotal,120);assert.equal(partial.source,'import');
 assert.equal(partial.recordedGames,1);assert.equal(partial.missingGames,1);assert.equal(partial.canReconcile,false);
 const matched=metric({imported:imported(),games:canonical([],[manual('1',{pts:120}),manual('2',{pts:166})]).games,game_revision:'revision-1'});
 assert.equal(matched.value,286);assert.equal(matched.source,'import');assert.equal(matched.canReconcile,true);
});

test('equal points alone cannot replace a season with missing game coverage',()=>{
 const result=metric({imported:imported(),games:canonical([],[manual('1',{pts:286})]).games,game_revision:'revision-1'});
 assert.equal(result.difference,0);assert.equal(result.canReconcile,false);assert.equal(result.source,'import');
});

test('explicit verified reconciliation switches only the matching metric',()=>{
 const games=canonical([],[manual('1',{pts:120,reb:10}),manual('2',{pts:166,reb:20})]).games;
 const points=metric({games,imported:imported({pts:286,reb:99}),reconciliation:review(),game_revision:'revision-1'});
 assert.equal(points.source,'games');assert.equal(points.reconciled,true);assert.equal(points.value,286);
 const rebounds=metric({metric:'reb',games,imported:imported({pts:286,reb:99}),reconciliation:review(),game_revision:'revision-1'});
 assert.equal(rebounds.source,'import');assert.equal(rebounds.value,99);
 const assists=metric({metric:'ast',games,imported:imported({pts:286,reb:99})});
 assert.equal(assists.value,null);assert.equal(assists.complete,false);
});

test('reconciliation is invalidated by revision, import version, coverage or total changes',()=>{
 const games=canonical([],[manual('1',{pts:120}),manual('2',{pts:166})]).games;
 for(const change of [
  {game_revision:'revision-2'},
  {imported:imported({pts:286},{version:2})},
  {imported:imported({pts:286},{expected_games:3})},
  {games:canonical([],[manual('1',{pts:120}),manual('2',{pts:167})]).games},
  {games:canonical([],[manual('1',{pts:286}),manual('2',{})]).games}
 ]){
  const result=metric({games,imported:imported(),reconciliation:review(),game_revision:'revision-1',...change});
  assert.equal(result.source,'import');assert.equal(result.value,286);assert.equal(result.stale,true);
 }
});

test('unverified imports are visible but cannot certify a reconciliation or career record',()=>{
 const games=canonical([],[manual('1',{pts:120}),manual('2',{pts:166})]).games;
 const result=metric({games,imported:imported({pts:286},{verified:false}),reconciliation:review(),game_revision:'revision-1'});
 assert.equal(result.value,286);assert.equal(result.source,'import');assert.equal(result.verified,false);assert.equal(result.canReconcile,false);
});

test('zero imports and manual zeros count while blanks remain unknown',()=>{
 const zero=metric({games:canonical([],[manual('1',{pts:0})]).games});
 assert.equal(zero.value,0);assert.equal(zero.complete,true);
 const blank=metric({games:canonical([],[manual('1',{})]).games});
 assert.equal(blank.value,null);assert.equal(blank.complete,false);
 const zeroImport=metric({imported:imported({pts:0},{expected_games:null})});
 assert.equal(zeroImport.value,0);assert.equal(zeroImport.source,'import');assert.equal(zeroImport.canReconcile,false);
});

test('explicit DNP is a known zero contribution and conflicting DNP stats require review',()=>{
 const result=metric({games:canonical([],[manual('1',{}, {players:[line({}, {dnp:true})]})]).games});
 assert.equal(result.value,0);assert.equal(result.recordedGames,1);assert.equal(result.complete,true);
 const conflicting=metric({games:canonical([],[manual('1',{}, {players:[line({pts:10},{dnp:true})]})]).games});
 assert.equal(conflicting.value,null);assert.equal(conflicting.complete,false);
});

test('partial live statistics cannot satisfy season verification even when sums equal',()=>{
 const games=canonical([final('a',{reb:7},{mode:'full',partial:true})]).games;
 const result=metric({metric:'reb',games,imported:imported({reb:7},{expected_games:1}),game_revision:'revision-1'});
 assert.equal(result.gameTotal,7);assert.equal(result.recordedGames,0);assert.equal(result.canReconcile,false);
});

test('pending duplicate game review blocks reconciliation without discarding the import',()=>{
 const live=final('a',{pts:18}),entry=manual('1',{pts:18},{game_day:live.game_day,opponent:live.opponent});
 const result=metric({games:canonical([live],[entry]).games,imported:imported({pts:18},{expected_games:1}),game_revision:'revision-1'});
 assert.equal(result.value,18);assert.equal(result.blocked,true);assert.equal(result.canReconcile,false);
});

function narrative(){
 // Malakhi's requested workflow; every number/name here is fictional test data.
 const keys=['jefferson|boys|2024–25|varsity','jefferson|boys|2025–26|varsity',key];
 const first={season_key:keys[0],game_revision:'first-1',finals:[],manual:Array.from({length:12},(_,i)=>manual(String(i+1),{pts:10},{season_key:keys[0]}))};
 const second={season_key:keys[1],game_revision:'second-1',finals:[],manual:[manual('1',{pts:22},{season_key:keys[1]})]};
 const current={season_key:key,game_revision:'current-1',manual:[22,19,26,21].map((pts,i)=>manual(String(i+1),{pts})),finals:[final('home-opener',{pts:28})]};
 return {players:[{id:'athlete-1',name:'Example Athlete',school:'jefferson',program:'boys',first_season:2024}],
  memberships:keys.map(k=>member(k)),imports:[imported({pts:286},{season_key:keys[0],expected_games:28}),
   imported({pts:472},{id:'import-2',season_key:keys[1],expected_games:30})],reconciliations:[],records:[],seasons:[first,second,current]};
}

test('Malakhi workflow: prior totals plus four coach games and first live final equal one career total',()=>{
 const book=narrative(),snapshot=JSON.stringify(book);
 const result=Book.career(book,'athlete-1','pts',key);
 assert.equal(result.total,874);assert.equal(result.remaining,126);assert.equal(result.reached,false);
 assert.deepEqual(result.seasons.map(s=>s.value),[286,472,116]);
 assert.deepEqual(result.seasons.map(s=>s.source),['import','import','games']);
 assert.equal(result.complete,true);assert.equal(result.verified,true);assert.deepEqual(result.missingSeasons,[]);
 assert.equal(JSON.stringify(book),snapshot);
 book.seasons[2].finals.push(final('game-six',{pts:20},{game_day:'2026-12-04'}));
 assert.equal(Book.career(book,'athlete-1','pts',key).total,894);
 book.seasons[0].manual.push(manual('13',{pts:9},{season_key:book.seasons[0].season_key}));
 assert.equal(Book.career(book,'athlete-1','pts',key).total,894);
});

test('career totals do not combine other schools, programs, levels, future seasons or other athletes',()=>{
 const book=narrative();
 for(const scope of ['other|boys|2026–27|varsity','jefferson|girls|2026–27|varsity','jefferson|boys|2026–27|jv','jefferson|boys|2027–28|varsity']){
  book.memberships.push(member(scope));book.seasons.push({season_key:scope,finals:[],manual:[manual('1',{pts:999},{season_key:scope})]});
 }
 book.seasons[2].manual[0].players.push(line({pts:500},{player_id:'other-player',name:'Other Player',number:'20'}));
 book.memberships.push(member(key,{player_id:'other-player',name:'Other Player',number:'20'}));
 assert.equal(Book.career(book,'athlete-1','pts',key).total,874);
});

test('first career season exposes missing years instead of silently turning them into zero',()=>{
 const book=narrative();book.seasons.splice(1,1);book.imports.splice(1,1);book.memberships.splice(1,1);
 const result=Book.career(book,'athlete-1','pts',key);
 assert.equal(result.total,402);assert.equal(result.complete,false);assert.equal(result.verified,false);
 assert.deepEqual(result.missingSeasons,['jefferson|boys|2025–26|varsity']);
 assert.equal(result.seasons[1].value,null);
});

test('past game-only seasons remain provisional until full-season coverage is established',()=>{
 const book=narrative();book.imports.shift();
 const result=Book.career(book,'athlete-1','pts',key);
 assert.equal(result.total,708);assert.equal(result.complete,false);
 assert.equal(result.seasons[0].historicalUnconfirmed,true);
});

test('opening a historical season does not turn incomplete old game logs into verified season totals',()=>{
 const book=narrative(),pastKey=book.seasons[0].season_key;book.active_season_year=2026;book.imports.shift();
 const past=Book.career(book,'athlete-1','pts',pastKey);
 assert.equal(past.total,120);assert.equal(past.seasons.length,1);
 assert.equal(past.seasons[0].historicalUnconfirmed,true);assert.equal(past.complete,false);assert.equal(past.verified,false);
 book.imports.unshift(imported({pts:286},{season_key:pastKey,expected_games:28}));
 const importedPast=Book.career(book,'athlete-1','pts',pastKey);
 assert.equal(importedPast.total,286);assert.equal(importedPast.complete,true);assert.equal(importedPast.verified,true);
 book.imports[0].totals.pts=120;book.imports[0].expected_games=12;
 book.reconciliations.push({season_key:pastKey,player_id:'athlete-1',metric:'pts',import_version:book.imports[0].version,game_revision:'first-1'});
 const verifiedPast=Book.career(book,'athlete-1','pts',pastKey);
 assert.equal(verifiedPast.total,120);assert.equal(verifiedPast.seasons[0].source,'games');
 assert.equal(verifiedPast.seasons[0].historicalUnconfirmed,false);assert.equal(verifiedPast.verified,true);
});

test('active season metadata is validated and cannot certify years before the selected year',()=>{
 const book=narrative(),pastKey=book.seasons[0].season_key;book.imports.shift();
 for(const active of [undefined,null,'2026',NaN,2026.5,1899,2201]){
  book.active_season_year=active;
  assert.equal(Book.career(book,'athlete-1','pts',pastKey).verified,true);
 }
 book.active_season_year=2024;
 const selectedLater=Book.career(book,'athlete-1','pts',key);
 assert.equal(selectedLater.seasons[0].historicalUnconfirmed,true);assert.equal(selectedLater.verified,false);
});

test('career milestone reports reaching or exceeding 1000 without a negative remainder',()=>{
 const book=narrative();book.imports[0].totals.pts=412;
 const result=Book.career(book,'athlete-1','pts',key);
 assert.equal(result.total,1000);assert.equal(result.remaining,0);assert.equal(result.reached,true);
 book.imports[0].totals.pts=413;
 assert.equal(Book.career(book,'athlete-1','pts',key).remaining,0);
});
