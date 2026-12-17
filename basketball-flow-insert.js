const insertForm = document.getElementById('flowInsertForm');
let insertGameId;
function insertCreditMatches(game,action,team,period){
 return (game.events||[]).filter(e=>Number(e.period)===period&&
  (action==='assist'?e.kind==='score'&&Number(e.points)>1&&e.team===team&&(e.assist==null||e.assist==='untracked'):
   ['home','away'].includes(e.team)&&e.team!==team&&
   (action==='steal'?e.kind==='turnover'&&!e.steal:action==='block'&&e.kind==='miss'&&[2,3].includes(Number(e.points))&&!e.block)));
}
function insertCreditTarget(){
 const {team,play,period,related,clock,player} = insertForm.elements;
 const action=play.value,isCredit=['assist','steal','block'].includes(action);
 const rows=isCredit?insertCreditMatches(state,action,team.value,Number(period.value)):[];
 const selected=related.value;
 const blockOnly=action==='block'&&!rows.length;
 el('flowInsertRelated').hidden=!isCredit;
 el('flowInsertRelatedLabel').textContent=action==='assist'?'Made basket':action==='block'?'Opponent missed shot':'Opponent turnover';
 related.disabled=!isCredit;
 related.required=isCredit;
 related.replaceChildren(new Option(action==='assist'?'Choose a made basket':action==='block'?'Choose a missed shot or block only':'Choose a turnover or steal only',''),
  ...rows.map(e=>new Option(e.time+' · '+(action!=='steal'?Number(e.points)+' points'+(e.scorer!=null?' · #'+basketballJerseyLabel(e.scorer):''):e.player&&e.player!=='team'?'#'+basketballJerseyLabel(e.player):'Team turnover'),e.id)),
  ...(['steal','block'].includes(action)?[new Option(action==='block'?'Block only · no shot to link':'Steal only · no turnover to link','__standalone__')]:[]));
 if(rows.some(e=>e.id===selected)||(['steal','block'].includes(action)&&selected==='__standalone__'))related.value=selected;
 if(action==='assist'&&!rows.length)el('flowInsertStatus').textContent='Insert the made basket first, or select another period.';
 else el('flowInsertStatus').textContent='';
 if(blockOnly)related.value='__standalone__';
 clock.disabled=isCredit&&related.value!=='__standalone__';
 player.required=isCredit;
}
function insertPlayers() {
 const {team, player, play, reboundType} = insertForm.elements;
 const teamRebound=play.value==='team-rebound';
 el('flowInsertReboundType').hidden=!teamRebound;
 reboundType.disabled=!teamRebound;
 reboundType.required=teamRebound;
 if(!teamRebound)reboundType.value='';
 player.replaceChildren(new Option('Unassigned', ''), ...(state.rosters?.[team.value] || []).map(p =>
  new Option('#' + basketballJerseyLabel(p.number) + ' ' + (p.name || ''), p.number)));
 player.disabled = play.value === 'timeout' || teamRebound;
 insertCreditTarget();
}
function openFlowInsert() {
 if (!state || !canWrite() || gameLocked(state)) return;
 insertGameId = id;
 insertForm.reset();
 const {period,clock,team} = insertForm.elements;
 period.max = period.value = state.period;
 clock.value = stamp(state);
 team.replaceChildren(...['away','home'].map(t => new Option(SoccerBrand.name(state,t),t)));
 insertPlayers();
 el('flowInsertStatus').textContent = '';
 el('flowInsert').showModal();
}
insertForm.elements.team.onchange = insertPlayers;
insertForm.elements.play.onchange = insertPlayers;
insertForm.elements.period.onchange = insertCreditTarget;
insertForm.elements.related.onchange = insertCreditTarget;
insertForm.addEventListener('keydown', e => e.stopPropagation());
insertForm.onsubmit = async event => {
 event.preventDefault();
 const save = insertForm.querySelector('[type=submit]');
 if (save.disabled || insertGameId !== id || !canWrite() || gameLocked(state)) return;
 const fields = insertForm.elements;
 const period = Number(fields.period.value), time = fields.clock.value;
 const [minutes,secs] = time.split(':').map(Number);
 const seconds = minutes * 60 + secs, team = fields.team.value;
 const shot = /^(score|miss)([123])$/.exec(fields.play.value);
 const action = fields.play.value;
 const credit=['assist','steal','block'].includes(action);
 const player=fields.player.value;
 const link=credit&&fields.related.value!=='__standalone__';
 const target=link?insertCreditMatches(state,action,team,period).find(e=>String(e.id)===fields.related.value):null;
 if(credit&&(!player||(link&&!target)||(action==='assist'&&!link))){
  el('flowInsertStatus').textContent='Choose a player and '+(action==='assist'?'a made basket.':action==='block'?'an opponent missed shot or Block only.':'an opponent turnover or Steal only.');return;
 }
 if(action==='assist'&&String(target.scorer)===player){
  el('flowInsertStatus').textContent='The shooter cannot assist their own basket.';return;
 }
 const rebound = /^(offensive|defensive|team)-rebound$/.exec(action);
 const reboundType = rebound?.[1] === 'team' ? fields.reboundType.value : rebound?.[1];
 if (rebound && !['offensive','defensive'].includes(reboundType)) {
  el('flowInsertStatus').textContent = 'Choose offensive or defensive for the team rebound.'; return;
 }
 const kind = rebound ? 'rebound' : shot ? shot[1] : action;
 const play = {id: makeId()+Date.now(), team, period, time, seconds, kind};
 if (shot) Object.assign(play,{points:Number(shot[2]),scorer:fields.player.value || null});
 else if (rebound) Object.assign(play,{reboundType,player:rebound[1]==='team'?'team':fields.player.value||null});
 else if (kind !== 'timeout') play.player = fields.player.value || 'team';
 if (!link && seconds > basketballPeriodSeconds(state,period)) {
  el('flowInsertStatus').textContent = 'Enter a clock time within the selected period.'; return;
 }
 save.disabled = true;
 try {
  const ok = await write(s => {
   if (gameLocked(s) || period > s.period) throw Error('Check the game period before inserting.');
   if(credit&&!s.rosters?.[team]?.some(p=>String(p.number)===player))throw Error('The roster changed. Reopen Insert play.');
   if(link){
    const current=insertCreditMatches(s,action,team,period).find(e=>e.id===target.id);
    if(!current||(action==='assist'&&String(current.scorer)===player))throw Error('The selected play changed. Reopen Insert play.');
    if(action==='assist')current.assist=player;
    else current[action]={team,player};
    if(current.pendingDetail===action||(action==='block'&&current.pendingDetail==='blockPlayer'))delete current.pendingDetail;
    return;
   }
   if (s.events.some(e=>e.id===play.id)) return;
   if (kind==='timeout' && s.timeouts[team]<=0) throw Error('This team has no timeouts remaining.');
   const index = s.events.findIndex(e => {
    const [m,t] = String(e.time).split(':').map(Number);
    return Number(e.period)<period || (Number(e.period)===period && m*60+t>=seconds);
   });
   s.events.splice(index<0?s.events.length:index,0,{...play});
   if (kind==='score') s.scores[team]+=play.points;
   if (kind==='foul') s.fouls[team]++;
   if (kind==='timeout') s.timeouts[team]--;
  });
  if (!ok) throw Error('Play could not be saved. Check the game and try again.');
  el('flowInsert').close(); scorerToast(credit?(action[0].toUpperCase()+action.slice(1)+' saved'):'Play inserted');
 } catch(error) {el('flowInsertStatus').textContent=error.message;}
 finally {save.disabled=false;}
};

const flowReboundForm=el('flowReboundForm');
let flowReboundEdit;
function flowReboundTeam(event,type){
 return event.kind==='rebound'||type==='offensive'?event.team:event.team==='home'?'away':'home';
}
function flowReboundView(player){
 const {type}=flowReboundForm.elements;
 const team=flowReboundTeam(flowReboundEdit.event,type.value);
 flowReboundForm.elements.player.replaceChildren(new Option('Choose player or team',''),new Option('Team rebound','team'),new Option('Player unknown','__unknown__'),
  ...(state.rosters?.[team]||[]).map(p=>new Option('#'+basketballJerseyLabel(p.number)+' '+(p.name||''),p.number)));
 flowReboundForm.elements.player.value=player??'__unknown__';
 flowReboundForm.elements.player.required=true;
 el('flowReboundContext').textContent=SoccerBrand.name(state,team)+' · '+basketballPeriodLabel(state,flowReboundEdit.event.period)+' · '+flowReboundEdit.event.time;
}
function openFlowRebound(eid){
 if(!state||!canWrite()||gameLocked(state))return;
 const event=state.events.find(e=>e.id===eid);
 const rebound=event?.kind==='rebound'?event:event?.rebound;
 if(!rebound)return;
 flowReboundEdit={game:id,event:{...event},snapshot:JSON.stringify(rebound)};
 flowReboundForm.elements.type.value=rebound.reboundType||rebound.type||'';
 flowReboundView(rebound.player);
 el('flowReboundStatus').textContent='';
 el('flowReboundRemove').hidden=event.kind!=='rebound';
 el('flowReboundEdit').showModal();
}
flowReboundForm.elements.type.onchange=()=>{
 if(!flowReboundEdit)return;
 const event=flowReboundEdit.event,rebound=event.kind==='rebound'?event:event.rebound;
 const nextTeam=flowReboundTeam(event,flowReboundForm.elements.type.value);
 flowReboundView(nextTeam===rebound.team?rebound.player:'');
};
flowReboundForm.addEventListener('keydown',e=>e.stopPropagation());
el('flowReboundRemove').onclick=()=>{
 if(!flowReboundEdit||flowReboundEdit.game!==id||!canWrite()||gameLocked(state)||flowReboundForm.querySelector('[type=submit]').disabled)return;
 const e=state.events.find(x=>x.id===flowReboundEdit.event.id);
 if(e?.kind!=='rebound'||JSON.stringify(e)!==flowReboundEdit.snapshot)return;
 el('flowReboundEdit').close();
 return correctEvent(e.id,true);
};
flowReboundForm.onsubmit=async event=>{
 event.preventDefault();
 const edit=flowReboundEdit,save=flowReboundForm.querySelector('[type=submit]');
 if(save.disabled||!edit||edit.game!==id||!canWrite()||gameLocked(state))return;
 const type=flowReboundForm.elements.type.value,credit=flowReboundForm.elements.player.value;
 if(!['offensive','defensive'].includes(type)||!credit)return;
 const player=credit==='__unknown__'?null:credit;
 const status=el('flowReboundStatus');
 save.disabled=true;
 try{
  const ok=await write(s=>{
   if(gameLocked(s))throw Error('This game is locked.');
   const e=s.events.find(x=>x.id===edit.event.id);
   const rebound=e?.kind==='rebound'?e:e?.rebound;
   if(!rebound||e.team!==edit.event.team||e.kind!==edit.event.kind||JSON.stringify(rebound)!==edit.snapshot)
    throw Error('This rebound changed. Reopen it before editing.');
   const team=flowReboundTeam(e,type);
   if(player&&player!=='team'&&(team!==rebound.team||player!==rebound.player)&&!s.rosters?.[team]?.some(p=>String(p.number)===player))
    throw Error('Choose a player from the rebound team.');
   if(e.kind==='rebound'){e.reboundType=type;e.player=player;}
   else e.rebound={...rebound,type,team,player};
  });
  if(!ok)throw Error('Rebound not saved. Try again.');
  el('flowReboundEdit').close();scorerToast('Rebound updated');
 }catch(error){status.textContent=error.message;}
 finally{save.disabled=false;}
};
