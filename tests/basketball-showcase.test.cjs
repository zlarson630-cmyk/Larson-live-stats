const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function showcase(){
 const script=fs.readFileSync('basketball.html','utf8');
 const context=vm.createContext({window:{},SoccerBrand:{name:(game,t)=>game[t]},remaining:game=>game.seconds});
 const run=code=>vm.runInContext(code,context);
 run(script.slice(script.indexOf('function basketballRegulationPeriods('),script.indexOf('function basketballElapsedAt(')));
 run(script.slice(script.indexOf('function playLabel('),script.indexOf('let pickerEvent')));
 run(script.slice(script.indexOf('function basketballOnCourt('),script.indexOf('let subTeam=')));
 run(script.slice(script.indexOf('function basketballMakesOnly('),script.indexOf('function broadcastDashboard(')));
 for(const file of ['demo-schools.js','basketball-jersey.js','basketball-box-score.js','basketball-demo.js','basketball-graphics.js','basketball-report.js'])run(fs.readFileSync(file,'utf8'));
 return {context,run};
}

test('the demo reconciles its score, fouls, substitutions, shots and OBS callouts',()=>{
 const {context,run}=showcase();
 const game=context.createBasketballDemo();
 assert.equal(game.period,3);
 assert.equal(game.seconds,252);
 assert.equal(game.events[0].kind,'timeout');
 for(const t of ['home','away']){
  const plays=game.events.filter(e=>e.team===t);
  assert.equal(game.scores[t],plays.reduce((sum,e)=>sum+(e.kind==='score'?e.points:0),0));
  assert.equal(game.fouls[t],plays.filter(e=>e.kind==='foul').length);
  assert.equal(game.timeouts[t],5-plays.filter(e=>e.kind==='timeout').length);
  assert.ok(plays.filter(e=>[2,3].includes(e.points)).every(context.basketballShotLocation));
  assert.equal(run('basketballOnCourt(createBasketballDemo(),'+JSON.stringify(t)+').size'),5);
 }
 const {run:streak,leader,comparison}=context.basketballGraphicChoices(game);
 assert.deepEqual(Array.from(comparison.comparison,t=>[t.name,t.values[0]]),[['Rockford South',37],['Rockford North',39]]);
 assert.equal(comparison.comparison[0].values.length,7);
 assert.equal(streak.headline,'7–0 scoring run');
 assert.equal(context.basketballGraphicDetail(streak,3,252),'Rockford North High School · Last 2:01');
 assert.equal(context.basketballGraphicDetail(streak,3,245),'Rockford North High School · Last 2:08');
 assert.equal(context.basketballGraphicDetail(streak,4,480),'Rockford North High School');
 assert.equal(context.basketballGraphicDetail({detail:'Previous graphic · Last 2:01'},3,245),'Previous graphic · Last 2:01');
 assert.match(leader.headline,/Jordan Robinson.*13 PTS/);
 assert.equal(context.basketballGraphicChoices({...game,events:[]}).run,undefined);
});

test('PDF presets honor the selected sections and keep large compact rosters on one page',()=>{
 const {context}=showcase();
 let labels=[];
 let formatUsed;
 context.window.jspdf={jsPDF:class{
  constructor({orientation,format}){
   formatUsed=format;
   this.pages=1;
   this.internal={pageSize:{getWidth:()=>orientation==='landscape'?792:612,getHeight:()=>orientation==='landscape'?612:792}};
  }
  getNumberOfPages(){return this.pages;}
  addPage(){this.pages++;}
  getTextWidth(value){return value.length*4;}
  text(value){labels.push(value);return this;}
 }};
 for(const method of ['setFont','setFontSize','setTextColor','setFillColor','rect','setPage','setDrawColor','setLineWidth','line','circle']){
  context.window.jspdf.jsPDF.prototype[method]=function(){return this;};
 }
 const game=context.createBasketballDemo();
 assert.equal(context.basketballBoxScorePdf(game,'4:12','one').getNumberOfPages(),1);
 assert.equal(formatUsed,'letter');
 assert.equal(labels.filter(label=>label==='Shooting by period').length,2);
 for(const label of ['Score by period','Team comparison','Game trends','BIGGEST LEAD','LEAD CHANGES'])assert.ok(labels.includes(label),label);
 labels=[];
 game.rosters.home=Array.from({length:50},(_,i)=>({number:String(i+1),name:'Home Player '+(i+1)}));
 assert.equal(context.basketballBoxScorePdf(game,'4:12','one').getNumberOfPages(),1);
 assert.equal(formatUsed,'legal');
 assert.ok(labels.includes('#50 Home Player 50'));
 for(const label of ['Team comparison','FG','3PT','FT','AST','FOULS','TO LEFT'])assert.ok(labels.includes(label));
 assert.ok(!labels.includes('Play-by-play'));
 labels=[];
 context.basketballBoxScorePdf(game,'4:12','selected',['charts']);
 assert.ok(labels.includes('Shot charts'));
 assert.ok(!labels.includes('Score by period'));
 labels=[];
 context.basketballBoxScorePdf(game,'4:12','full');
 for(const section of ['Score by period','Team comparison','Shot charts','Substitution log','Play-by-play'])assert.ok(labels.includes(section));
 labels=[];
 context.basketballBoxScorePdf({...game,clockFormat:'halves',period:2,events:[]},'4:12','full');
 assert.ok(labels.includes('H1'));
 assert.ok(labels.includes('H2'));
 const mixed={...game,demo:false,scoringMode:'basic',statCoveragePartial:true,modeHistory:[{mode:'full'},{mode:'basic'}]};
 for(const preset of ['one','full']){
  labels=[];
  context.basketballBoxScorePdf(mixed,'4:12',preset);
  assert.ok(labels.some(label=>label.includes('Recorded totals only')));
  assert.ok(labels.includes('AST'));
  assert.ok(labels.includes('FG'));
  assert.ok(labels.some(label=>label.includes('#50 Home Player 50')));
  assert.ok(!labels.some(label=>label.includes('%')));
 }
});


test('the desktop running score follows saved play order and counts unanswered points beyond six baskets',()=>{
 const {context}=showcase();
 const make=(team,points,period,time)=>({kind:'score',team,points,period,time});
 const events=Array.from({length:7},(_,i)=>make('away',i===0?'3':2,i<3?3:2,'0:07'));
 events.splice(1,0,{kind:'timeout',team:'home'},{kind:'miss',team:'home',points:3});
 events.push(make('home',2,2,'3:10'));
 const game={scores:{home:2,away:15},events};
 const initial=context.basketballScoringSequence(game);
 assert.equal(initial.complete,true);assert.equal(initial.runPoints,15);assert.equal(initial.rows.length,6);
 assert.deepEqual(Array.from(initial.rows,r=>[r.away,r.home,r.inRun]),[[15,2,true],[12,2,true],[10,2,true],[8,2,true],[6,2,true],[4,2,true]]);
 game.events.splice(3,0,game.events.pop());
 let updated=context.basketballScoringSequence(game);
 assert.equal(updated.runPoints,3);assert.equal(updated.rows[1].inRun,false);
 game.events[0].points=1;game.scores.away-=2;
 updated=context.basketballScoringSequence(game);assert.equal(updated.runPoints,1);assert.equal(updated.rows[0].away,13);
 game.events.shift();game.scores.away--;
 updated=context.basketballScoringSequence(game);assert.equal(updated.runPoints,2);assert.equal(updated.latest.team,'home');
 assert.equal(updated.complete,true);
 assert.equal(context.basketballScoringSequence({...game,scores:{away:99,home:2}}).complete,false);
 assert.equal(context.basketballScoringSequence({events:[],scores:{home:0,away:0}}).rows.length,0);
});

test('PA sheet follows corrected box-score credits and preserves both zero jerseys',()=>{
 const {context,run}=showcase();
 const pa=fs.readFileSync('basketball-pa.js','utf8');
 run(pa.slice(0,pa.indexOf('(()=>{')));
 const game={rosters:{home:[{number:'00'},{number:'0'},{number:'01',name:'First',pronunciation:'FURST'}]},
  events:[{kind:'score',team:'home',scorer:'1',points:2},{kind:'score',team:'home',scorer:'01',points:1},
   {kind:'foul',team:'home',player:'1'},{kind:'foul',team:'home',player:'00'},
   {kind:'score',team:'home',scorer:'9',points:2},{kind:'score',team:'away',scorer:'1',points:3}]};
 const rows=()=>Array.from(context.basketballPaPlayers(game,'home',context.basketballBoxScore(game).totals),p=>[p.number,p.pts,p.pf,p.pronunciation]);
 assert.deepEqual(rows(),[['0',0,0,undefined],['00',0,1,undefined],['1',3,1,'FURST'],['9',2,0,undefined]]);
 game.events[0].scorer='0';game.events.splice(2,1);
 assert.deepEqual(rows(),[['0',2,0,undefined],['00',0,1,undefined],['1',1,0,'FURST'],['9',2,0,undefined]]);
 assert.equal(context.basketballPaPlayers({},'away',context.basketballBoxScore({}).totals).length,0);
});

test('report opens the generated PDF instead of downloading; blocked preview offers both links',()=>{
 const {context}=showcase(),nodes=new Map(),calls=[];
 const el=id=>{
  if(!nodes.has(id))nodes.set(id,{open:false,hidden:true,checked:false,removeAttribute(key){delete this[key]},showModal(){this.open=true},close(){this.open=false},querySelectorAll:()=>[]});
  return nodes.get(id);
 };
 const dialog=el('basketballPdfDialog');
 const tab={closed:false,opener:{},location:{replace(url){calls.push(['open',url])}},close(){this.closed=true}};
 Object.assign(context,{id:'ABC123',el,state:{period:3},stamp:()=> '4:12',canWrite:()=>true,
  basketballPdfGame:()=>context.state,scorerToast:msg=>calls.push(['toast',msg]),setInterval:()=>1,clearInterval(){},console,
  URL:{createObjectURL:()=> 'blob:game-pdf',revokeObjectURL(){}}});
 context.window={jspdf:{jsPDF:class{}},open(){calls.push(['new tab']);return tab;}};
 context.basketballBoxScorePdf=(_state,_clock,preset)=>({
  output(format){calls.push(['generate',preset,format]);return {};},
  setProperties(){},save(name){calls.push(['download',name]);}
 });
 context.previewBasketballPdf('one');
 assert.deepEqual(calls,[['new tab'],['generate','one','blob'],['open','blob:game-pdf']]);
 assert.equal(tab.opener,null);

 calls.length=0;
 context.window.open=()=>null;
 context.previewBasketballPdf('full');
 assert.equal(dialog.open,true);
 assert.equal(el('basketballPdfFallback').hidden,false);
 assert.equal(el('basketballPdfOpenLink').href,'blob:game-pdf');
 assert.equal(el('basketballPdfDownloadLink').download,'basketball-report-ABC123-q3-4-12.pdf');
 assert.equal(calls.some(([type])=>type==='download'),false);

 calls.length=0;
 el('basketballPdfDownloadOnly').checked=true;
 context.previewBasketballPdf('full');
 assert.deepEqual(calls,[['download','basketball-report-ABC123-q3-4-12.pdf']]);
 assert.equal(dialog.open,false);

 calls.length=0;
 context.openBasketballPdf();
 context.previewBasketballPdf('selected');
 assert.deepEqual(calls,[]);
 assert.match(el('basketballPdfStatus').textContent,/Choose/);

 calls.length=0;
 dialog.close();
 context.state.libraryStatus='completed';
 context.previewBasketballPdf('one','download');
 assert.deepEqual(calls,[['download','basketball-box-score-ABC123-final.pdf']]);
});
