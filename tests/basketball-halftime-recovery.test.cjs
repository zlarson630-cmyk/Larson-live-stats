const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const {half,gap,seed,parse,backfill}=require('../basketball-halftime-recovery.js');
const seconds=g=>g.clockFormat==='halves'?1200:480;
const made=(id,period,team,points,time='7:00')=>({id,period,team,points,time,kind:'score',scorer:'12'});
const fixture=()=>({
 version:101,libraryStatus:'active',period:2,seconds:0,running:false,
 scores:{home:2,away:1},fouls:{home:3,away:2},timeouts:{home:4,away:3},
 events:[made('p2',2,'home',2),made('p1',1,'away',1)],
 rosters:{away:[{number:'12'},{number:'22'}],home:[{number:'12'},{number:'22'}]}
});
const rows=(game,text)=>{let i=0;return parse(game,text,seconds,()=>`replay-${++i}`);};
test('Quick Score keeps period-one plays and starts the second half stopped',()=>{
 const g=fixture(),original=structuredClone(g.events);
 seed(g,{home:33,away:23},101,seconds);
 assert.deepEqual(g.scores,{home:33,away:23});
 assert.deepEqual(g.events,original);
 assert.deepEqual(gap(g),{home:31,away:22});
 assert.equal(g.period,3);assert.equal(g.seconds,480);assert.equal(g.running,false);
 assert.equal(g.statCoveragePartial,true);
});
test('seed preserves already recorded second-half plays, clock and mode',()=>{
 const g={...fixture(),period:3,seconds:334,scoringMode:'full'};
 g.events.unshift(made('second-half',3,'away',3));g.scores.away+=3;
 seed(g,{home:33,away:23},101,seconds);
 assert.deepEqual(g.scores,{home:33,away:26});
 assert.equal(g.events[0].id,'second-half');assert.equal(g.seconds,334);assert.equal(g.scoringMode,'full');
 seed(g,{home:33,away:23},101,seconds);
 assert.deepEqual(g.scores,{home:33,away:26});
});
test('matching video stats are inserted before the second half without double scoring or changing current fouls',()=>{
 const g={...fixture(),period:4,seconds:10};
 g.events.unshift(made('p4',4,'home',3));g.scores.home+=3;
 seed(g,{home:5,away:3},101,seconds);
 const events=rows(g,'1, 5:42, home, make3, 22, 12\n1, 4:42, away, make2, 12\n1, 2:42, home, oreb, 12\n2, 5:42, away, foul, 22\n2, 4:41, home, turnover, 22, 12');
 const fouls={...g.fouls},scores={...g.scores},clock=g.seconds;
 backfill(g,events,101);
 assert.deepEqual(g.scores,scores);assert.deepEqual(g.fouls,fouls);assert.equal(g.seconds,clock);
 assert.deepEqual(g.events.map(x=>x.id),['p4','p2','replay-5','replay-4','p1','replay-3','replay-2','replay-1'].sort((a,b)=>{
   const x=g.events.find(e=>e.id===a),y=g.events.find(e=>e.id===b);
   return y.period-x.period||x.time.localeCompare(y.time);
 }));
 assert.deepEqual(gap(g),{away:0,home:0});assert.equal(g.statCoveragePartial,true);
 assert.equal(events[2].reboundType,'offensive');
 assert.deepEqual(events[4].steal,{team:'away',player:'12'});
 assert.throws(()=>backfill(g,events,101),/no outstanding/);
});
test('reject live-clock, stale, finalized, demo, invalid and mismatched writes',()=>{
 const g=fixture();
 for(const bad of [{running:true},{libraryStatus:'completed'},{demo:true},{version:102}]){
  const changed={...structuredClone(g),...bad},before=structuredClone(changed);
  assert.throws(()=>seed(changed,{home:4,away:4},101,seconds));assert.deepEqual(changed,before);
 }
 assert.throws(()=>seed(g,{home:1,away:4},101,seconds),/official halftime/);
 assert.throws(()=>seed(g,{home:NaN,away:4},101,seconds),/official halftime/);
 seed(g,{home:4,away:4},101,seconds);
 const before=structuredClone(g);
 assert.throws(()=>backfill(g,rows(g,'2 2:22 home make2 12'),101),/exactly 3 away and 2 home/);
 assert.deepEqual(g,before);
 for(const input of ['3 2:00 home make2 12','1 8:01 away miss2 12','1 2:00 away make2 99','1 2:00 away make2 12 12']) assert.throws(()=>rows(g,input),/Row 1/);
});
test('college halves advance to H2 using configured period length',()=>{
 const g={...fixture(),events:[],scores:{away:0,home:0},period:1,clockFormat:'halves'};
 seed(g,{away:11,home:10},101,seconds);
 assert.equal(half(g),1);assert.equal(g.period,2);assert.equal(g.seconds,1200);
});
test('scorer entry point confirms seed and atomically commits replay through write()',async()=>{
 const g=fixture(),nodes=new Map(),notices=[];
 const el=id=>{if(!nodes.has(id))nodes.set(id,{hidden:true,addEventListener(){},reset(){},showModal(){this.open=true},close(){this.open=false}});return nodes.get(id);};
 const ctx=vm.createContext({document:{},el,state:g,id:'SYNTHETIC',canWrite:()=>true,gameLocked:()=>false,
   pendingWrites:0,basketballConflict:false,wfDraft:null,wfBusy:false,wfSubmitting:false,confirm:()=>true,
   SoccerBrand:{name:(s,side)=>side},basketballPeriodSeconds:seconds,scorerToast:m=>notices.push(m),
   crypto:require('node:crypto'),structuredClone,write:async fn=>{fn(g);g.version++;return true;}});
 ctx.window=ctx;
 vm.runInContext(readFileSync('basketball-halftime-recovery.js','utf8'),ctx);
 const html=readFileSync('basketball.html','utf8');
 assert.match(html,/id="quickHalftimeButton"/);assert.match(html,/id="backfillHalftimeButton"/);assert.match(html,/src="basketball-halftime-recovery.js"/);
 ctx.renderHalftimeRecovery();
 assert.equal(el('quickHalftimeButton').hidden,false);
 el('quickHalftimeButton').onclick();
 assert.ok(el('halftimeRecovery').open);
 el('halftimeScore-away').valueAsNumber=3;el('halftimeScore-home').valueAsNumber=4;
 const submit=()=>el('halftimeRecoveryForm').onsubmit({preventDefault(){}});
 await submit();
 ctx.renderHalftimeRecovery();
 assert.equal(el('backfillHalftimeNotice').hidden,false);
 assert.equal(el('halftimeRecovery').open,false);
 assert.deepEqual({...g.scores},{away:3,home:4});
 el('backfillHalftimeButton').onclick();
 el('halftimeReplayRows').value='1 2:42 away make2 12\n2 5:42 home make2 22';
 await submit();
 assert.deepEqual({...g.scores},{away:3,home:4});
 assert.equal(g.events.length,4);
 ctx.renderHalftimeRecovery();
 assert.equal(el('backfillHalftimeButton').hidden,true);
 assert.equal(notices.at(-1),'First-half replay saved. Score unchanged.');
});
