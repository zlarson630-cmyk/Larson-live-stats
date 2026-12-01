/* Overlay controls share a selected graphic with the OBS browser source. */
function basketballGraphicChoices(game){
 const scores=(game.events||[]).filter(e=>e.kind==='score'&&['home','away'].includes(e.team)&&Number(e.points)>0);
 const current=scores[0];
 let points=0,boundary;
 for(const e of scores){
  if(e.team!==current.team){boundary=e;break;}
  points+=Number(e.points);
 }
 const at=boundary?.period===game.period?boundary:(!boundary?scores.at(-1):null);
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
function renderBasketballGraphics(){
 const panel=el('basketballGraphicControls');
 panel.hidden=!canWrite();
 if(panel.hidden)return;
 const share=el('basketballOperatorShare');
 share.hidden=!!state.demo||state.libraryStatus==='trash';
 if(share.dataset.game!==id){
  share.dataset.game=id;
  el('basketballOperatorLinkLabel').hidden=true;
  el('basketballOperatorLink').value='';
  el('basketballOperatorShareStatus').textContent='';
 }
 const choices=basketballGraphicChoices(state);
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
