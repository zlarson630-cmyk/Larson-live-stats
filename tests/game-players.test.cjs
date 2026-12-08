const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({});
for(const file of ['basketball-jersey.js','game-players.js','pregame-label.js'])vm.runInContext(fs.readFileSync(file,'utf8'),ctx);
const update=vm.runInContext('GamePlayers.update',ctx);
test('game roster edits preserve player stats and lineup history through inactive and active status',()=>{
 const s={rosters:{home:[{number:'02',name:'Old'}]},startingLineups:{home:['02']},pendingSubs:[{team:'home',expected:'02,11',out:['02'],in:['12']}],events:[{team:'home',kind:'score',scorer:'02',points:2}]};
 update(s,'home',{...s.rosters.home[0]},'32','Corrected',true);
 assert.equal(s.rosters.home[0].inactive,true);assert.equal(s.events[0].scorer,'32');assert.deepEqual(s.startingLineups.home,['32']);assert.equal(s.pendingSubs[0].expected,'11,32');
 update(s,'home',null,'00','JV call-up',false);
 assert.throws(()=>update(s,'home',null,'32','Duplicate',false),/already in use/);
 assert.throws(()=>update(s,'home',{number:'32',name:'Stale'},'12','Name',false),/changed/);
 update(s,'home',{...s.rosters.home[0]},'32','Corrected',false);
 assert.equal(s.rosters.home[0].inactive,undefined);assert.equal(s.events.length,1);
});
test('Pre-game starts exactly thirty minutes before a basketball tip and yields to live or final',()=>{
 const tip='2026-12-09T01:00:00Z',now=Date.parse(tip);
 const label=(offset,status='upcoming')=>ctx.basketballPregameLabel(tip,status,'basketball',now+offset);
 assert.equal(label(-1800001),'');assert.equal(label(-1800000),'Pre-game');assert.equal(label(180000),'Pre-game');
 assert.equal(label(0,'live'),'');assert.equal(label(0,'final'),'');assert.equal(label(86400000),'');
 assert.equal(ctx.basketballPregameLabel(null),'');
});
