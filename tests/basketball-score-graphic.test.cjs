const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const ctx=vm.createContext({remaining:g=>g.seconds,basketballPeriodSeconds:g=>g.clockFormat==='halves'?1200:480,
 basketballRegulationPeriods:f=>f==='halves'?2:4,basketballPeriodLabel:(g,p)=>p>4?'OT':'Q'+p,
 basketballJerseyLabel:n=>n,basketballMakesOnly:g=>g.scoringMode==='basic'||g.statCoveragePartial,
 SoccerBrand:{name:(g,t)=>g[t]}});
for(const f of ['basketball-box-score.js','basketball-score-graphic.js'])vm.runInContext(fs.readFileSync(f,'utf8'),ctx);
const api=vm.runInContext('BasketballScoreGraphic',ctx);
const play=(team,period,points,scorer)=>({team,period,points,scorer,kind:'score'});
const game=()=>({away:'Away',home:'Home',period:2,seconds:0,running:false,scoringMode:'full',
 scores:{away:3,home:2},events:[play('away',1,3,'01'),play('home',2,2,'2')],
 rosters:{away:[{number:'01',name:'Visitor'}],home:[{number:'2',name:'Starter'}]}});
test('halftime: second quarter at zero or unstarted third; never a normal stoppage',()=>{
 const g=game();
 assert.equal(api.stage(g),'halftime');
 assert.equal(api.stage({...g,seconds:1}),null);
 assert.equal(api.stage({...g,period:3,seconds:480}),'halftime');
 assert.equal(api.stage({...g,period:3,seconds:480,running:true}),null);
 assert.equal(api.stage({...g,period:3,seconds:480,events:[...g.events,play('home',3,3,'2')]}),null);
 assert.equal(api.stage({...g,libraryStatus:'scheduled'}),null);
 assert.equal(api.stage({...g,clockFormat:'halves',period:1}),'halftime');
 assert.equal(api.stage({...g,clockFormat:'halves',period:2,seconds:1200,events:g.events.slice(0,1)}),'halftime');
});
test('final: saves use actual scores, 0 is valid, and include overtime',()=>{
 const g=game();
 const card=api.model({...g,period:5,libraryStatus:'completed',scores:{home:6,away:3},
  events:[...g.events,play('home',4,1,'2'),play('home',5,3,'2')]});
 assert.equal(card.moment,'final');
 assert.equal(card.labels.at(-1),'OT');
 assert.equal(card.teams[1].periods[4],3);
 assert.equal(card.teams[1].leaders[0].name,'Starter');
 assert.equal(card.teams[1].leaders[0].points,6);
 assert.equal(api.stage({...g,scores:{home:0,away:0}}),'halftime');
 assert.equal(api.stage({...g,scores:{home:0,away:null}}),null);
});
test('scorebook avoids attempt math; a mismatched log does not invent splits',()=>{
 const g=game();
 const card=api.model({...g,scoringMode:'basic'});
 assert.equal(card.teams[0].stats[1][0],'3-PT MADE');
 assert.equal(card.teams[0].stats[1][2],undefined);
 const bad=api.model({...g,scores:{away:7,home:2}});
 assert.equal(bad.teams[0].score,7);
 assert.equal(bad.teams[0].periods[0],null);
 assert.equal(bad.teams[0].leaders.length,0);
 assert.equal(bad.teams[1].stats.length,0);
});

test('both cards rank five scorers per team independently and don’t pad short lists',()=>{
 const g=game();
 const scored=[play('away',1,1,'4'),play('away',1,2,'5'),play('away',2,2,'8'),
  play('away',1,2,'7'),play('away',2,3,'3'),play('away',2,3,'10'),play('home',2,2,'2')];
 scored.push(play('away',2,3,null));
 const scoredGame={...g,events:scored,scores:{away:16,home:2}};
 for(const view of [scoredGame,{...scoredGame,libraryStatus:'completed'}]){
  const card=api.model(view);
  assert.deepEqual(Array.from(card.teams[0].leaders,p=>p.name),['#3','#10','#5','#7','#8']);
  assert.deepEqual(Array.from(card.teams[0].leaders,p=>p.points),[3,3,2,2,2]);
  assert.equal(card.teams[1].leaders.length,1);
 }
 assert.equal(api.model({...scoredGame,scoringMode:'basic',events:scored.map(e=>({...e,individualTracking:false}))}).teams[0].leaders.length,0);
});
