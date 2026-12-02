const {test}=require('node:test'),assert=require('node:assert/strict');
const {fixtureApp}=require('./helpers/fixture-app.cjs');

function basketball(){
 const a=fixtureApp();
 a.file('soccer-brand.js');a.file('basketball-jersey.js');a.file('basketball-box-score.js');
 a.html('basketball.html');a.file('cloud.js');
 return a;
}
const change=(a,side,row,key,value)=>a.node(side+'Roster-tbody').input({target:{dataset:{row:String(row),key},value}});
test('legacy rosters and optional details round-trip, including leading zeros, commas, and inch marks',()=>{
 const a=basketball(),e=a.ctx.BasketballRosterEditor;
 const legacy=e.parse('05, Taylor Fox, 6\'2", Senior, TAY-lor\n00\tCasey O’Neil');
 assert.equal(legacy[0].pronunciation,'TAY-lor');
 assert.equal(legacy[1].name,'Casey O’Neil');
 legacy[0].name='Fox, Taylor';legacy[0].weight='180 lbs';legacy[0].position='SG, SF';
 const encoded=e.serialize(legacy);
 assert.deepEqual(e.parse(encoded),legacy);
 assert.equal(e.serialize(legacy,e.publicKeys),'"Fox, Taylor"'.replace(/^/, '05, ')+', 6\'2", Senior\n00, Casey O’Neil');
});
test('the same row controls add and update players in saved seasons and game drafts',async()=>{
 const a=basketball();await a.ready();
 a.node('seasonTeam').value='Jefferson';a.node('seasonProgram').value='girls';
 change(a,'season',0,'number','00');change(a,'season',0,'name','Sam Rivera');
 a.node('seasonRoster-.bre-add').onclick();
 change(a,'season',1,'number','0');change(a,'season',1,'name','Lee Ellis');
 change(a,'season',1,'height','6-1');change(a,'season',1,'weight','175');change(a,'season',1,'position','PG');
 await a.run('saveManagedRoster()');
 a.run('loadManagedRoster()');
 change(a,'season',1,'position','SG');
 await a.run('saveManagedRoster()');
 const key='jefferson|girls|2026–27';
 const saved=a.ctx.CloudLibrary.rosters()[key];
 a.node('home').value='Jefferson';a.node('homeProgram').value='girls';
 a.run("loadSeason('home')");
 assert.match(a.node('homeRoster-tbody').innerHTML,/Sam Rivera/);
 change(a,'home',0,'name','Sammy Rivera');
 a.node('homeRoster-.bre-add').onclick();
 change(a,'home',2,'number','12');change(a,'home',2,'name','Jamie Green');
 a.run("loadSeason('home')");
 await a.run('createGame()');
 const roster=a.db.tables.live_games[0].state.rosters.home;
 assert.deepEqual(roster.map(({number,name})=>[number,name]),[['00','Sammy Rivera'],['0','Lee Ellis'],['12','Jamie Green']]);
 assert.equal(roster[0].height,'');assert.equal(roster[0].weight,'');assert.equal(roster[0].position,'');
 assert.equal(roster[1].position,'SG');assert.equal(roster[1].weight,'175');
 assert.equal(a.ctx.CloudLibrary.rosters()[key],saved);
});
test('incomplete and duplicate rows block game creation without clearing drafts',async()=>{
 const a=basketball();await a.ready();
 change(a,'home',0,'number','5');await a.run('createGame()');
 assert.match(a.node('sync').textContent,/Home roster: Player 1: enter a name/);
 change(a,'home',0,'name','Sam');
 a.node('homeRoster-.bre-add').onclick();
 change(a,'home',1,'number','05');change(a,'home',1,'name','Lee');
 await a.run('createGame()');
 assert.match(a.node('sync').textContent,/already in use/);
 assert.equal(a.db.tables.live_games.length,0);
 change(a,'home',1,'number','6');await a.run('createGame()');
 assert.equal(a.db.tables.live_games[0].state.rosters.home[0].name,'Sam');
});
