const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');

function setup(mode='full',options={},fast=false,storage=new Map()){
 const prefix=fs.readFileSync('tests/live.test.cjs','utf8').split('\ntest(')[0];
 const shared={exports:{}};
 new Function('require','module',prefix+'\nmodule.exports={app,cloud,initial};')(require,shared);
 const {app,cloud,initial}=shared.exports;
 const a=app(storage,fast?'':'?fastScore=0'),lookup=a.ctx.document.getElementById;
 a.ctx.document.getElementById=id=>{
  const node=lookup(id);
  node.style.setProperty=()=>{};node.dataset={};
  return node;
 };
 a.ctx.crypto=crypto;a.ctx.matchMedia=()=>({matches:true});
 const game={...structuredClone(initial),scoringMode:mode,offenseTeam:'home',reboundPrompts:true,
  rosters:{home:[{number:'11',name:'Shooter'},{number:'02',name:'Passer'},{number:'04',name:'Home rebounder'}],away:[{number:'24',name:'Visitor shooter'},{number:'04',name:'Visitor rebounder'}]},...options};
 const db=cloud(a,{game});
 a.run(fs.readFileSync('basketball-workflow.js','utf8'));
 a.run(fs.readFileSync('basketball-play-order.js','utf8'));
 a.run("wfLayout='computer'");
 return {...a,db,async command(text){a.node('wfCommand').value=text;await a.ctx.wfSubmit({preventDefault(){}});return db.row();}};
}

test('jersey labels remove entry padding and keep zero and double zero distinct',()=>{
 const a=setup();
 assert.deepEqual(['03','3','13','0','00','01, 04'].map(a.ctx.basketballJerseyLabel),['3','3','13','0','00','1, 4']);
});

test('one-person book entry credits points and personal/team fouls while keeping the arrow separate',async()=>{
 const a=setup('streamlined',{possession:'away'});
 let game=await a.command('H Y 11');
 assert.equal(game.scores.home,3);
 assert.equal(game.events[0].scorer,'11');
 assert.equal(game.offenseTeam,'away');
 assert.equal(game.possession,'away');
 game=await a.command('F V 24');
 assert.equal(game.fouls.away,1);
 assert.equal(game.events[0].player,'24');
 assert.equal(a.ctx.basketballBoxScore(game).totals.away['24'].pf,1);
 await a.ctx.undo();
 assert.equal(a.db.row().fouls.away,0);
 await a.ctx.undo();
 assert.equal(a.db.row().scores.home,0);
 assert.equal(a.db.row().offenseTeam,'home');
});

test('a complete keyboard sequence links assist, rebound and block without duplicate shots',async()=>{
 const a=setup();
 let game=await a.command('H Y 11 G 02');
 assert.equal(game.events.length,1);
 assert.equal(game.events[0].assist,'02');
 assert.equal(game.offenseTeam,'away');
 game=await a.command('V J 24 K 04 D 02');
 assert.equal(game.events.length,2);
 const miss=game.events[0];
 assert.equal(miss.scorer,'24');
 assert.deepEqual(JSON.parse(JSON.stringify(miss.block)),{team:'home',player:'04'});
 assert.deepEqual(JSON.parse(JSON.stringify(miss.rebound)),{team:'home',player:'02',type:'defensive'});
 assert.equal(game.offenseTeam,'home');
 const box=a.ctx.basketballBoxScore(game);
 assert.equal(box.totals.home['04'].blk,1);
 assert.equal(box.totals.home['02'].reb,1);
 assert.equal(box.totals.home['02'].ast,1);
 await a.ctx.undo();
 assert.equal(a.db.row().events.length,1);
 assert.equal(a.ctx.basketballBoxScore(a.db.row()).teams.home.blk,0);
 assert.equal(a.db.row().offenseTeam,'away');
});

test('a turnover switches possession once, and the linked steal credits the opponent',async()=>{
 const a=setup();
 let game=await a.command('H J 11 M O 04');
 assert.equal(game.offenseTeam,'home');
 assert.equal(a.ctx.basketballBoxScore(game).teams.home.oreb,1);
 game=await a.command('T 02');
 assert.equal(game.offenseTeam,'away');
 assert.equal(game.events[0].team,'home');
 assert.equal(a.run('wfDraft.stage'),'steal');
 game=await a.command('24');
 assert.equal(game.offenseTeam,'away');
 assert.deepEqual(JSON.parse(JSON.stringify(game.events[0].steal)),{team:'away',player:'24'});
 const box=a.ctx.basketballBoxScore(game);
 assert.equal(box.teams.home.to,1);assert.equal(box.teams.away.stl,1);
});

test('prompt toggle and Streamlined stop at the miss; free throws leave possession for confirmation',async()=>{
 const a=setup('streamlined');
 let game=await a.command('H E 11 G');
 assert.equal(game.offenseTeam,'home');
 assert.equal(game.events[0].assist,'na');
 game=await a.command('H J 11 M');
 assert.equal(a.run('wfDraft'),null);
 assert.equal(a.ctx.basketballBoxScore(game).teams.home.fga,1);
 await a.ctx.wfSetMode('full');await a.ctx.wfSetPrompts(false);
 await a.command('H J 11 M');
 assert.equal(a.run('wfDraft'),null);
 assert.equal(a.db.row().statCoveragePartial,true);
});

test('invalid players and self-assists can be corrected without double scoring',async()=>{
 const a=setup();
 await a.command('H Y 99 G');
 assert.equal(a.db.row().events.length,0);
 await a.command('11 G 11');
 assert.equal(a.db.row().scores.home,3);
 assert.equal(a.run('wfDraft.stage'),'assist');
 await a.command('02');
 assert.equal(a.db.row().scores.home,3);
 assert.equal(a.db.row().events[0].assist,'02');
 assert.equal(a.run('wfDraft'),null);
});

test('failed saves keep the draft for retry and viewers cannot write',async()=>{
 const a=setup('basic');
 a.ctx.write=async()=>false;
 await a.command('J 11');
 assert.equal(a.db.row().events.length,0);
 assert.equal(a.run('wfDraft.action'),'shot');
 a.run('owner=false');
 await a.command('Y 11');
 assert.equal(a.db.row().events.length,0);
});

test('minutes require five starters and integrate substitutions at their game clock',()=>{
 const a=setup();
 const game={period:1,seconds:360,running:false,startingLineups:{home:['1','2','3','4','5']},events:[{kind:'substitution',team:'home',period:1,time:'7:00',out:'1',in:'6'}]};
 const minutes=a.ctx.wfMinutes(game,'home');
 assert.equal(minutes['1'],60);assert.equal(minutes['6'],60);assert.equal(minutes['2'],120);
 assert.equal(a.ctx.wfMinutes({...game,startingLineups:{}},'home'),null);
});

test('switching a timeout from Last Five transfers the charge once and undo refunds the corrected team',async()=>{
 const a=setup('streamlined',{offenseTeam:'away',possession:'home'});
 const game=await a.command('O V'), timeout=game.events[0], submit={preventDefault(){}};
 assert.match(a.node('wfMiniPlays').innerHTML,/data-timeout-play="[^"]+" data-charged-team="away"/);
 assert.match(a.ctx.eventHtml(timeout),/data-timeout-play="[^"]+" data-charged-team="away"/);
 a.ctx.wfOpenTimeoutTeam(timeout.id,'away','wfMiniPlays');
 assert.equal(a.node('wfTimeoutConfirm').textContent,'Charge timeout to Home');
 await Promise.all([a.ctx.wfSaveTimeoutTeam(submit),a.ctx.wfSaveTimeoutTeam(submit)]);
 const fixed=a.db.row();
 assert.deepEqual(fixed.timeouts,{home:4,away:5});
 assert.deepEqual(fixed.events,[{...timeout,team:'home'}]);
 for(const field of ['scores','running','seconds','offenseTeam','possession'])assert.deepEqual(fixed[field],game[field]);
 assert.match(a.node('wfMiniPlays').innerHTML,/data-charged-team="home"/);
 assert.match(a.ctx.eventHtml(fixed.events[0]),/data-charged-team="home"/);
 await a.ctx.undo();
 assert.deepEqual(a.db.row().timeouts,{home:5,away:5});
});

test('Game Flow can reassign an older legacy timeout and rejects stale corrections',async()=>{
 const t={id:'old',kind:'timeout',team:'home',period:1,time:'5:32'};
 const recent=Array.from({length:5},(_,i)=>({id:'new'+i,kind:'timeout',team:'away',period:2,time:'6:00'}));
 const a=setup('streamlined',{events:[...recent,t],timeouts:{home:4,away:1},period:2});
 a.ctx.wfRenderMiniFlow();
 assert.doesNotMatch(a.node('wfMiniPlays').innerHTML,/data-timeout-play="old"/);
 assert.match(a.ctx.eventHtml(t),/data-timeout-play="old"/);
 const save=()=>a.ctx.wfSaveTimeoutTeam({preventDefault(){}});
 a.ctx.wfOpenTimeoutTeam(t.id,'home','events');await save();
 assert.deepEqual(a.db.row().events,[...recent,{...t,team:'away'}]);
 assert.deepEqual(a.db.row().timeouts,{home:5,away:0});
 a.ctx.wfOpenTimeoutTeam(t.id,'away','events');
 const changed=structuredClone(a.db.row());changed.events.at(-1).team='home';changed.timeouts={home:4,away:1};
 a.db.replace(changed);await save();
 assert.deepEqual(a.db.row(),changed);
 assert.match(a.node('wfTimeoutStatus').textContent,/timeout changed/);
});

test('a timeout correction respects remaining timeouts, read-only games and injury timeouts',async()=>{
 const t={id:'to',kind:'timeout',team:'away',period:1,time:'1:32'};
 const a=setup('streamlined',{events:[t],timeouts:{home:0,away:4}});
 a.ctx.wfOpenTimeoutTeam(t.id,'away','wfMiniPlays');
 assert.equal(a.node('wfTimeoutConfirm').disabled,true);
 assert.match(a.node('wfTimeoutStatus').textContent,/Home has no timeouts/);
 await a.ctx.wfSaveTimeoutTeam({preventDefault(){}});
 assert.deepEqual(a.db.row().timeouts,{home:0,away:4});
 assert.doesNotMatch(a.ctx.eventHtml({...t,kind:'injury-timeout'}),/data-timeout-play/);
 a.run("state.libraryStatus='completed'");
 assert.doesNotMatch(a.ctx.wfMiniPlayChips(t),/data-timeout-play/);
 a.run("delete state.libraryStatus;owner=false");
 assert.doesNotMatch(a.ctx.eventHtml(t),/data-timeout-play/);
});

test('a timeout for either team preserves ball possession and can be undone',async()=>{
 const a=setup('basic');
 let game=await a.command('O V');
 assert.equal(game.timeouts.away,4);
 assert.equal(game.offenseTeam,'home');
 await a.ctx.undo();
 assert.equal(a.db.row().timeouts.away,5);
 game=await a.command('V J 24');
 assert.equal(game.scores.away,2);
 assert.equal(game.offenseTeam,'away');
});

test('back-to-back submissions cannot duplicate a play while its save is in flight',async()=>{
 const a=setup('basic');
 a.node('wfCommand').value='J 11';
 await Promise.all([a.ctx.wfSubmit({preventDefault(){}}),a.ctx.wfSubmit({preventDefault(){}})]);
 assert.equal(a.db.row().events.length,1);
 assert.equal(a.db.row().scores.home,2);
});

test('N skips an assist and switches possession in Full Suite',async()=>{
 for(const mode of ['basic','streamlined','full']){
  const a=setup(mode,{offenseTeam:'away'});
  const game=await a.command(mode==='basic'?'V Y':mode==='streamlined'?'V Y 24 G':'V Y 24 G N');
  assert.equal(game.offenseTeam,mode==='basic'?'away':'home');
  assert.equal(game.scores.away,3);
  await a.command('H');
  assert.equal(a.db.row().offenseTeam,'home');
 }
});

test('computer Basic records only team totals without asking for a jersey',async()=>{
 const a=setup('basic');
 let game=await a.command('J');
 assert.equal(game.scores.home,2);
 assert.equal(game.events[0].individualTracking,false);
 assert.equal(game.events[0].scorer,null);
 assert.equal(a.run('wfDraft'),null);
 game=await a.command('F V');
 assert.equal(game.fouls.away,1);
 assert.equal(game.events[0].player,null);
 assert.equal(a.run('wfDraft'),null);
});

test('computer actions keep their order across modes and lock unavailable stats',()=>{
 const a=setup();
 const labels=html=>[...html.matchAll(/>([^<>]+)(?:<small>|<\/button>)/g)].map(m=>m[1]);
 const basic=a.ctx.wfComputerActions('basic'),full=a.ctx.wfComputerActions('full'),charted=a.ctx.wfComputerActions('fullchart');
 assert.deepEqual(labels(basic),labels(full));
 assert.deepEqual(labels(full),labels(charted));
 assert.match(basic,/<button[^>]*disabled[^>]*onclick="wfToken\('R'\)"/);
 assert.doesNotMatch(full,/<button[^>]*disabled[^>]*onclick="wfToken\('R'\)"/);
 assert.match(full,/<button[^>]*disabled[^>]*onclick="wfOpenLatestChart\(\)"/);
 assert.doesNotMatch(charted,/<button[^>]*disabled[^>]*onclick="wfOpenLatestChart\(\)"/);
});

test('phone keeps both team scoring buttons visible and credits the chosen player',async()=>{
 const a=setup('basic');a.run("wfLayout='phone';wfRender()");
 const buttons=a.node('wfPhoneTeams').innerHTML;
 for(const t of ['home','away'])for(const n of [1,2,3])assert.ok(buttons.includes("wfPhoneShot('"+t+"',"+n+")"));
 await a.ctx.wfPhoneShot('away',3);
 assert.equal(a.db.row().scores.away,3);
 await a.command('24');
 const game=a.db.row();
 assert.equal(game.scores.away,3);
 assert.equal(game.events[0].scorer,'24');
 assert.equal(game.events[0].individualTracking,true);
 assert.equal(a.run('wfDraft'),null);
 assert.ok(a.node('wfPhoneTeams').innerHTML.includes("wfPhoneShot('home',2)"));
});

test('desktop keys build and save a play without Enter, even while an earlier key is saving',async()=>{
 const a=setup();
 const field=a.node('wfCommand');
 await Promise.all([...('VY24GN')].map(key=>a.press(key,{target:field})));
 const game=a.db.row();
 assert.equal(game.scores.away,3);
 assert.equal(game.events[0].scorer,'24');
 assert.equal(game.events[0].assist,'no-assist');
 const chips=a.node('wfTrail').innerHTML;
 for(const label of ['Away','Y · 3PT','#24','MAKE'])assert.ok(chips.includes(label));
});

test('desktop player entry waits for two digits and preserves the roster number',async()=>{
 const a=setup('full',{rosters:{home:[{number:'5'},{number:'23'}],away:[]}});
 const field=a.node('wfCommand');
 const key=k=>a.press(k,{target:field});
 for(const k of 'Y5')await key(k);
 assert.equal(a.run('wfDraft.stage'),'player');
 assert.match(a.node('wfTrail').innerHTML,/#5/);
 await key('G');
 assert.equal(a.run('wfDraft.stage'),'player');
 assert.match(a.node('wfPrompt').textContent,/two digits/);
 assert.equal(a.db.row().events.length,0);
 await key('Backspace');
 for(const k of '05G')await key(k);
 await key('2');
 await key('Enter');
 assert.equal(a.run('wfDraft.stage'),'assist');
 assert.equal(a.db.row().events[0].assist,null);
 await key('3');
 assert.equal(a.db.row().events[0].scorer,'5');
 assert.equal(a.db.row().events[0].assist,'23');
 assert.equal(a.db.row().offenseTeam,'away');
});

test('Space toggles the clock in the command field and preserves a jersey in progress',async()=>{
 const a=setup('full',{rosters:{home:[{number:'2'},{number:'23'}],away:[]}});
 const field=a.node('wfCommand');
 field.closest=()=>field;
 field.focus();
 await a.press(' ');
 assert.equal(a.db.row().running,true);
 let repeatPrevented=false;
 await a.press(' ',{repeat:true,preventDefault(){repeatPrevented=true;}});
 assert.equal(repeatPrevented,true);
 assert.equal(a.db.row().running,true);

 await a.press('Y');
 await a.press('2');
 await a.press(' ');
 assert.equal(a.db.row().running,false);
 assert.equal(a.run('wfDraft.stage'),'player');
 assert.equal(a.run('wfDigits'),'2');
 assert.equal(a.ctx.document.activeElement,field);

 for(const key of '3GN')await a.press(key);
 assert.equal(a.db.row().scores.home,3);
 assert.equal(a.db.row().events[0].scorer,'23');
});

test('desktop Jump ball works in every mode and updates both possession indicators',async()=>{
 for(const mode of ['basic','streamlined','full','fullchart']){
  const a=setup(mode,{offenseTeam:'home',possession:null});
  assert.match(a.ctx.wfComputerActions(mode),/<button type="button" title="" onclick="wfToken\('B'\)">Jump ball/);
  const field=a.node('wfCommand');
  await Promise.all(['B','V'].map(key=>a.press(key,{target:field})));
  let game=a.db.row();
  assert.equal(game.offenseTeam,'away');
  assert.equal(game.possession,'home');
  assert.equal(game.events.length,1);
  assert.equal(game.events[0].kind,'jump-ball');
  assert.equal(game.events[0].team,'away');
  assert.equal(a.ctx.playLabel(game.events[0]),'Jump ball');
  assert.doesNotMatch(a.ctx.eventHtml(game.events[0]),/Change player/);
  await a.ctx.undo();
  game=a.db.row();
  assert.equal(game.offenseTeam,'home');
  assert.equal(game.possession,null);
  assert.equal(game.events.length,0);
 }
});

test('removing an older jump ball preserves the newer one and its undo history',async()=>{
 const a=setup('basic',{offenseTeam:'home',possession:'away'});
 let game=await a.command('B V');
 const first=game.events[0].id;
 game=await a.command('B H');
 await a.ctx.correctEvent(first);
 assert.equal(a.db.row().events.length,1);
 assert.equal(a.db.row().offenseTeam,'home');
 await a.ctx.undo();
 game=a.db.row();
 assert.equal(game.offenseTeam,'home');
 assert.equal(game.possession,'away');
 assert.equal(game.events.length,0);
});

test('team buttons resolve a jump ball and undo respects later manual possession changes',async()=>{
 const a=setup('basic',{offenseTeam:'home',possession:'home'});
 await a.ctx.wfToken('B');
 await a.ctx.wfSetTeam('away');
 assert.equal(a.db.row().events[0].team,'away');
 await a.ctx.togglePossession();
 await a.ctx.wfSetTeam('home');
 await a.ctx.undo();
 const game=a.db.row();
 assert.equal(game.offenseTeam,'home');
 assert.equal(game.possession,'away');
 assert.equal(game.events.length,0);
});

test('technical fouls track player or bench, preserve possession and support undo',async()=>{
 const a=setup('full');
 let game=await a.command('C V 24');
 assert.equal(game.events[0].foulType,'technical');
 assert.equal(a.ctx.playLabel(game.events[0]),'Technical foul · #24');
 assert.equal(game.fouls.away,1);
 assert.equal(game.offenseTeam,'home');
 assert.equal(game.scores.home,0);
 assert.equal(a.ctx.basketballBoxScore(game).totals.away['24'].tf,1);
 game=await a.command('C H N');
 assert.equal(game.fouls.home,1);
 assert.equal(game.events[0].player,'team');
 await a.ctx.undo();
 assert.equal(a.db.row().fouls.home,0);
 const basic=setup('basic');
 game=await basic.command('C H');
 assert.equal(game.events[0].player,null);
 assert.equal(game.fouls.home,1);
});

test('phone offers a team technical above the roster and saves it in OT without charging a player',async()=>{
 const a=setup('full',{period:5,seconds:95,possession:'away'});
 a.run("wfLayout='phone';wfRender()");
 assert.match(a.node('wfPhoneTeams').innerHTML,/wfPhoneTechnical\('away'\)/);
 a.ctx.wfPhoneTechnical('away');
 assert.equal(a.node('phoneRoster').open,true);
 assert.equal(a.node('phoneTeamTechnical').hidden,false);
 assert.equal(a.node('phoneRosterSkip').textContent,'Cancel');
 assert.match(a.node('phonePlayers').innerHTML,/#24 Visitor shooter/);
 assert.equal(a.db.row().events.length,0);
 const markup=fs.readFileSync('basketball.html','utf8');
 assert.match(markup, /id="phoneTeamTechnical" onclick="wfToken\('N'\)" hidden>Team \/ bench technical<\/button><div id="phonePlayers">/);
 await a.ctx.wfToken('N');
 let game=a.db.row();
 const technical=game.events[0];
 assert.equal(a.node('phoneRoster').open,false);
 assert.equal(technical.period,5);
 assert.equal(technical.time,'1:35');
 assert.equal(technical.team,'away');
 assert.equal(technical.player,'team');
 assert.equal(technical.foulType,'technical');
 assert.equal(game.fouls.away,1);
 assert.equal(game.offenseTeam,'home');
 assert.equal(game.possession,'away');
 assert.equal(a.ctx.basketballBoxScore(game).totals.away['24'],undefined);
 assert.equal(a.ctx.basketballBoxScore(game).teams.away.tf,1);
 assert.match(a.node('phoneLast').textContent,/Technical foul · Team \/ bench/);
 assert.doesNotMatch(a.node('phoneLast').textContent,/#team/);
 await a.ctx.undo();
 assert.equal(a.db.row().events.length,0);
 assert.equal(a.db.row().fouls.away,0);
 await a.ctx.wfPhoneFoul('away');
 assert.equal(a.node('phoneTeamTechnical').hidden,true);
 assert.equal(a.node('phoneRosterSkip').textContent,'Player unknown');
});

test('phone technical still supports a person, and cancelling does not record a foul',async()=>{
 const a=setup('streamlined');
 a.run("wfLayout='phone';wfRender()");
 a.ctx.wfPhoneTechnical('away');
 a.ctx.wfSkip();
 assert.equal(a.db.row().events.length,0);
 a.ctx.wfPhoneTechnical('away');
 await a.ctx.wfToken('24');
 const game=a.db.row();
 assert.equal(game.events[0].player,'24');
 assert.equal(a.ctx.basketballBoxScore(game).totals.away['24'].tf,1);
});

test('Next period starts quarter-format overtime and double overtime at 4:00',async()=>{
 for(const options of [{},{clockFormat:'quarters'},{clockFormat:'quarters',overtimeSeconds:300}]){
  const a=setup('full',{...options,period:4,seconds:0,possession:'home'});
  a.ctx.openBasketballClockSettings();
  assert.match(a.node('basketballClockFields').innerHTML,/basketballOvertimeMinutes[^>]*value="4"/);
  a.ctx.openBasketballNextPeriod();
  assert.equal(a.node('basketballNextPeriodTitle').textContent,'Advance to OT');
  await a.ctx.saveBasketballNextPeriod('keep');
  assert.equal(a.db.row().period,5);
  assert.equal(a.db.row().seconds,240);
  assert.equal(a.db.row().overtimeSeconds,240);
  assert.equal(a.db.row().possession,'home');
  a.ctx.openBasketballNextPeriod();
  await a.ctx.saveBasketballNextPeriod('keep');
  assert.equal(a.db.row().period,6);
  assert.equal(a.db.row().seconds,240);
 }
});

test('overtime length can be overridden before OT without resetting the current clock',async()=>{
 const a=setup('full',{clockFormat:'quarters',overtimeSeconds:300,period:4,seconds:37,possession:'home'});
 a.ctx.openBasketballClockSettings();
 for(let i=1;i<=4;i++)a.node('basketballPeriodMinutes'+i).value='8';
 a.node('basketballOvertimeMinutes').value='5';
 await a.ctx.saveBasketballClockSettings({preventDefault(){}});
 assert.equal(a.db.row().seconds,37);
 assert.equal(a.db.row().overtimeSeconds,300);
 a.ctx.openBasketballNextPeriod();
 await a.ctx.saveBasketballNextPeriod('keep');
 assert.equal(a.db.row().seconds,300);
 a.ctx.openBasketballClockSettings();
 assert.match(a.node('basketballClockFields').innerHTML,/basketballOvertimeMinutes[^>]*value="5" disabled/);
 assert.equal(await a.ctx.saveBasketballClockTime(224,5),true);
 assert.equal(a.db.row().seconds,224);
 assert.equal(a.db.row().overtimeSeconds,300);
});

test('legacy overtime already underway keeps the old period duration and saved clock',()=>{
 for(const [game,duration] of [[{clockFormat:'quarters',overtimeSeconds:300},300],[{clockFormat:'quarters'},300],[{},480]]){
  const a=setup('full',{...game,period:5,seconds:179});
  assert.equal(a.ctx.basketballPeriodSeconds(a.db.row(),5),duration);
  assert.equal(a.db.row().seconds,179);
 }
});

test('custom college halves load each duration and use five-minute overtime by default',async()=>{
 const a=setup();
 a.node('basketballClockSettings').close=()=>{};
 a.node('basketballClockFormat').value='halves';
 a.ctx.renderBasketballClockFields('halves');
 assert.match(a.node('basketballClockFields').innerHTML,/basketballOvertimeMinutes[^>]*value="5"/);
 a.node('basketballPeriodMinutes1').value='18';
 a.node('basketballPeriodMinutes2').value='20';
 a.node('basketballOvertimeMinutes').value='5';
 await a.ctx.saveBasketballClockSettings({preventDefault(){}});
 assert.equal(a.db.row().seconds,1080);
 assert.equal(a.ctx.basketballPeriodLabel(a.db.row()),'H1');
 await a.ctx.changePeriod({period:a.db.row().period,arrow:a.db.row().possession??null},a.db.row().possession??null);
 assert.equal(a.db.row().seconds,1200);
 assert.equal(a.ctx.basketballPeriodLabel(a.db.row()),'H2');
 assert.equal(a.ctx.basketballElapsedAt(a.db.row(),2,1190),1090);
 await a.ctx.changePeriod({period:a.db.row().period,arrow:a.db.row().possession??null},a.db.row().possession??null);
 assert.equal(a.db.row().seconds,300);
 assert.equal(a.ctx.basketballPeriodLabel(a.db.row()),'OT');
});

test('scorer notes and optional feedback remain editable after final without blocking the report',async()=>{
 const a=setup();
 const dialog=a.node('basketballGameText');
 dialog.showModal=()=>{dialog.open=true;};
 dialog.close=()=>{dialog.open=false;};
 const submit={preventDefault(){}};
 a.ctx.openBasketballGameText('scorerNotes');
 a.node('basketballScorerNotes').value='Game-day note';
 await a.ctx.saveBasketballGameText(submit);
 assert.equal(a.db.row().scorerNotes,'Game-day note');

 await a.ctx.markBasketballFinal();
 assert.equal(a.db.row().libraryStatus,'completed');
 assert.equal(dialog.open,false);
 assert.equal(a.node('basketballFinalReports').hidden,false);
 assert.equal(a.ctx.document.activeElement,a.node('basketballFinalDownload'));
 a.ctx.openBasketballGameText('scorerFeedback');
 assert.equal(dialog.open,true);
 assert.equal(a.node('basketballGameTextTitle').textContent,'Postgame feedback');
 a.node('basketballFeedbackWell').value='Keyboard scoring';
 a.node('basketballFeedbackDifficult').value='Rebounds';
 a.node('basketballFeedbackChange').value='More practice examples';
 await a.ctx.saveBasketballGameText(submit);
 assert.equal(a.db.row().scorerFeedback.change,'More practice examples');
 assert.equal(await a.ctx.toggleClock(),false);

 a.ctx.openBasketballGameText('scorerNotes');
 assert.equal(a.node('basketballScorerNotes').value,'Game-day note');
 a.node('basketballScorerNotes').value='Postgame note';
 await a.ctx.saveBasketballGameText(submit);
 assert.equal(a.db.row().scorerNotes,'Postgame note');
 a.run('owner=false;render()');
 assert.equal(a.node('basketballScorerNotes').value,'');
});

test('Space starts and stops the game and possession is selected separately',async()=>{
 const a=setup('full',{clockFormat:'halves',periodSeconds:[1080,1200],seconds:1080,possession:'home'});
 await a.press(' ',{target:a.node('wfCommand')});
 assert.equal(a.db.row().running,true);
 assert.equal(a.db.row().seconds,1080);
 await a.command('V');
 assert.equal(a.db.row().offenseTeam,'away');
 assert.equal(a.db.row().possession,'home');
 assert.equal(a.db.row().events.length,0);
 await a.press(' ',{target:a.node('wfCommand')});
 assert.equal(a.db.row().running,false);
});

test('Backspace restores one play step, including a shot result that already saved',async()=>{
 const a=setup();
 const field=a.node('wfCommand');
 const key=k=>a.press(k,{target:field});
 for(const k of 'Y11G')await key(k);
 assert.equal(a.db.row().scores.home,3);
 assert.equal(a.run('wfDraft.stage'),'assist');
 await key('Backspace');
 assert.equal(a.run('wfDraft.stage'),'result');
 assert.equal(a.db.row().scores.home,0);
 await key('M');
 assert.equal(a.db.row().events[0].kind,'miss');
 await key('D');
 await key('Backspace');
 assert.equal(a.run('wfDraft.stage'),'rebound');
 await key('O');
 assert.equal(a.run('wfDraft.team'),'home');
 await key('0');
 await key('Backspace');
 assert.equal(a.run('wfDigits'),'');
 for(const k of '04')await key(k);
 assert.equal(a.db.row().events[0].rebound.type,'offensive');
 await key('Backspace');
 assert.equal(a.db.row().events.length,1);
});

test('Backspace removes only the linked block when returning to the blocker step',async()=>{
 const a=setup();
 await a.command('J 11 M K 04');
 assert.equal(a.db.row().events[0].block.player,'04');
 await a.press('Backspace',{target:a.node('wfCommand')});
 assert.equal(a.run('wfDraft.stage'),'blockPlayer');
 assert.equal(a.db.row().events[0].block,undefined);
 assert.equal(a.db.row().events[0].kind,'miss');
});

test('Enter saves a linked or standalone defensive rebound for review and later assignment',async()=>{
 for(const linked of [true,false]){
  const a=setup();
  const field=a.node('wfCommand');
  const key=k=>a.press(k,{target:field});
  for(const k of linked?'J11MD':'RD')await key(k);
  await key('Enter');
  const game=a.db.row(), event=game.events[0];
  assert.equal(a.run('wfDraft'),null);
  assert.equal((event.rebound||event).player,null);
  assert.equal((event.rebound||event).team,'away');
  assert.equal(a.ctx.basketballBoxScore(game).teams.away.dreb,1);
  assert.equal(a.node('wfReviewQueue').textContent,'Review rebounds (1)');
  assert.match(a.ctx.eventHtml(event),/Assign rebounder/);
  await key('V');
  assert.equal(a.db.row().offenseTeam,'away');
  a.node('basketballReportDock').appendChild=()=>{};
  a.ctx.wfReviewNextRebound();
  for(const k of '04')await key(k);
  assert.equal(a.ctx.basketballBoxScore(a.db.row()).totals.away['04'].dreb,1);
  assert.equal(a.ctx.basketballBoxScore(a.db.row()).teams.away.dreb,1);
  assert.equal(a.node('wfReviewQueue').hidden,true);
 }
});

test('saved foul jersey chips edit the existing play and transfer the personal foul',async()=>{
 const a=setup();
 const trail=a.node('wfTrail'),input=a.node('wfChipNumber');
 trail.querySelector=()=>null;
 input.select=()=>{};
 await a.command('F H 11');
 const eid=a.db.row().events[0].id;
 assert.match(trail.innerHTML,/<button[^>]*aria-label="Edit #11"/);
 a.ctx.wfOpenJerseyChip(2);
 assert.match(trail.innerHTML,/id="wfChipNumber"[^>]*value="11"/);
 input.value='99';
 await a.ctx.wfSaveJerseyChip();
 assert.equal(a.db.row().events[0].player,'11');
 input.value='02';
 await a.ctx.wfJerseyEditKey({key:'Enter',preventDefault(){}});
 const game=a.db.row();
 assert.equal(game.events.length,1);
 assert.equal(game.events[0].id,eid);
 assert.equal(game.events[0].player,'02');
 assert.equal(game.fouls.home,1);
 assert.equal(a.ctx.basketballBoxScore(game).totals.home['02'].pf,1);
 assert.match(trail.innerHTML,/aria-label="Edit #2"/);
});

test('shot and linked rebound jersey chips edit their own teams without changing totals',async()=>{
 const a=setup();
 const trail=a.node('wfTrail'),input=a.node('wfChipNumber');
 trail.querySelector=()=>null;
 input.select=()=>{};
 await a.command('J 11 M D 04');
 a.ctx.wfOpenJerseyChip(2);
 input.value='02';
 await a.ctx.wfSaveJerseyChip();
 let game=a.db.row();
 assert.equal(game.events[0].scorer,'02');
 assert.equal(game.events[0].player,'02');
 assert.equal(game.events[0].rebound.player,'04');
 a.ctx.wfOpenJerseyChip(5);
 input.value='24';
 await a.ctx.wfSaveJerseyChip();
 game=a.db.row();
 assert.equal(game.events[0].rebound.player,'24');
 assert.equal(a.ctx.basketballBoxScore(game).teams.away.dreb,1);

 await a.command('H J 11 G 02');
 a.ctx.wfOpenJerseyChip(2);
 input.value='02';
 await a.ctx.wfSaveJerseyChip();
 assert.equal(a.db.row().events[0].scorer,'11');
 a.ctx.wfJerseyEditKey({key:'Escape',preventDefault(){}});
 a.ctx.wfOpenJerseyChip(4);
 input.value='04';
 await a.ctx.wfSaveJerseyChip();
 game=a.db.row();
 assert.equal(game.events[0].assist,'04');
 assert.equal(game.scores.home,2);
});

test('the scoring lineup separates the five on the floor and bench after confirmed substitutions',()=>{
 const roster=Array.from({length:7},(_,i)=>({number:String(i+1),name:'Player '+(i+1)}));
 const a=setup('full',{rosters:{home:roster,away:roster},startingLineups:{home:['1','2','3','4','5']},
  screenSidesSwapped:true,events:[{kind:'substitution',team:'home',out:'2',in:'6'}]});
 const game=a.db.row(),groups=a.ctx.wfLineupGroups(game,'home');
 assert.equal(Array.from(groups.active,p=>p.number).join(','),'1,3,4,5,6');
 assert.equal(Array.from(groups.bench,p=>p.number).join(','),'2,7');
 assert.equal(a.ctx.wfLineupGroups(game,'away').active,null);
 a.ctx.wfRenderLineups();
 const html=a.node('wfLineups').innerHTML;
 assert.ok(html.indexOf('<h3>Home')<html.indexOf('<h3>Away'));
 assert.match(html,/<h4>On the floor<\/h4>[\s\S]+<h4>Bench<\/h4>/);
 assert.match(html,/<h3>Away<\/h3><p>No starting five recorded<\/p><h4>Roster<\/h4>/);
});

test('clock corrections stamp the next play at the new time and preserve saved timestamps',async()=>{
 const a=setup('basic',{seconds:236});
 await a.command('J');
 const saved=a.db.row().events[0];
 assert.equal(saved.time,'3:56');

 a.ctx.openBasketballClockEditor();
 assert.equal(a.node('basketballClockMinutes').value,'3');
 assert.equal(a.node('basketballClockSeconds').value,'56');
 for(let i=0;i<4;i++)a.ctx.stepBasketballClockEdit(1);
 assert.equal(a.node('basketballClockMinutes').value,'4');
 assert.equal(a.node('basketballClockSeconds').value,'00');
 await Promise.all([a.ctx.saveBasketballClockEdit({preventDefault(){}}),a.command('Y')]);
 const game=a.db.row();
 assert.equal(game.seconds,240);
 assert.equal(game.running,false);
 assert.equal(game.events[0].time,'4:00');
 assert.equal(game.events[0].seconds,240);
 assert.equal(game.events[1].id,saved.id);
 assert.equal(game.events[1].time,'3:56');
 assert.equal(a.node('basketballClockEditor').hidden,true);
});

test('clock editor keeps invalid times out and discards cancelled changes',async()=>{
 const a=setup('basic',{seconds:59});
 a.ctx.openBasketballClockEditor();
 a.ctx.stepBasketballClockEdit(1);
 assert.equal(a.node('basketballClockMinutes').value,'1');
 assert.equal(a.node('basketballClockSeconds').value,'00');
 a.node('basketballClockSeconds').value='60';
 await a.ctx.saveBasketballClockEdit({preventDefault(){}});
 assert.equal(a.db.row().seconds,59);
 assert.match(a.node('basketballClockEditStatus').textContent,/0–59/);
 a.ctx.cancelBasketballClockEdit();
 assert.equal(a.node('basketballClockEditor').hidden,true);
 assert.equal(a.db.row().seconds,59);
});

test('reordering the last five persists same-clock plays and their linked stats, and undo uses the revised order',async()=>{
 const shot=(id,team,points)=>({id,kind:'score',workflow:true,team,points,period:4,time:'0:07',scorer:team==='away'?'5':'4'});
 const plays=[shot('ft2','away',1),{...shot('three','home',3),assist:'12'},shot('ft1','away',1),
  {id:'f',kind:'foul',team:'home',player:'5',period:4,time:'0:43'},shot('layup','home',2),shot('old','away',2)];
 const a=setup('streamlined',{events:plays,scores:{home:5,away:4},period:4,seconds:0});
 const original=structuredClone(a.db.row()),ids=plays.slice(0,5).map(p=>p.id);
 assert.equal(await a.ctx.write(g=>a.ctx.basketballMoveRecentPlay(g,ids,1,2)),true);
 const game=a.db.row();
 assert.deepEqual(game.events,[plays[0],plays[2],plays[1],...plays.slice(3)]);
 for(const field of ['scores','seconds','period','possession','offenseTeam','timeouts','fouls'])assert.deepEqual(game[field],original[field]);
 assert.match(a.node('wfMiniPlays').innerHTML,/data-play-id="ft2".*data-play-id="ft1".*data-play-id="three"/);
 const revised=game.events.slice(0,5).map(p=>p.id);
 await a.ctx.write(g=>a.ctx.basketballMoveRecentPlay(g,revised,2,0));
 await a.ctx.undo();
 assert.equal(a.db.row().events.some(e=>e.id==='three'),false);
 assert.deepEqual(a.db.row().scores,{home:2,away:4});
});

test('a stale reorder cannot replace a newer play or concurrent ordering, and a concurrent chip correction survives',()=>{
 const a=setup(),game={events:['a','b','c','d','e','f'].map(id=>({id}))},ids=['a','b','c','d','e'];
 game.events[2].points=3;
 a.ctx.basketballMoveRecentPlay(game,ids,2,0);
 assert.equal(game.events[0].points,3);
 const corrected=structuredClone(game);
 assert.throws(()=>a.ctx.basketballMoveRecentPlay(game,ids,0,3),/Last Five Plays changed/);
 assert.deepEqual(game,corrected);
 game.events.unshift({id:'new'});
 assert.throws(()=>a.ctx.basketballMoveRecentPlay(game,corrected.events.slice(0,5).map(e=>e.id),0,1),/Last Five Plays changed/);
 assert.equal(game.events[0].id,'new');
 a.run('state.events=[{id:"u",kind:"timeout",team:"home"},{id:"v",kind:"timeout",team:"away"}];owner=false;wfRenderMiniFlow()');
 assert.doesNotMatch(a.node('wfMiniPlays').innerHTML,/wf-move-play/);
 a.run("owner=true;state.libraryStatus='completed';wfRenderMiniFlow()");
 assert.doesNotMatch(a.node('wfMiniPlays').innerHTML,/wf-move-play/);
});

test('scoring mini flow shows the five newest saved plays with their linked details',async()=>{
 const a=setup('full',{colors:{home:'#ffffff',away:'#0051ba'}});
 await a.command('J 11 G 02');
 await a.command('F H 04');
 await a.command('O V');
 await a.command('B H');
 await a.command('F H 11');
 await a.command('J 11 M D 04');
 const mini=a.node('wfMiniPlays');
 assert.equal((mini.innerHTML.match(/<li data-play-id=/g)||[]).length,5);
 assert.match(mini.innerHTML,/--chip-jersey:#ffffff[^"]*">Home/);
 assert.match(mini.innerHTML,/MISS.*>DREB<.*--chip-jersey:#0051ba[^"]*">Away<.*--chip-jersey:#0051ba[^"]*">#4</);
 assert.match(mini.innerHTML,/Jump ball/);
 assert.doesNotMatch(mini.innerHTML,/Assist #2/);
 await a.ctx.undo();
 assert.match(mini.innerHTML,/MAKE.*>Assist<.*--chip-jersey:#ffffff[^"]*">#2</);
 assert.doesNotMatch(mini.innerHTML,/DREB/);
});

test('Next period can switch the arrow or keep it without changing the team in possession',async()=>{
 const a=setup('full',{possession:'home',possessionEvent:'tip',offenseTeam:'home',clockFormat:'halves',periodSeconds:[1080,1200],overtimeSeconds:300,seconds:0});
 const dialog=a.node('basketballNextPeriod');
 dialog.showModal=()=>{dialog.open=true;};
 dialog.close=()=>{dialog.open=false;};
 a.ctx.openBasketballNextPeriod();
 assert.equal(a.node('basketballPeriodSwitchArrow').textContent,'Switch to Away');
 assert.equal(a.db.row().period,1);
 await a.ctx.saveBasketballNextPeriod('switch');
 let game=a.db.row();
 assert.equal(game.period,2);
 assert.equal(game.seconds,1200);
 assert.equal(game.possession,'away');
 assert.equal(game.offenseTeam,'home');
 assert.equal(game.possessionEvent,null);

 a.ctx.openBasketballNextPeriod();
 await a.ctx.saveBasketballNextPeriod('keep');
 game=a.db.row();
 assert.equal(game.period,3);
 assert.equal(game.seconds,300);
 assert.equal(game.possession,'away');
});

test('live box score sorts by jersey by default or points, with unassigned last',async()=>{
 const a=setup('streamlined',{events:[{id:'legacy-unassigned',kind:'foul',team:'home',period:1,time:'8:00',player:null}],rosters:{home:[{number:'11'},{number:'3'},{number:'2'}],away:[]}});
 await a.command('Y 11');
 await a.command('H J 3');
 assert.equal(a.db.row().events.length,2);
 await a.command('03');
 await a.command('H J 02');
 await a.command('C H N');
 const html=()=>a.node('wfBox').innerHTML;
 assert.match(html(),/#2<\/button>.*#3<\/button>.*#11<\/button>.*Team<\/th>.*Unassigned<\/th>/);
 a.node('wfBoxSort').value='points';
 a.ctx.wfRenderBox();
 assert.match(html(),/#11<\/button>.*#2<\/button>.*#3<\/button>.*Team<\/th>.*Unassigned<\/th>/);
});

test('saving a live assist switches offense, and undo respects the arrow and later manual selections',async()=>{
 const a=setup('full',{offenseTeam:'home',possession:'home'});
 await a.command('Y 11 G');
 assert.equal(a.db.row().offenseTeam,'home');
 let game=await a.command('02');
 assert.equal(game.offenseTeam,'away');
 assert.equal(game.possession,'home');
 assert.equal(game.offenseEvent,game.events[0].id);
 await a.ctx.undo();
 assert.equal(a.db.row().offenseTeam,'home');
 assert.equal(a.db.row().possession,'home');
 await a.command('Y 11 G 02');
 await a.command('V');
 await a.ctx.undo();
 game=a.db.row();
 assert.equal(game.offenseTeam,'away');
 assert.equal(game.possession,'home');
});

test('correcting an assisted make to a miss reverses its automatic offense switch',async()=>{
 const a=setup('full',{offenseTeam:'home',possession:'away'});
 const game=await a.command('J 11 G 02');
 a.ctx.prompt=()=> 'miss';
 await a.ctx.correctEvent(game.events[0].id);
 const corrected=a.db.row();
 assert.equal(corrected.events[0].kind,'miss');
 assert.equal(corrected.events[0].beforePossession,undefined);
 assert.equal(corrected.scores.home,0);
 assert.equal(corrected.offenseTeam,'home');
 assert.equal(corrected.possession,'away');
});

test('O and D record the miss and go straight to player or team rebound entry',async()=>{
 const a=setup('full',{reboundPrompts:false});
 const field=a.node('wfCommand');
 for(const key of 'J11D04')await a.press(key,{target:field});
 let game=a.db.row();
 assert.equal(game.events.length,1);
 assert.equal(game.events[0].kind,'miss');
 assert.deepEqual({...game.events[0].rebound},{team:'away',player:'04',type:'defensive'});
 for(const key of 'HY11OM')await a.press(key,{target:field});
 game=a.db.row();
 assert.equal(game.events.length,2);
 assert.equal(game.events[0].kind,'miss');
 assert.deepEqual({...game.events[0].rebound},{team:'home',player:'team',type:'offensive'});
 assert.equal(a.ctx.basketballBoxScore(game).teams.home.oreb,1);
 await a.ctx.undo();
 assert.equal(a.db.row().events.length,1);
});

test('a missed free throw credits the shooting team with the offensive team rebound',async()=>{
 const a=setup('full',{possession:'home'});
 const field=a.node('wfCommand');
 for(const key of 'VE24O')await a.press(key,{target:field});
 assert.match(a.node('wfChoices').innerHTML,/Away team rebound/);
 await a.press('M',{target:field});
 const game=a.db.row(),shot=game.events[0];
 assert.equal(shot.team,'away');
 assert.deepEqual({...shot.rebound},{team:'away',player:'team',type:'offensive'});
 assert.match(a.node('wfPrompt').textContent,/Away team rebound saved/);
 assert.equal(game.possession,'home');

 // A previously saved team rebound can be attributed from the linked free throw.
 shot.rebound.team='home';
 const box=a.ctx.basketballBoxScore(game);
 assert.equal(box.teams.away.oreb,1);
 assert.equal(box.teams.home.oreb,0);
 assert.equal(box.totals.away.team.reb,1);
 assert.equal(box.totals.away['24'].reb,0);
 assert.match(a.ctx.playLabel(shot),/offensive rebound Away · Team/);
});

test('Backspace from a direct rebound reverses the miss and returns to the shot result',async()=>{
 const a=setup('full');
 const field=a.node('wfCommand');
 for(const key of 'J11O')await a.press(key,{target:field});
 assert.equal(a.db.row().events[0].kind,'miss');
 await a.press('Backspace',{target:field});
 assert.equal(a.db.row().events.length,0);
 assert.equal(a.run('wfDraft.stage'),'result');
 for(const key of 'DM')await a.press(key,{target:field});
 assert.equal(a.db.row().events[0].rebound.player,'team');
 assert.equal(a.db.row().events[0].rebound.team,'away');
});

test('Enter closes the assist prompt and changes offense once without changing the arrow',async()=>{
 const a=setup('full',{possession:'away'});
 const field=a.node('wfCommand');
 for(const key of 'J11G')await a.press(key,{target:field});
 await a.press('Enter',{target:field});
 let game=a.db.row();
 assert.equal(game.events[0].assist,'no-assist');
 assert.equal(game.offenseTeam,'away');
 assert.equal(game.possession,'away');
 assert.equal(a.run('wfDraft'),null);
 await a.press('Enter',{target:field});
 game=a.db.row();
 assert.equal(game.offenseTeam,'away');
 assert.equal(game.events.length,1);
 await a.ctx.undo();
 assert.equal(a.db.row().offenseTeam,'home');
});

test('Streamlined switches on a made field goal, ignores an extra Enter, and keeps free throws manual',async()=>{
 const a=setup('streamlined',{possession:'home'});
 const field=a.node('wfCommand');
 for(const key of 'J11')await a.press(key,{target:field});
 assert.equal(a.db.row().offenseTeam,'away');
 await a.press('Enter',{target:field});
 assert.equal(a.db.row().offenseTeam,'away');
 for(const key of 'Y24')await a.press(key,{target:field});
 assert.equal(a.db.row().offenseTeam,'home');
 assert.equal(a.db.row().scores.away,3);
 assert.equal(a.db.row().possession,'home');
 await a.ctx.undo();
 assert.equal(a.db.row().offenseTeam,'away');
 for(const key of 'E24E24')await a.press(key,{target:field});
 assert.equal(a.db.row().offenseTeam,'away');
 await a.press('Enter',{target:field});
 assert.equal(a.db.row().offenseTeam,'home');
});

test('Streamlined phone scoring switches on the basket before the jersey is assigned',async()=>{
 const a=setup('streamlined',{possession:'home'});
 await a.ctx.wfPhoneShot('home',2);
 assert.equal(a.db.row().offenseTeam,'away');
 await a.ctx.wfToken('11');
 assert.equal(a.db.row().offenseTeam,'away');
 assert.equal(a.db.row().events.length,1);
 await a.ctx.undo();
 assert.equal(a.db.row().offenseTeam,'home');
 assert.equal(a.db.row().possession,'home');
});

test('Enter ignores a completed miss',async()=>{
 const full=setup('full');
 await full.command('J 11 D M');
 await full.press('Enter',{target:full.node('wfCommand')});
 assert.equal(full.db.row().offenseTeam,'away');
});

test('turnover possession reverses on Backspace or Undo and preserves the arrow',async()=>{
 const a=setup('full',{possession:'home'});
 const field=a.node('wfCommand');
 await a.command('T 02');
 assert.equal(a.db.row().offenseTeam,'away');
 await a.press('Backspace',{target:field});
 assert.equal(a.db.row().offenseTeam,'home');
 assert.equal(a.db.row().events.length,0);
 await a.command('02 N');
 assert.equal(a.db.row().offenseTeam,'away');
 assert.equal(a.db.row().possession,'home');
 await a.ctx.undo();
 assert.equal(a.db.row().offenseTeam,'home');
 assert.equal(a.db.row().possession,'home');
});

test('reopening a game keeps the confirmed score, clock and possession while recovering an assist',async()=>{
 const a=setup('full',{period:2,seconds:91,possession:'away'});
 const saved=await a.command('J 11 G');
 assert.equal(saved.events[0].pendingDetail,'assist');

 const reopened=setup('full',saved);
 reopened.run('render()');
 assert.equal(reopened.run('wfDraft'),null);
 assert.equal(reopened.run('stamp(state)'),'1:31');
 assert.equal(reopened.run('state.period'),2);
 assert.equal(reopened.run('state.offenseTeam'),'home');
 assert.equal(reopened.run('state.possession'),'away');
 assert.equal(reopened.node('wfDetailReview').textContent,'Review unfinished plays (1)');
 assert.match(reopened.ctx.eventHtml(saved.events[0]),/Review assist/);
 reopened.ctx.wfReviewNextDetail();
 const game=await reopened.command('02');
 assert.equal(game.events.length,1);
 assert.equal(game.events[0].assist,'02');
 assert.equal(game.events[0].pendingDetail,undefined);
 assert.equal(game.scores.home,2);
 assert.equal(game.offenseTeam,'away');
 assert.equal(game.possession,'away');
 assert.equal(reopened.node('wfDetailReview').hidden,true);
});

test('a reopened turnover and missed free throw recover their pending details without replaying either play',async()=>{
 const a=setup();
 await a.command('T 11');
 await a.press('Escape',{target:a.node('wfCommand')});
 const saved=await a.command('E 24 O');
 assert.equal(saved.offenseTeam,'away');
 assert.equal(saved.events[0].pendingDetail,'offensive');
 assert.equal(saved.events[1].pendingDetail,'steal');

 const reopened=setup('full',saved);
 reopened.run('render()');
 reopened.ctx.wfReviewNextDetail();
 assert.equal(reopened.run('wfDraft.stage'),'steal');
 await reopened.command('S 04');
 reopened.ctx.wfReviewNextDetail();
 assert.equal(reopened.run('wfDraft.stage'),'reboundPlayer');
 const game=await reopened.command('M');
 assert.deepEqual({...game.events[0].rebound},{team:'away',player:'team',type:'offensive'});
 assert.deepEqual({...game.events[1].steal},{team:'away',player:'04'});
 assert.equal(game.events.length,2);
 assert.equal(game.offenseTeam,'away');
 assert.equal(reopened.node('wfDetailReview').hidden,true);
});

test('declined or disabled follow-ups stay out of the recovery queue',async()=>{
 const a=setup('full',{reboundPrompts:false});
 await a.command('J 11 G N');
 await a.command('J 11 M');
 const saved=await a.command('T 11 N');
 const reopened=setup('full',saved);
 reopened.run('render()');
 assert.equal(reopened.node('wfDetailReview').hidden,true);
 assert.equal(saved.events.some(e=>e.pendingDetail),false);
});

test('reconnect clears a pending draft when the server already saved its play',async()=>{
 const a=setup();
 const savedWrite=a.ctx.write;
 let confirmed;
 a.ctx.write=async change=>{
  confirmed=structuredClone(a.db.row());
  change(confirmed);
  return false;
 };
 await a.command('J 11 G');
 assert.equal(a.run('wfDraft.stage'),'result');
 assert.equal(a.db.row().scores.home,0);
 a.ctx.write=savedWrite;
 a.ctx.confirmed=confirmed;
 a.run('state=confirmed;render()');
 assert.equal(a.run('wfDraft'),null);
 assert.equal(a.run('state.scores.home'),2);
 assert.equal(a.node('wfDetailReview').hidden,false);
 assert.match(a.node('wfPrompt').textContent,/Game updated/);
});

test('the same practice tab reopens its saved game and unfinished details',async()=>{
 const session=new Map(),local=new Map();
 function practice(){
  const a=setup();
  for(const [name,storage] of [['sessionStorage',session],['localStorage',local]]){
   a.ctx[name]={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)};
  }
  a.ctx.location.search='?demo=1';
  a.run(fs.readFileSync('demo-schools.js','utf8'));
  a.run(fs.readFileSync('basketball-demo.js','utf8'));
  a.run('startBasketballDemo(); state.scoringMode="full"');
  return a;
 }
 const a=practice();
 await a.command('H J 11 G');
 const score=a.run('state.scores.home');
 const sessionId=a.run('basketballDemoSession');

 const reopened=practice();
 assert.equal(reopened.run('basketballDemoSession'),sessionId);
 assert.equal(reopened.run('state.scores.home'),score);
 assert.equal(reopened.run('state.events[0].pendingDetail'),'assist');
 assert.equal(reopened.node('wfDetailReview').textContent,'Review unfinished plays (1)');
});

test('Last five edits time, shot points and jersey without resetting the game clock',async()=>{
 const a=setup('full',{seconds:417});
 const shot=(await a.command('L 11 G N')).events[0];
 assert.equal(shot.shotType,'layup');
 a.node('wfRecentValue').select=()=>{};
 const submit={preventDefault(){}};
 for(const [field,value] of [['time','7:02'],['points','3'],['scorer','04']]){
  a.ctx.wfOpenRecentEdit(shot.id,field);
  a.node('wfRecentValue').value=value;
  await a.ctx.wfSaveRecentEdit(submit);
 }
 const game=a.db.row();
 assert.equal(game.seconds,417);
 assert.equal(game.events[0].seconds,422);
 assert.equal(game.events[0].time,'7:02');
 assert.equal(game.events[0].scorer,'04');
 assert.equal(game.events[0].shotType,'three-pointer');
 assert.equal(game.scores.home,3);
});

test('Last five adds a steal and changes team rebound credit in either direction',async()=>{
 const a=setup();
 const turnover=(await a.command('T 11 N')).events[0];
 assert.match(a.node('wfMiniPlays').innerHTML,/Add steal/);
 a.node('wfRecentValue').select=()=>{};
 const correct=async(id,field,value)=>{
  a.ctx.wfOpenRecentEdit(id,field);
  a.node('wfRecentValue').value=value;
  await a.ctx.wfSaveRecentEdit({preventDefault(){}});
 };
 await correct(turnover.id,'steal','04');
 assert.equal(a.db.row().events[0].steal.player,'04');
 assert.equal(a.db.row().offenseTeam,'away');
 const miss=(await a.command('U 24 D M')).events[0];
 assert.equal(miss.shotType,'dunk');
 await correct(miss.id,'rebound','02');
 assert.equal(a.db.row().events[0].rebound.player,'02');
 await correct(miss.id,'rebound','TEAM');
 assert.equal(a.db.row().events[0].rebound.player,'team');
 assert.equal(a.ctx.basketballBoxScore(a.db.row()).teams.home.dreb,1);
 assert.equal(a.db.row().offenseTeam,'home');
});

test('keyboard substitutions stage pairs and reset the five before applying',async()=>{
 const home=['11','02','04','21','30','35'].map(number=>({number}));
 const a=setup('full',{startingLineups:{home:['11','02','21','30','35']},rosters:{home,away:[]}});
 await a.command('I');
 a.node('subKeyboard').value='04 21';
 await a.ctx.stageBasketballSubs();
 assert.deepEqual([...a.ctx.basketballOnCourt(a.db.row(),'home')],['11','02','21','30','35']);
 await a.ctx.confirmBasketballSubs(a.db.row().pendingSubs[0].id);
 assert.ok(a.ctx.basketballOnCourt(a.db.row(),'home').has('04'));
 await a.command('I');
 a.ctx.resetBasketballSubEntry();
 a.node('subKeyboard').value='02 04 11 21 35';
 await a.ctx.stageBasketballSubs();
 await a.ctx.confirmBasketballSubs(a.db.row().pendingSubs[0].id);
 assert.deepEqual([...a.ctx.basketballOnCourt(a.db.row(),'home')],['02','04','11','21','35']);
 assert.match(a.node('wfLineups').innerHTML,/#2.*#4.*#11.*#21.*#35/);
});

test('keyboard turnover accepts the defender directly, or closes with Enter',async()=>{
 const a=setup('full',{offenseTeam:'home',possession:'home'});
 const field=a.node('wfCommand');
 for(const key of 'T1124')await a.press(key,{target:field});
 let game=a.db.row();
 assert.equal(game.events.length,1);
 assert.equal(game.events[0].player,'11');
 assert.equal(game.events[0].steal.player,'24');
 assert.equal(game.offenseTeam,'away');
 assert.equal(game.possession,'home');
 for(const key of 'T24')await a.press(key,{target:field});
 await a.press('Enter',{target:field});
 game=a.db.row();
 assert.equal(game.events.length,2);
 assert.equal(game.events[0].steal,undefined);
 assert.equal(game.events[0].pendingDetail,undefined);
 assert.equal(a.run('wfDraft'),null);
});

test('team turnovers use their own row and count once in the team total',async()=>{
 const a=setup();
 const game=await a.command('T 11 ENTER H T TEAM ENTER');
 assert.equal(game.events[0].player,'team');
 assert.equal(game.offenseTeam,'away');
 const stats=a.ctx.basketballBoxScore(game);
 assert.equal(stats.totals.home.team.to,1);
 assert.equal(stats.totals.home['11'].to,1);
 assert.equal(stats.teams.home.to,2);
 assert.equal(stats.teams.away.stl,0);
 assert.match(a.node('wfBox').innerHTML,/<th>Team<\/th>/);
});

test('Tag Team detail mode queues field goals without blocking the primary scorer',async()=>{
 const a=setup('full',{tagTeam:{mode:'details'}});
 let game=await a.command('H Y 11 G J 24 M');
 assert.equal(a.run('wfDraft'),null);
 assert.equal(game.events[1].tagTeamDetail,'assist');
 assert.equal(game.events[1].assist,null);
 assert.equal(game.events[0].tagTeamDetail,'rebound');
 assert.equal(game.events[0].pendingDetail,undefined);
 assert.equal(game.offenseTeam,'away');
 game=await a.command('J 24 D');
 assert.equal(a.run('wfDraft'),null);
 assert.equal(game.offenseTeam,'home');
 assert.equal(game.events[0].tagTeamDetail,'rebound');
 assert.equal(game.events[0].rebound,undefined);
});

test('Tag Team shot chart retains the full scoring sequence and leaves plotting to the second device',async()=>{
 const a=setup('full',{shotChartEnabled:true,tagTeam:{mode:'chart'}});
 const game=await a.command('H J 11 G 02');
 assert.equal(game.events[0].assist,'02');
 assert.equal(game.events[0].tagTeamDetail,undefined);
 assert.equal(a.node('shotLocationDialog').open,false);
});

test('clock arrows adjust one second per press, preserving running ticks, jersey entry and saved plays',async()=>{
 const a=setup('streamlined',{seconds:60});
 const field=a.node('wfCommand');
 let now=1750000000250;
 a.ctx.Date=class extends Date{static now(){return now;}};
 await a.press('ArrowDown',{target:field});
 assert.equal(a.db.row().seconds,59);
 assert.equal(a.db.row().running,false);
 await a.press('ArrowUp',{target:field,repeat:true});
 assert.equal(a.db.row().seconds,59);
 await a.press('J',{target:field});
 await a.press('1',{target:field});
 await a.press('ArrowUp',{target:field});
 await a.press('1',{target:field});
 assert.equal(a.db.row().events[0].time,'1:00');
 await a.ctx.toggleClock();
 now+=1750;
 await a.press('ArrowUp',{target:field});
 assert.equal(a.run('remaining(state)'),60);
 assert.equal(a.db.row().running,true);
 now+=250;
 assert.equal(a.run('remaining(state)'),59);
 await a.press('ArrowDown',{target:field});
 assert.equal(a.run('remaining(state)'),58);
 now+=70000;
 await a.press('ArrowDown',{target:field});
 assert.equal(a.run('remaining(state)'),0);
 await a.press('ArrowUp',{target:field});
 assert.equal(a.run('remaining(state)'),1);
 now+=999;
 assert.equal(a.run('remaining(state)'),1);
 assert.equal(a.db.row().events.length,1);
 assert.equal(a.db.row().events[0].time,'1:00');
 const count=a.db.calls();
 await a.press('ArrowDown',{target:{closest:selector=>selector.startsWith('input,')?{}:null}});
 a.run('owner=false');
 await a.press('ArrowUp',{target:field});
 assert.equal(a.db.calls(),count);
});

test('Streamlined scorebooks separate two-point makes, three-point makes and free throws',async()=>{
 const a=setup('streamlined');
 await a.command('H J 11 H Y 11 H E 11 F H 11');
 const scorer=a.node('wfBox').innerHTML,broadcast=a.node('bc-dashboard').innerHTML;
 for(const html of [scorer,broadcast]){
  assert.match(html,/<th>2PM<\/th><th>3PM<\/th><th>FTM<\/th>/);
  assert.doesNotMatch(html,/<th>AST<\/th>|100%|>2-2<|>1-1</);
 }
 assert.match(scorer,/>#11 Shooter<\/button><\/th><td>6<\/td><td>1<\/td><td>0<\/td><td>1<\/td><td>1<\/td><td>1<\/td>/);
 assert.equal(a.node('wfBoxTitle').textContent,'Streamlined scorebook');
 const full=setup('full');
 await full.command('H J 11 G N H J 11 D M');
 assert.match(full.node('wfBox').innerHTML,/<th>FG<\/th>/);
 assert.match(full.node('wfBox').innerHTML,/<td>1-2<\/td>/);
});

test('phone assigns a missed shot and a foul with two taps, then edits and undoes',async()=>{
 const a=setup('streamlined');
 a.run("wfLayout='phone';wfRender()");
 await a.ctx.wfPhoneTracking(true);
 await a.ctx.wfPhoneShot('away',3,false);
 assert.equal(a.node('phoneRoster').open,true);
 await a.ctx.wfToken('24');
 assert.equal(a.node('phoneRoster').open,false);
 let game=a.db.row();
 assert.equal(game.scores.away,0);
 assert.equal(a.ctx.basketballBoxScore(game).totals.away['24'].ta,1);
 a.ctx.wfPhoneEdit();
 a.node('phoneEditTeam').value='home';
 a.node('phoneEditPlayer').value='11';
 a.node('phoneEditKind').value='score2';
 await a.ctx.wfSavePhoneEdit();
 assert.equal(a.db.row().scores.home,2);
 await a.ctx.undo();
 await a.ctx.wfPhoneFoul('away');
 await a.ctx.wfToken('04');
 assert.equal(a.ctx.basketballBoxScore(a.db.row()).totals.away['04'].pf,1);
 await a.ctx.wfPhoneTracking(false);
 assert.equal(a.ctx.basketballMakesOnly(a.db.row()),true);
 assert.equal(a.db.row().statCoveragePartial,true);
});

test('first half corrections keep entry moving',async()=>{
 const a=setup();
 let game=await a.command('H E 11 M E 11 G');
 assert.equal(game.events.length,2);
 assert.equal(game.scores.home,1);
 game=await a.command('H T 11 J 24 G N');
 assert.equal(game.scores.away,2);
 assert.equal(game.events[1].kind,'turnover');
 await a.command('H J 99');
 await a.ctx.wfToken('UNLISTED-99');
 game=await a.command('G N');
 assert.equal(game.events[0].scorer,'99');
});

test('moving a basket transfers points once and clears player credits',async()=>{
 const a=setup('streamlined');
 const before=await a.command('H Y 11');
 const basket=before.events[0];
 a.ctx.confirm=()=>true;
 await a.ctx.wfMoveBasket(basket.id);
 const game=a.db.row();
 assert.equal(game.events.length,1);
 assert.equal(game.events[0].team,'away');
 assert.equal(game.events[0].scorer,null);
 assert.equal(game.events[0].time,basket.time);
 assert.equal(game.scores.home,0);
 assert.equal(game.scores.away,3);
 assert.equal(game.offenseTeam,'home');
});

test('a scorer can flag a basket, keep scoring, and clear its flag from game flow',async()=>{
 const a=setup('streamlined');
 const basket=(await a.command('H Y 11')).events[0];
 assert.equal(await a.ctx.wfSetReviewFlag(basket.id,true),true);
 for(let i=0;i<5;i++)await a.command('H J 11');
 const game=a.db.row(),original=game.events.find(e=>e.id===basket.id);
 assert.equal(original.needsReview,true);
 assert.equal(game.scores.home,13);
 assert.match(a.ctx.eventHtml(original),/Clear review flag/);
 assert.doesNotMatch(a.node('wfMiniPlays').innerHTML,/Clear review flag/);
 assert.equal(await a.ctx.wfSetReviewFlag(basket.id,false),true);
 assert.equal(a.db.row().events.find(e=>e.id===basket.id).needsReview,undefined);
 assert.equal(a.db.row().scores.home,13);
});

test('game-day renumbering keeps credits, substitutions and minutes on the correct team',async()=>{
 const a=setup('full',{startingLineups:{home:['11','02'],away:['11']},minuteLineups:{home:['11']},
  pendingSubs:[{team:'home',out:['11'],in:['04']}],
  events:[{kind:'score',team:'home',scorer:'11',assist:'02',points:2},
   {kind:'substitution',team:'home',out:'02, 11',in:'04, 12'},
   {kind:'miss',team:'away',scorer:'11',block:{team:'home',player:'11'}}]});
 a.ctx.prompt=()=>'00';
 await a.ctx.wfEditBoxNumber('home','11');
 const g=a.db.row();
 assert.equal(g.rosters.home[0].number,'00');
 assert.equal(g.events[0].scorer,'00');
 assert.equal(g.events[1].out,'02, 00');
 assert.equal(g.events[2].scorer,'11');
 assert.equal(g.events[2].block.player,'00');
 assert.equal(g.startingLineups.home[0],'00');
 assert.equal(g.minuteLineups.home[0],'00');
 assert.equal(g.pendingSubs[0].out[0],'00');
 assert.throws(()=>a.ctx.wfRenumberPlayer(g,'home','00','2'),/already in use/);
});

test('mode changes preserve the play log and recorded player totals through a downgrade',async()=>{
 const a=setup('streamlined');
 await a.command('H Y 11');
 const first=a.db.row().events[0];
 await a.ctx.wfSetMode('full');
 await a.command('H J 11 G 02');
 await a.command('V J 24 M D 04');
 await a.ctx.wfSetMode('basic');
 const game=a.db.row(),box=a.ctx.basketballBoxScore(game);
 assert.deepEqual(game.events.at(-1),first);
 assert.equal(game.scores.home,5);
 assert.equal(box.totals.home['11'].pts,5);
 assert.equal(box.totals.home['02'].ast,1);
 assert.equal(box.teams.away.fga,1);
 assert.equal(box.teams.home.dreb,1);
 assert.equal(game.statCoveragePartial,true);
 assert.match(a.node('wfBox').innerHTML,/Recorded totals only/);
 assert.match(a.node('wfBox').innerHTML,/<th>AST<\/th>/);
 assert.match(a.node('wfBox').innerHTML,/Passer/);
});

test('Last five explains a self-assist conflict and reviews a corrected free throw once',async()=>{
 for(const answer of ['02','N']){
  const a=setup('full');
  const shot=(await a.command('H J 11 G 02')).events[0];
  a.node('wfRecentValue').select=()=>{};
  async function edit(field,value){
   a.ctx.wfOpenRecentEdit(shot.id,field);
   a.node('wfRecentValue').value=value;
   await a.ctx.wfSaveRecentEdit({preventDefault(){}});
  }
  await edit('scorer','02');
  assert.match(a.node('wfRecentStatus').textContent,/#2 already has the assist/);
  assert.equal(a.db.row().events[0].scorer,'11');
  a.node('wfRecentEdit').close();
  await edit('points','3');
  assert.equal(a.db.row().events[0].assist,'02');
  await edit('points','1');
  assert.equal(a.ctx.basketballBoxScore(a.db.row()).teams.home.ast,0);
  await edit('points','2');
  assert.equal(a.node('wfDetailReview').hidden,false);
  a.ctx.wfReviewNextDetail();
  await a.command(answer);
  const game=a.db.row();
  assert.equal(game.events.length,1);
  assert.equal(game.events[0].id,shot.id);
  assert.equal(game.scores.home,2);
  assert.equal(a.ctx.basketballBoxScore(game).teams.home.ast,answer==='N'?0:1);
  assert.equal(a.node('wfDetailReview').hidden,true);
 }
});


test('fast keys capture turnover, layup, steal credit and three before the first reply',async()=>{
 const a=setup('full',{},true),field=a.node('wfCommand');
 const read=a.ctx.Live.read;
 let proceed;
 const gate=new Promise(resolve=>{proceed=resolve;});
 a.ctx.Live.read=async(...args)=>{await gate;return read(...args);};
 // Home team turnover; away layup without a jersey; home turnover with steal credit;
 // away three. A new play leaves any optional detail in Game Flow.
 for(const key of ['T','T','L','G','T','1','1','2','4','Y','2','4','G']){
  await a.press(key,{target:field});
 }
 assert.deepEqual(JSON.parse(JSON.stringify(a.run('state.events.map(e=>e.kind)'))),['score','turnover','score','turnover']);
 assert.equal(a.run('state.events[2].scorer'),null);
 assert.equal(a.run('state.events[1].steal.player'),'24');
 assert.equal(a.run('state.scores.away'),5);
 assert.ok(a.storage.size>=4);
 assert.equal(a.db.row().events.length,0);
 proceed();
 await a.run('writeQueue');
 assert.equal(a.db.row().scores.away,5);
 assert.equal(new Set(a.db.row().events.map(e=>e.id)).size,4);
 assert.equal(a.storage.size,0);
});

test('fast keys journal plays across disconnect, retry, and keep Final behind older saves',async()=>{
 const a=setup('full',{},true),field=a.node('wfCommand');
 const read=a.ctx.Live.read;
 let offline=true;
 let delta=0;
 a.ctx.tick=()=>++delta;
 a.run("Date.now=()=>10000+tick()*1000; state.running=true;state.startedAt=10000;");
 a.db.replace(a.run('structuredClone(state)'));
 a.ctx.Live.read=async(...args)=>{if(offline)throw Error('offline');return read(...args);};
 const timers=[];
 a.ctx.setTimeout=(fn,ms)=>{if(ms===850)timers.push(fn);return timers.length;};
 for(const key of ['T','T','L','G','Y','G'])await a.press(key,{target:field});
 assert.equal(a.node('basketballSaveRecovery').open,false);
 assert.match(a.node('basketballSaveStatus').textContent,/Saving|pending/);
 assert.equal(a.db.row().events.length,0);
 assert.equal(a.run('state.events.length'),3);
 assert.notEqual(a.run('state.events[0].time'),a.run('state.events[2].time'));
 const final=a.ctx.markBasketballFinal();
 assert.notEqual(a.run('state.libraryStatus'),'completed');
 assert.equal(a.db.row().events.length,0);
 offline=false;
 for(const fn of timers.splice(0))fn();
 await a.run('writeQueue');
 await final;
 assert.equal(a.db.row().libraryStatus,'completed');
 assert.equal(a.db.row().events.length,3);
 assert.deepEqual(a.db.row().scores,{home:3,away:2});
 assert.equal(a.storage.size,0);
});


test('fast entry refuses to overwrite a concurrent scorer change and retains its local journal',async()=>{
 const a=setup('full',{},true),field=a.node('wfCommand');
 const read=a.ctx.Live.read;
 let release;const gate=new Promise(resolve=>{release=resolve;});
 a.ctx.Live.read=async(...args)=>{await gate;return read(...args);};
 for(const key of ['L','G','Y','G'])await a.press(key,{target:field});
 a.db.replace({...a.db.row(),version:2,scores:{home:7,away:0}});
 release();
 await a.run('writeQueue');
 assert.equal(a.db.row().scores.home,7);
 assert.equal(a.db.row().events.length,0);
 assert.ok(a.storage.size>=2);
 assert.equal(a.node('basketballReviewChanges').hidden,false);
 assert.match(a.node('basketballSaveStatus').textContent,/need review/);
});


test('fallback keyboard entry waits for the server and does not claim local success',async()=>{
 const a=setup('full'),field=a.node('wfCommand'),read=a.ctx.Live.read;
 assert.equal(a.run('basketballFastKeys'),false);
 let release;const gate=new Promise(resolve=>{release=resolve;});
 a.ctx.Live.read=async(...args)=>{await gate;return read(...args);};
 for(const key of ['L','1','1'])await a.press(key,{target:field});
 const save=a.press('G',{target:field});
 await new Promise(setImmediate);
 assert.equal(a.run('state.scores.home'),0);
 assert.equal(a.db.row().scores.home,0);
 release();await save;
 assert.equal(a.db.row().scores.home,2);
});


test('school-wide scorer keeps the confirmed final report when school-wide access ends',async()=>{
 const a=setup('full',{period:5,seconds:0,scores:{home:68,away:65}});
 const liveRead=a.ctx.Live.read, client=a.ctx.Live.client;
 let update,applyReadDrop=false;
 client.auth={getSession:async()=>({data:{session:{user:{id:'A'}}}})};
 a.ctx.Live.read=(arg,table,code)=>table==='live_games'&&applyReadDrop?null:liveRead(arg,table,code);
 a.ctx.Live.publicState=row=>({...row.state,events:[],rosters:{},libraryStatus:undefined});
 a.ctx.Live.watch=(_,cb)=>{update=cb;return ()=>{};};
 await a.ctx.joinGame('ABC123');
 assert.equal(a.node('basketballFinalReports').hidden,true);
 await a.ctx.markBasketballFinal();
 const confirmed=a.db.row();
 applyReadDrop=true;
 await update({state:confirmed});
 assert.equal(a.run('canWrite()'),false);
 assert.equal(a.node('basketballFinalReports').hidden,false);
 assert.equal(a.node('basketballFinalFeedback').hidden,true);
 assert.equal(a.run('basketballPdfGame().libraryStatus'),'completed');
 assert.equal(a.run('basketballPdfGame().rosters.home[0].name'),'Shooter');
 assert.equal(a.run('state.events.length'),0);
 assert.deepEqual(a.run('basketballPdfGame().scores'),confirmed.scores);
 assert.equal(await a.ctx.toggleClock(),false);
 a.ctx.goHome();
 assert.equal(a.run('basketballPdfGame()'),null);
});

test('the final report panel survives an authorized reopen, but stays hidden for spectators',async()=>{
 const game={libraryStatus:'completed',period:5,seconds:0,scores:{home:68,away:65}};
 const a=setup('full',game);
 let privateView=true;
 const liveRead=a.ctx.Live.read;
 a.ctx.Live.read=(arg,table,code)=>table==='live_games'&&!privateView?null:liveRead(arg,table,code);
 a.ctx.Live.client.auth={getSession:async()=>({data:{session:{user:{id:'A'}}}})};
 a.ctx.Live.publicState=row=>({...row.state,events:[],rosters:{},libraryStatus:undefined});
 await a.ctx.joinGame('ABC123');
 assert.equal(a.node('basketballFinalReports').hidden,false);
 privateView=false;
 await a.ctx.joinGame('ABC123');
 assert.equal(a.node('basketballFinalReports').hidden,true);
 assert.equal(a.run('basketballPdfGame()'),null);
});

test('clock badges follow starts, stops, expiration and finals across scorer layouts',()=>{
 const a=setup();
 for(const [running,seconds,finished,label] of [[false,45,false,'STOPPED'],[true,45,false,'RUNNING'],[true,0,false,'STOPPED'],[false,0,true,'FINAL']]){
  a.run(`Object.assign(state,{running:${running},seconds:${seconds},startedAt:Date.now(),finished:${finished}});tickBasketballClock()`);
  for(const id of ['desktopClockState','phoneClockState','broadcastClockState']){
   assert.ok(a.node(id).textContent.endsWith(label));
  }
 }
});

test('clock starts and stops locally before a delayed save returns',async()=>{
 for(const phone of [false,true]){
  const a=setup('full',{},true);
  let time=100000,release;
  a.ctx.Date=class extends Date{static now(){return time}};
  const gate=new Promise(resolve=>{release=resolve}),read=a.ctx.Live.read;
  a.ctx.Live.read=async(...args)=>{await gate;return read(...args)};
  if(phone)a.run("wfLayout='phone'");
  const toggle=()=>phone?a.ctx.wfPhoneClockAction(0):a.press(' ',{target:a.node('wfCommand')});
  await toggle();
  assert.equal(a.run('state.running'),true);
  assert.equal(a.db.row().running,false);
  time+=1200;
  a.ctx.tickBasketballClock();
  assert.match(a.node(phone?'wfPhoneClock':'clock').textContent,/7:59$/);
  await toggle();
  assert.equal(a.run('state.running'),false);
  time+=3000;
  release();
  await a.run('writeQueue');
  assert.equal(a.db.row().seconds,479);
  assert.equal(a.db.row().running,false);
 }
});
