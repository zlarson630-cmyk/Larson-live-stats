const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function app(){
 const nodes=new Map(),storage=new Map();
 function node(id){if(!nodes.has(id)){const classes=new Set();nodes.set(id,{value:'',textContent:'',children:[],parentElement:{classList:{toggle(){}}},querySelectorAll(){return []},style:{setProperty(){}},classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c),toggle(c,on){on?classes.add(c):classes.delete(c)}},setAttribute(k,v){this[k]=v},append(...a){this.children.push(...a)},set innerHTML(v){this.children=[];this.html=v},get innerHTML(){return this.html||''},scrollIntoView(){}})}return nodes.get(id)}
 const ctx=vm.createContext({console,Date,Math,Promise,JSON,URL,document:{getElementById:node,createElement:()=>node(Symbol()),querySelectorAll:()=>[]},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},setInterval:()=>1,clearInterval(){},confirm:()=>true,alert(){},prompt:()=>null,Live:{client:null}});ctx.window=ctx;
 vm.runInContext(fs.readFileSync('soccer-brand.js','utf8'),ctx);ctx.SoccerBrand=ctx.window.SoccerBrand;ctx.SoccerBrand.logo=()=>{};
 vm.runInContext(fs.readFileSync('soccer-clock.js','utf8'),ctx);ctx.SoccerClock=ctx.window.SoccerClock;
 vm.runInContext(fs.readFileSync('soccer.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
 node('home').value='Home';node('away').value='Visitor';node('hc').value='#ffffff';node('ac').value='#245eaa';node('hr').value='9, Jordan\n7, Casey';node('ar').value='1, Alex';
 const run=s=>vm.runInContext(s,ctx);run(`let savedFixture;persist=()=>{savedFixture=JSON.parse(JSON.stringify(s))};function seedMatch(){const draft=buildMatch();if(!draft)return false;s=draft;cloudId='ABC123';cloudOwner=true;persist();openMatch();return true}function reopenFixture(){s=JSON.parse(JSON.stringify(savedFixture));openMatch()};seedMatch()`);return {run,node,ctx,storage};
}
test('two columns route every event to the correct team and roster',()=>{
 const a=app(),cols=a.node('eventButtons').children;assert.equal(cols.length,2);for(const c of cols)assert.equal(c.children.filter(x=>x['aria-label']).length,a.run('types.filter(tracked).length'));
 cols.flatMap(c=>c.children).find(b=>b['aria-label']==='Visitor: Goal').onclick();assert.equal(a.run('team'),'away');assert.equal(a.node('entryTitle').textContent,'Goal · Visitor');assert.equal(a.node('players').children[0].textContent,'1, Alex');
 a.node('player').value='1, Alex';a.run('setEventTime(261)');a.run('saveEvent()');assert.equal(a.run('s.events[0].team'),'away');assert.equal(a.node('awayScore').textContent,1);
 a.run("choose('Goal','home')");a.node('player').value='9, Jordan';a.node('assist').value='7, Casey';a.run('setEventTime(754)');a.run('saveEvent()');assert.equal(a.node('homeScore').textContent,1);assert.match(a.node('stats').innerHTML,/Shots on goal/);
});
test('edit, delete, undo and persistence retain player, team and half',()=>{
 const a=app();a.run("choose('Goal','away')");a.run('setEventTime(80)');a.node('player').value='1, Alex';a.run('saveEvent();nextPeriod();editEvent(s.events[0].id)');a.run('setEventTime(150)');a.run('saveEvent()');assert.equal(a.run('s.events[0].period'),1);assert.equal(a.run('s.events[0].time'),150);assert.equal(a.run('s.events[0].team'),'away');
 a.run("choose('Foul','home')");a.run('setEventTime(180)');a.run('saveEvent();undo()');assert.equal(a.run('s.events.length'),1);a.run('deleteEvent(s.events[0].id)');assert.equal(a.run('s.events.length'),0);a.run('reopenFixture()');assert.equal(a.run('s.period'),2);
});
test('clock, final-state correction and read-only guards remain intact',()=>{
 const a=app();a.run('toggleClock()');assert.equal(a.run('s.running'),true);a.run('toggleClock()');assert.equal(a.run('s.running'),false);a.run("choose('Save','home')");a.run('setEventTime(10)');a.run('saveEvent();endMatch()');assert.equal(a.run('s.finished'),true);assert.equal(a.node('eventButtons').children[0].children[2].disabled,true);
 a.run("choose('Goal','away')");assert.equal(a.run('kind'),null);a.run('editEvent(s.events[0].id)');a.node('player').value='9, Jordan';a.run('saveEvent()');assert.equal(a.run('s.events[0].player'),'9, Jordan');
 a.run("cloudId='ABC123';cloudOwner=false;cancelEntry();choose('Goal','home');undo();deleteEvent(s.events[0].id)");assert.equal(a.run('s.events.length'),1);assert.equal(a.run('kind'),null);
});
test('PDF contains brand, score, players, goals and paginated flow with repeated headers',async()=>{
 const pages=[[]];let current=pages[0];
 class Doc{setFont(){}setFontSize(){}setTextColor(){}setFillColor(){}setProperties(){}rect(){}addPage(){pages.push(current=[])}setPage(i){current=pages[i-1]}getNumberOfPages(){return pages.length}splitTextToSize(v,w){return String(v).match(new RegExp('.{1,'+Math.max(1,Math.floor(w/6))+'}','g'))||['']}text(v,x,y){assert.ok(y>=0&&y<=792,'Text stays on page');current.push(String(v))}}
 const ctx=vm.createContext({window:{jspdf:{jsPDF:Doc}},fetch:async()=>{throw Error('offline')},Date,console});vm.runInContext(fs.readFileSync('soccer-brand.js','utf8'),ctx);ctx.SoccerBrand=ctx.window.SoccerBrand;ctx.SoccerBrand.logo=()=>{};
 vm.runInContext(fs.readFileSync('soccer-clock.js','utf8'),ctx);ctx.SoccerClock=ctx.window.SoccerClock;vm.runInContext(fs.readFileSync('soccer-report.js','utf8'),ctx);
 const events=Array.from({length:80},(_,i)=>({team:i%2?'home':'away',kind:i===0?'Goal':'Foul',period:i<40?1:2,time:i*20,player:'Player '+i,assist:i===0?'Helper':''}));
 await ctx.window.SoccerReport.build({home:'Harlem',away:'Away',teamBrands:{home:{displayName:'The Parks'}},colors:{home:'#ffffff',away:'#ffcc00'},period:2,seconds:0,clockMode:'down',halfSeconds:2400,finished:true,events:events.map(e=>({...e,clockMode:'down',halfSeconds:2400,time:2400-e.time})),rosters:{home:['Unused roster player'],away:[]}});
 assert.ok(pages.length>2);for(const page of pages){assert.ok(page.includes('LARSON LIVE STATS'));assert.ok(page.includes('LARSON LIVE STATS  /  SOCCER'))}
 const text=pages.flat().join('\n');assert.ok(text.indexOf('Foul / Player 1')<text.indexOf('Foul / Player 79'));assert.ok(text.replace(/\s/g,'').includes('39:40left'));
 for(const label of ['The Parks','TEAM COMPARISON','SCORING SUMMARY','GAME FLOW','Unused roster player','Assist: Helper','Player 79'])assert.ok(text.includes(label),label);
});
test('countdown defaults to configured half, pauses, resumes and automatically stops once at zero',()=>{
 const a=app();let now=100000;a.ctx.Date=class extends Date{static now(){return now}};
 a.node('setupClockMode').value='down';a.node('setupHalfMinutes').value='40';a.run('seedMatch()');assert.equal(a.run('seconds()'),2400);
 a.run('toggleClock()');now+=5000;assert.equal(a.run('seconds()'),2395);a.run('toggleClock()');now+=10000;assert.equal(a.run('seconds()'),2395);
 a.run('toggleClock()');now+=2400000;a.run('tickClock()');assert.equal(a.run('seconds()'),0);assert.equal(a.run('s.running'),false);assert.equal(a.run('s.startedAt'),null);assert.equal(a.node('clock').textContent,'00:00');a.run('toggleClock()');assert.equal(a.run('s.running'),false);
 a.run('nextPeriod()');assert.equal(a.run('s.seconds'),2400);assert.equal(a.run('s.period'),2);assert.equal(a.run('s.running'),false);
});
test('mode conversion retains elapsed time and event clock context; legacy games stay count-up',()=>{
 const a=app();a.run("s.seconds=300;choose('Goal','home')");a.run('setEventTime(240)');a.run('saveEvent()');a.node('matchClockMode').value='down';a.node('matchHalfMinutes').value='30';a.run('applyClockSettings()');assert.equal(a.run('s.seconds'),1500);assert.equal(a.run('s.events[0].clockMode'),'up');assert.equal(a.run('s.events[0].time'),240);
 a.run("choose('Goal','away')");a.run('setEventTime(1200)');a.run('saveEvent()');assert.equal(a.run('s.events[1].elapsedTime'),600);a.run('editEvent(s.events[1].id)');a.run('setEventTime(1260)');a.run('saveEvent()');assert.equal(a.run('s.events[1].elapsedTime'),540);
 assert.equal(a.run('SoccerClock.order(s.events,s)[0].team'),'home');a.run('reopenFixture()');assert.equal(a.run('s.clockMode'),'down');assert.equal(a.run('s.halfSeconds'),1800);
 a.run('delete s.clockMode;delete s.halfSeconds;s.seconds=10;s.running=true;s.startedAt=Date.now()-3000');assert.equal(a.run('seconds()'),13);
});
test('invalid settings and read-only viewers cannot change the clock or persist expiry',()=>{
 const a=app();a.node('setupHalfMinutes').value='0';assert.equal(a.run('seedMatch()'),false);a.node('matchHalfMinutes').value='181';a.node('matchClockMode').value='down';a.run('applyClockSettings()');assert.equal(a.run('SoccerClock.mode(s)'),'up');
 a.run("cloudId='ABC123';cloudOwner=false;s.clockMode='down';s.seconds=1;s.running=true;s.startedAt=Date.now()-5000;tickClock();applyClockSettings();toggleClock();nextPeriod()");assert.equal(a.run('s.seconds'),1);assert.equal(a.run('s.running'),true);assert.equal(a.run('seconds()'),0);assert.equal(a.run('s.period'),1);
});
test('broadcaster and public OBS use the same countdown math and clamp expired clocks',async()=>{
 for(const file of ['soccer-broadcast.html','soccer-overlay.html']){
  const nodes=new Map(),node=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',innerHTML:'',style:{setProperty(){}}});return nodes.get(id)};
  const state={home:'H',away:'A',scores:{home:0,away:0},colors:{},events:[],rosters:{},period:1,seconds:60,clockMode:'down',running:true,startedAt:100000};
  const ctx=vm.createContext({window:{},Date:class extends Date{static now(){return 105000}},URLSearchParams,location:{search:file.includes('overlay')?'?game=ABC123':'?local=1'},document:{getElementById:node},localStorage:{getItem:()=>JSON.stringify(state)},setInterval:()=>1,SoccerBrand:{logo(){}},Live:{watch(id,cb){cb({home:'H',away:'A',clock_mode:'down'})},publicState:()=>state}});
  vm.runInContext(fs.readFileSync('soccer-brand.js','utf8'),ctx);ctx.SoccerBrand=ctx.window.SoccerBrand;ctx.SoccerBrand.logo=()=>{};
 vm.runInContext(fs.readFileSync('soccer-clock.js','utf8'),ctx);ctx.SoccerClock=ctx.window.SoccerClock;
  vm.runInContext(fs.readFileSync(file,'utf8').match(/<script>([\s\S]*?)<\/script>/)[1],ctx);
  vm.runInContext(file.includes('broadcast')?'tick()':'draw()',ctx);assert.match(node('clock').textContent,/00:55$/);
  ctx.Date=class extends Date{static now(){return 200000}};vm.runInContext(file.includes('broadcast')?'tick()':'draw()',ctx);assert.match(node('clock').textContent,/00:00$/);
 }
});
test('shots on goal auto-credit the opposing keeper in one linked pair; goals do not create saves',()=>{
 const a=app();a.run("s.goalkeepers={home:'7, Casey',away:'1, Alex'};choose('Shot on goal','home')");assert.equal(a.node('savePlayer').value,'1, Alex');a.node('player').value='9, Jordan';a.run('setEventTime(720)');a.run('saveEvent()');assert.equal(a.run('s.events.length'),2);assert.equal(a.run('s.events[1].team'),'away');assert.equal(a.run('s.events[1].kind'),'Save');assert.equal(a.run('s.events[1].player'),'1, Alex');assert.equal(a.run('s.events[1].time'),720);assert.equal(a.run('s.events[0].saveId===s.events[1].id'),true);assert.equal(a.run('s.events[1].shotId===s.events[0].id'),true);assert.equal(a.node('homeScore').textContent,0);
 a.run("choose('Goal','home')");a.run('setEventTime(660)');a.run('saveEvent()');assert.equal(a.run("s.events.filter(e=>e.kind==='Save').length"),1);assert.equal(a.node('homeScore').textContent,1);
});
test('missing keeper prompts with opposing roster; override and cancellation do not mutate lineup',()=>{
 const a=app();a.run("choose('Shot on goal','home')");assert.equal(a.node('savePlayer').value,'');assert.equal(a.node('savePlayers').children[0].textContent,'1, Alex');assert.match(a.node('saveHint').textContent,/opposing goalkeeper/);a.node('savePlayers').children[0].onclick();a.run('setEventTime(60)');a.run('cancelEntry()');assert.equal(a.run('s.events.length'),0);
 a.run("s.goalkeepers={away:'1, Alex'};choose('Shot on goal','home')");a.node('savePlayer').value='Substitute keeper';a.run('setEventTime(60)');a.run('saveEvent()');assert.equal(a.run('s.events[1].player'),'Substitute keeper');assert.equal(a.run('s.goalkeepers.away'),'1, Alex');
});
test('editing either side preserves pair IDs; delete and undo remove both without orphan saves',()=>{
 const a=app();a.run("choose('Shot on goal','away')");a.node('savePlayer').value='7, Casey';a.run('setEventTime(600)');a.run('saveEvent();editEvent(s.events[1].id)');assert.equal(a.run('kind'),'Shot on goal');assert.equal(a.node('savePlayer').value,'7, Casey');a.node('savePlayer').value='9, Jordan';a.run('setEventTime(570)');a.run('saveEvent()');assert.equal(a.run('s.events.length'),2);assert.equal(a.run('s.events[1].time'),570);assert.equal(a.run('s.events[1].player'),'9, Jordan');a.run('deleteEvent(s.events[1].id)');assert.equal(a.run('s.events.length'),0);
 a.run("choose('Shot on goal','home')");a.run('setEventTime(480)');a.run('saveEvent();reopenFixture();undo()');assert.equal(a.run('s.events.length'),0);
});
test('legacy shots stay unlinked until corrected; read-only cannot add pairs or update keepers',()=>{
 const a=app();a.run("s.events=[{id:'legacy',team:'home',kind:'Shot on goal',time:60,period:1,player:'9, Jordan'}];editEvent('legacy')");assert.equal(a.node('savePlayer').value,'');a.node('savePlayer').value='1, Alex';a.run('saveEvent()');assert.equal(a.run('s.events.length'),2);a.run('editEvent(s.events[0].id);endMatch();saveEvent()');assert.equal(a.run('s.events.length'),2);
 a.run("cloudId='ABC123';cloudOwner=false;cancelEntry();choose('Shot on goal','home');saveLineupSettings()");assert.equal(a.run('kind'),null);assert.equal(a.run('s.events.length'),2);
});
test('starting/current keepers and HTTPS logos survive saved matches; invalid URLs are rejected',()=>{
 const a=app();a.node('homeKeeper').value='7, Casey';a.node('awayKeeper').value='1, Alex';a.node('homeLogo').value='https://example.com/logo.png';a.node('awayLogo').value='javascript:alert(1)';a.run('seedMatch();reopenFixture()');assert.equal(a.run('s.goalkeepers.away'),'1, Alex');assert.equal(a.run('s.logos.home'),'https://example.com/logo.png');assert.equal(a.run('s.logos.away'),'');a.node('currentAwayKeeper').value='Sub keeper';a.run('saveLineupSettings();reopenFixture()');assert.equal(a.run('s.goalkeepers.away'),'Sub keeper');a.run("choose('Shot on goal','home')");assert.equal(a.node('savePlayer').value,'Sub keeper');
});

test('named soccer alternate keeps the original team and roster in its cloud snapshot',()=>{
 const a=app();a.node('home').value='Harlem';
 a.ctx.TeamBrands={snapshot:()=>({home:{id:'harlem',name:'Harlem',displayName:'The Parks',shortName:'The Parks'}})};
 a.run("seedMatch();choose('Goal','home')");
 assert.equal(a.node('homeName').textContent,'The Parks');
 assert.equal(a.node('players').children[0].textContent,'9, Jordan');
 assert.equal(a.run('cloudSnapshot().teamBrands.home.shortName'),'The Parks');
 assert.equal(a.run('cloudSnapshot().home'),'Harlem');
 a.run('reopenFixture()');
 assert.equal(a.node('homeName').textContent,'The Parks');
});

test('PDF reconciles an own goal, saved penalty and shootout against the match ledger',async()=>{
 const a=app(),printed=[];
 class Doc {
  setFont(){} setFontSize(){} setTextColor(){} setFillColor(){} setProperties(){} rect(){}
  addPage(){this.pages++;} setPage(){} getNumberOfPages(){return this.pages||1;}
  pages=1;
  splitTextToSize(v){return [String(v)];}
  text(value,x,y){printed.push({value:String(value),x,y});}
 }
 a.ctx.jspdf={jsPDF:Doc};
 a.ctx.fetch=async()=>{throw Error('offline');};
 vm.runInContext(fs.readFileSync('soccer-report.js','utf8'),a.ctx);
 a.run("s.trackedStats.push('Penalty kick','Own goal');s.goalkeepers.away='1, Alex';choose('Own goal','home')");
 assert.deepEqual(a.node('players').children.map(button=>button.textContent),['1, Alex']);
 a.node('players').children[0].onclick();
 a.run('saveEvent();nextPeriod();');
 a.run("choose('Goal','away')");
 a.node('player').value='1, Alex';
 a.run('saveEvent()');
 a.run("choose('Penalty kick','home')");
 a.node('player').value='9, Jordan';
 a.node('penaltyResult').value='saved';
 a.run('saveEvent();endMatch()');
 const prompts=['1, Alex','goal','9, Jordan','saved','7, Casey','goal','9, Jordan','goal'];
 a.ctx.prompt=()=>prompts.shift();
 a.run("recordShootout('away');recordShootout('home');recordShootout('away');recordShootout('home')");
 await a.run('SoccerReport.build(s)');

 function stat(label){
  const index=printed.findIndex(entry=>entry.value===label);
  assert.ok(index>0,label);
  return printed.slice(index-1,index+2).map(entry=>entry.value);
 }
 assert.deepEqual(stat('Goals'),['1','Goals','1']);
 assert.deepEqual(stat('Total shots'),['1','Total shots','1']);
 assert.deepEqual(stat('Shots on goal'),['1','Shots on goal','1']);
 assert.deepEqual(stat('Saves'),['1','Saves','0']);
 assert.deepEqual(stat('Penalty kicks'),['0','Penalty kicks','1']);
 assert.deepEqual(stat('Own goals'),['0','Own goals','1']);
 assert.ok(printed.some(entry=>entry.value==='Shootout score: 2 – 1'));
 assert.ok(printed.some(entry=>entry.value==='Penalty kick (saved) / 9, Jordan'));
 assert.equal(printed.filter(entry=>entry.value==='1, Alex'&&entry.x===45).length,1,
  'the own-goal player should appear only in the visitor player table');
});

test('spacebar starts and pauses the visible scorer once per press, without intercepting controls',()=>{
 const a=app();let now=100000;a.ctx.Date=class extends Date{static now(){return now}};
 const press=(extra={})=>{
  let prevented=false;
  const event={key:' ',code:'Space',target:{closest:()=>null},preventDefault(){prevented=true},...extra};
  a.ctx.keyEvent=event;a.run('handleClockSpace(keyEvent)');return prevented;
 };
 assert.equal(press(),true);assert.equal(a.run('s.running'),true);
 now+=5000;assert.equal(press({repeat:true}),true);assert.equal(a.run('s.running'),true);
 assert.equal(press(),true);assert.equal(a.run('s.running'),false);assert.equal(a.run('seconds()'),5);
 for(const target of [{closest:()=>({})},{isContentEditable:true}]){
  assert.equal(press({target}),false);assert.equal(a.run('s.running'),false);
 }
 for(const extra of [{altKey:true},{ctrlKey:true},{metaKey:true},{shiftKey:true},{isComposing:true},{defaultPrevented:true},{key:'a',code:'KeyA'}]){
  assert.equal(press(extra),false);assert.equal(a.run('s.running'),false);
 }
 a.run("choose('Goal','home')");assert.equal(press(),false);
 a.run('cancelEntry();adjustClock()');assert.equal(press(),false);
 a.run('cancelClockEdit();backToSetup()');assert.equal(press(),false);
 a.run("openMatch();cloudOwner=false");assert.equal(press(),false);
 a.run('cloudOwner=true;s.finished=true');assert.equal(press(),false);
});
test('clock editor validates remaining or elapsed time, preserves running state and persists changes',()=>{
 const a=app();let now=100000;a.ctx.Date=class extends Date{static now(){return now}};
 a.node('setupClockMode').value='down';a.run('seedMatch();adjustClock()');
 assert.match(a.node('clockEditLabel').textContent,/remaining/);
 assert.equal(a.node('clockEditInput').value,'40:00');
 for(const invalid of ['40:01','20:61','bad','-1:20']){
  a.node('clockEditInput').value=invalid;a.run('saveClockEdit()');
  assert.match(a.node('clockEditError').textContent,/00:00 to 40:00/);
  assert.equal(a.run('seconds()'),2400);
 }
 a.node('clockEditInput').value=' 12:34 ';a.run('saveClockEdit()');
 assert.equal(a.run('s.seconds'),754);assert.equal(a.run('s.running'),false);
 a.run('reopenFixture()');assert.equal(a.run('s.seconds'),754);
 a.run('toggleClock();adjustClock()');now+=3000;
 a.node('clockEditInput').value='03:10';a.run('saveClockEdit()');
 assert.equal(a.run('s.running'),true);assert.equal(a.run('s.startedAt'),now);
 now+=4000;assert.equal(a.run('seconds()'),186);
 a.run('adjustClock()');a.node('clockEditInput').value='00:00';a.run('saveClockEdit()');
 assert.equal(a.run('s.running'),false);assert.equal(a.run('s.startedAt'),null);
 a.run('adjustClock()');a.node('clockEditInput').value='00:20';a.run('cancelClockEdit();saveClockEdit()');assert.equal(a.run('s.seconds'),0);
 a.node('setupClockMode').value='up';a.run('seedMatch();adjustClock()');
 assert.match(a.node('clockEditLabel').textContent,/elapsed/);
 a.node('clockEditInput').value='43:10';a.run('saveClockEdit();reopenFixture()');assert.equal(a.run('seconds()'),2590);
 a.run('adjustClock();cloudOwner=false');a.node('clockEditInput').value='01:15';a.run('saveClockEdit()');assert.equal(a.run('seconds()'),2590);
 a.run('cloudOwner=true;endMatch();adjustClock()');assert.equal(a.node('clockEditToggle').disabled,true);
});
