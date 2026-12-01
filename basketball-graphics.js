/* Overlay controls share a selected graphic with the OBS browser source. */
function basketballScoringSequence(game){
 const makes=(game.events||[]).filter(e=>e.kind==='score'&&['home','away'].includes(e.team)&&[1,2,3].includes(Number(e.points)));
 const latest=makes[0],total={away:0,home:0};
 let runLength=0,runPoints=0;
 for(const [index,play] of makes.entries()){
  const points=Number(play.points);
  total[play.team]+=points;
  if(index===runLength&&play.team===latest.team){runLength++;runPoints+=points;}
 }
 const complete=total.away===game.scores?.away&&total.home===game.scores?.home;
 const rows=makes.slice(0,6).map((play,index)=>{
  const row={play,away:total.away,home:total.home,inRun:index<runLength};
  total[play.team]-=Number(play.points);
  return row;
 });
 return {latest,boundary:makes[runLength],oldest:makes.at(-1),runPoints,complete,rows};
}
function basketballGraphicChoices(game,sequence=basketballScoringSequence(game)){
 const {latest:current,boundary,oldest,runPoints:points}=sequence;
 const at=boundary?.period===game.period?boundary:(!boundary?oldest:null);
 const seconds=at?.period===game.period?at.time?.match(/^(\d+):([0-5]\d)$/):null;
 const run=current&&{headline:points+'–0 scoring run',detail:SoccerBrand.name(game,current.team),
  run_clock:seconds?{period:game.period,seconds:Number(seconds[1])*60+Number(seconds[2])}:null};
 const {totals,teams}=basketballBoxScore(game);
 const leaders=['home','away'].flatMap(t=>Object.entries(totals[t]).filter(([n,p])=>n!=='Unassigned'&&p.pts>0)
  .map(([n,p])=>({t,n,points:p.pts,name:(game.rosters?.[t]||[]).find(player=>String(player.number)===n)?.name})))
  .sort((a,b)=>b.points-a.points);
 const top=leaders[0];
 const leader=top&&{headline:'#'+basketballJerseyLabel(top.n)+(top.name?' '+top.name:'')+' · '+top.points+' PTS',
  detail:(leaders[1]?.points===top.points?'Co-leading scorer':'Leading scorer')+' · '+SoccerBrand.name(game,top.t)};
 const book=basketballMakesOnly(game);
 const shooting=(made,attempted)=>book?made+' made':made+'–'+attempted+(attempted?' ('+Math.round(100*made/attempted)+'%)':'');
 const comparison=['away','home'].map(t=>{
  const s=teams[t];
  return {
   name:String(game.teamBrands?.[t]?.shortName||SoccerBrand.name(game,t)).slice(0,100),
   values:[game.scores?.[t],shooting(s.fgm,s.fga),shooting(s.tm,s.ta),shooting(s.ftm,s.fta),book?'—':s.ast,game.fouls?.[t],game.timeouts?.[t]],
  };
 });
 return {run,leader,comparison:{headline:'Team stats comparison',detail:'Basketball',comparison}};
}
function basketballGraphicDetail(graphic,period,clockSeconds){
 const anchor=graphic.run_clock;
 if(!anchor||anchor.period!==period||!Number.isSafeInteger(anchor.seconds)||!Number.isFinite(clockSeconds))return graphic.detail;
 const elapsed=Math.max(0,anchor.seconds-clockSeconds);
 return graphic.detail+' · Last '+Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0');
}
function renderBasketballRunningScore(game,sequence){
 const {latest,runPoints,complete,rows}=sequence;
 const summary=el('runningScoreRun'),table=el('runningScoreTable');
 table.hidden=!complete||!latest;
 if(table.hidden){
  summary.textContent=complete?'Awaiting first basket.':'Scoring log and scoreboard differ.';
  return;
 }
 const brand=game.teamBrands?.[latest.team];
 const name=brand?.displayName||brand?.nickname||SoccerBrand.name(game,latest.team);
 summary.textContent=name+' '+runPoints+'–0 run';
 const sides=game.screenSidesSwapped?['home','away']:['away','home'];
 sides.forEach((side,i)=>{
  const heading=el(i===0?'runningScoreFirst':'runningScoreSecond');
  heading.textContent=game.teamBrands?.[side]?.shortName||SoccerBrand.name(game,side);
  heading.title=SoccerBrand.name(game,side);
 });
 const color=[uniform(latest.team),uniformAccent(latest.team),brand?.kits?.primary?.jersey]
  .find(value=>/^#[0-9a-f]{6}$/i.test(value)&&contrast(value)==='#ffffff')||'#526171';
 el('basketballRunningScore').style.setProperty('--run-color',color);
 const body=el('runningScoreRows');
 body.replaceChildren();
 for(const {play,home,away,inRun} of rows){
  const row=body.insertRow();
  row.classList.toggle('in-run',inRun);
  const clock=document.createElement('th');
  clock.scope='row';
  clock.textContent=[play.period?basketballPeriodLabel(game,play.period):'',play.time].filter(Boolean).join(' ')||'—';
  row.append(clock);
  for(const side of sides){
   const cell=row.insertCell();
   const value=side==='home'?home:away;
   if(side===play.team){
    const bold=document.createElement('strong');
    bold.textContent=value;cell.append(bold);
   }else cell.textContent=value;
  }
 }
}
function renderBasketballGraphics(){
 const panel=el('basketballGraphicControls');
 panel.hidden=!canWrite();
 el('basketballRunningScore').hidden=panel.hidden;
 if(panel.hidden)return;
 const share=el('basketballOperatorShare');
 share.hidden=!!state.demo||state.libraryStatus==='trash';
 if(share.dataset.game!==id){
  share.dataset.game=id;
  el('basketballOperatorLinkLabel').hidden=true;
  el('basketballOperatorLink').value='';
  el('basketballOperatorShareStatus').textContent='';
 }
 const sequence=basketballScoringSequence(state);
 renderBasketballRunningScore(state,sequence);
 const choices=basketballGraphicChoices(state,sequence);
 el('basketballGraphicRun').disabled=!choices.run;
 el('basketballGraphicLeader').disabled=!choices.leader;
 el('basketballGraphicRunPreview').textContent=choices.run?[choices.run.headline,basketballGraphicDetail(choices.run,state.period,remaining(state))].join(' · '):'No scoring run yet';
 el('basketballGraphicLeaderPreview').textContent=choices.leader?[choices.leader.headline,choices.leader.detail].join(' · '):'Assign a scorer to a made shot';
}
let basketballGraphicSending=false;
async function publishBasketballGraphic(kind){
 if(!state||!canWrite()||basketballGraphicSending)return;
 const selected=kind?basketballGraphicChoices(state)[kind]:null;
 if(kind&&!selected)return;
 const status=el('basketballGraphicStatus'),gameId=id;
 const graphic={game_id:gameId,position:el('basketballGraphicPosition').value,kind:kind||null,
  headline:selected?.headline.slice(0,120)??null,detail:selected?.detail.slice(0,180)??null,
  run_clock:selected?.run_clock??null,comparison:selected?.comparison??null,expires_at:new Date(Date.now()+12000).toISOString()};
 basketballGraphicSending=true;
 status.textContent=kind?'Sending graphic…':'Clearing graphic…';
 try{
  if(state.demo)basketballDemoSave('graphic',graphic);
  else{
   const {error}=await Live.client.from('basketball_broadcast_graphics').upsert(graphic,{onConflict:'game_id'});
   if(error)throw error;
  }
  if(id===gameId)status.textContent=kind?'Sent to the scorebug for 12 seconds.':'Graphic cleared.';
 }catch(error){
  console.error('Basketball broadcast graphic failed',error);
  if(id===gameId)status.textContent='Could not update the scorebug. Try again.';
 }finally{basketballGraphicSending=false;}
}

let basketballOperatorSharing=false;
async function updateBasketballOperatorInvite(create){
 if(!state||!canWrite()||state.demo||state.libraryStatus==='trash'||basketballOperatorSharing)return;
 const game=id,status=el('basketballOperatorShareStatus');
 basketballOperatorSharing=true;
 status.textContent=create?'Creating invite…':'Revoking access…';
 try{
  const table=Live.client.from('basketball_graphic_operators');
  const invite=create?crypto.randomUUID():null;
  const {error}=create
   ?await table.upsert({game_id:game,invite_code:invite,operator_id:null},{onConflict:'game_id'})
   :await table.delete().eq('game_id',game);
  if(error)throw error;
  if(id!==game)return;
  el('basketballOperatorLinkLabel').hidden=!create;
  el('basketballOperatorLink').value=create
   ?new URL('basketball-operator.html?game='+encodeURIComponent(game)+'#invite='+invite,location.href).href:'';
  status.textContent=create?'Copy the link and share it with your operator.':'Operator access revoked.';
 }catch(error){
  if(id===game)status.textContent='Could not change operator access. Try again.';
  console.error('Basketball operator invite failed',error);
 }finally{basketballOperatorSharing=false;}
}
