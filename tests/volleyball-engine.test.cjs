const test=require("node:test"),assert=require("node:assert/strict"),v=require("../volleyball/engine.cjs");
const ev=(id,team,type="rally",extra={})=>({id:String(id),team,type,...extra});
test("rally scoring, service transfer, set win",()=>{let e=[];for(let i=0;i<25;i++)e.push(ev(i,"home"));const s=v.replay(e);assert.equal(s.setsWon.home,1);assert.equal(s.sets[0].home,25);assert.equal(s.serving,"away");});
test("deuce requires two-point lead",()=>{let e=[];for(let i=0;i<24;i++){e.push(ev("h"+i,"home"),ev("a"+i,"away"));}e.push(ev("h24","home"));assert.equal(v.replay(e).sets.length,0);e.push(ev("h25","home"));assert.equal(v.replay(e).sets.length,1);});
test("best of five deciding set targets fifteen",()=>{let e=[],n=0;let id=0;for(const [index,team] of ["home","away","home","away","home"].entries())for(let p=0;p<(index===4?15:25);p++)e.push(ev(id++,team));const s=v.replay(e);assert.equal(s.completed,true);assert.equal(s.setsWon.home,3);assert.equal(s.sets[4].home,15);});
test("statistics are explicitly attributed",()=>{const s=v.replay([ev("1","away"),ev("2","home","stat",{playerId:"11",stat:"kill"})]);assert.equal(s.stats.home["11"].kill,1);assert.equal(s.stats.away["11"],undefined);});
test("corrections replay without stale points",()=>{const events=[ev("1","home"),ev("2","away")];assert.deepEqual(v.replay(v.edit(events,"2",ev("x","home"))).points,{home:2,away:0});assert.deepEqual(v.replay(v.remove(events,"1")).points,{home:0,away:1});});
test("invalid and duplicate events rejected",()=>{assert.throws(()=>v.replay([ev("1","home"),ev("1","away")]));assert.throws(()=>v.replay([ev("1","other")]));});
test("no scoring after match end",()=>{let e=[],id=0;for(let set=0;set<3;set++)for(let p=0;p<25;p++)e.push(ev(id++,"home"));assert.throws(()=>v.replay([...e,ev(id,"away")]));});

test("timeouts track each team and can be undone",()=>{const events=[ev("1","home","timeout"),ev("2","away","timeout"),ev("3","home","timeout")];const s=v.replay(events);assert.equal(s.timeouts.home,2);assert.equal(s.timeouts.away,1);const revised=v.replay(v.remove(events,"3"));assert.equal(revised.timeouts.home,1);});
test("best of three ends after two winning sets",()=>{const events=[];let id=0;for(let set=0;set<2;set++)for(let point=0;point<25;point++)events.push(ev(id++,"away"));const s=v.replay(events,{rules:{bestOf:3}});assert.equal(s.completed,true);assert.equal(s.setsWon.away,2);});
test("no timeout after completed match",()=>{const events=[];let id=0;for(let set=0;set<3;set++)for(let point=0;point<25;point++)events.push(ev(id++,"home"));assert.throws(()=>v.replay([...events,ev(id,"away","timeout")]));});

test("final set score remains visible after match completion",()=>{let events=[],id=0;for(let set=0;set<3;set++)for(let point=0;point<25;point++)events.push(ev(id++,"home"));const state=v.replay(events);assert.deepEqual(state.points,{home:25,away:0});assert.equal(state.completed,true);});
test("starting serve alternates by set, not by winner",()=>{let events=[],id=0;for(let point=0;point<25;point++)events.push(ev(id++,"home"));let state=v.replay(events,{firstServer:"home"});assert.equal(state.serving,"away");for(let point=0;point<25;point++)events.push(ev(id++,"home"));state=v.replay(events,{firstServer:"home"});assert.equal(state.serving,"home");});
test('a set-ending kill and assist count as one rally and undo together',()=>{
 const prior=Array.from({length:24},(_,i)=>ev(i,'home'));
 const point=ev('last','home','rally',{credits:[{stat:'kill',playerId:'11'},{stat:'assist',playerId:'7'}]});
 const events=[...prior,point], result=v.replay(events);
 assert.equal(result.setsWon.home,1);assert.deepEqual(result.stats.home,{'11':{kill:1},'7':{assist:1}});
 const before=v.replay(v.remove(events,'last'));
 assert.equal(before.points.home,24);assert.deepEqual(before.stats.home,{});
});
test('opponent error credits the losing player while a dig never adds a point',()=>{
 const result=v.replay([ev('d','home','stat',{stat:'dig',playerId:'4'}),ev('p','away','rally',{reason:'error',credits:[{stat:'error',playerId:'6'}]})]);
 assert.deepEqual(result.points,{away:1,home:0});assert.deepEqual(result.stats.home,{'4':{dig:1},'6':{error:1}});
});
