const {test}=require('node:test'),a=require('node:assert/strict');
const {milestone}=require('../season-milestones');
const baseline={through:'2026-11-20',points:900};
test('only games after verified inclusive cutoff add to career total',()=>{
 const m=milestone(baseline,[{id:'old',game_day:'2026-11-20',points:80},{id:'new',game_day:'2026-11-21',points:20}]);
 a.equal(m.total,920);a.equal(m.remaining,80);
});
test('zero and unknown coverage are distinct',()=>{
 const m=milestone(baseline,[{id:'a',game_day:'2026-11-21',points:0},{id:'b',game_day:'2026-11-22',points:null}]);
 a.equal(m.recordedGames,1);a.equal(m.missingGames,1);
});
test('duplicate game rejected',()=>{
 const g={id:'a',game_day:'2026-11-21',points:20};
 a.throws(()=>milestone(baseline,[g,g]),/Duplicate/);
});
test('milestone reached and invalid inputs',()=>{
 a.equal(milestone({...baseline,points:1001},[]).remaining,0);
 a.throws(()=>milestone({...baseline,points:-1},[]));
 a.throws(()=>milestone({...baseline,through:'2026-02-30'},[]));
});
