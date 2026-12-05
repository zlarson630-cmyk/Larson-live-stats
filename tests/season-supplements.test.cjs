const {test}=require('node:test'),a=require('node:assert/strict');
const {merge,entries}=require('../season-supplements.js');
test('fill missing fields without changing live points or recorded zeros',()=>{
 const live=[{number:'12',name:'Example',stats:{pts:18,pf:0}}];
 const manual=[{number:'12',stats:{pts:25,pf:3,reb:7,ast:0,stl:null}}];
 a.deepEqual(merge(live,manual)[0].stats,{pts:18,pf:0,reb:7,ast:0});
 a.deepEqual(live[0].stats,{pts:18,pf:0});
});
test('reject ambiguous, unknown and special jersey identities',()=>{
 const live=[{number:'12',stats:{}},{number:'12',stats:{}},{number:'team',stats:{}},{number:'4',stats:{}}];
 a.deepEqual(merge(live,[{number:'12',stats:{reb:3}},{number:'team',stats:{reb:5}},{number:'4',stats:{reb:-1}}]),live);
});
test('supplements never count as games even when final disappears',()=>{
 const g={id:'a',game_day:'2026-12-02',opponent:'Example'};
 const s={live_game_id:'a',game_day:g.game_day,opponent:g.opponent};
 a.equal(entries([g,g],[s]).length,1);
 a.equal(entries([],[s]).length,0);
 a.equal(entries([g,{...g,id:'b'}],[s]).length,2);
});
test('historical games remain, matching historical entries not double counted',()=>{
 const g={id:'a',game_day:'2026-12-02',opponent:'Example Team'};
 a.equal(entries([g],[{game_day:g.game_day,opponent:' example  team '},{game_day:'2026-12-01',opponent:'Other'}]).length,2);
});
