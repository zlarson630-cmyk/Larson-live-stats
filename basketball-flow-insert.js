const insertForm = document.getElementById('flowInsertForm');
let insertGameId;
for(const points of [2,3]) insertForm.elements.play.add(new Option('Blocked '+points+'-point attempt','blocked'+points));
const blockerLabel=document.createElement('label');
blockerLabel.textContent='Block credited to';
const blocker=document.createElement('select');
blockerLabel.append(blocker);
insertForm.elements.player.closest('label').after(blockerLabel);
function insertCreditMatches(game,action,team,period){
 return (game.events||[]).filter(e=>Number(e.period)===period&&
  (action==='assist'?e.kind==='score'&&Number(e.points)>1&&e.team===team&&(e.assist==null||e.assist==='untracked'):
   action==='steal'&&e.kind==='turnover'&&e.team!==team&&['home','away'].includes(e.team)&&!e.steal));
}
function insertCreditTarget(){
 const {team,play,period,related,clock,player} = insertForm.elements;
 const action=play.value,isCredit=action==='assist'||action==='steal';
 const rows=isCredit?insertCreditMatches(state,action,team.value,Number(period.value)):[];
 const selected=related.value;
 el('flowInsertRelated').hidden=!isCredit;
 el('flowInsertRelatedLabel').textContent=action==='assist'?'Made basket':'Opponent turnover';
 related.disabled=!isCredit;
 related.required=isCredit;
 related.replaceChildren(new Option(action==='assist'?'Choose a made basket':'Choose a turnover or steal only',''),
  ...rows.map(e=>new Option(e.time+' · '+(action==='assist'?Number(e.points)+' points'+(e.scorer!=null?' · #'+basketballJerseyLabel(e.scorer):''):e.player&&e.player!=='team'?'#'+basketballJerseyLabel(e.player):'Team turnover'),e.id)),
  ...(action==='steal'?[new Option('Steal only · no turnover to link','__standalone__')]:[]));
 if(rows.some(e=>e.id===selected)||(action==='steal'&&selected==='__standalone__'))related.value=selected;
 if(action==='assist'&&!rows.length)el('flowInsertStatus').textContent='Insert the made basket first, or select another period.';
 else el('flowInsertStatus').textContent='';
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
 blockerLabel.hidden=!play.value.startsWith('blocked');
 if(!blockerLabel.hidden) blocker.replaceChildren(new Option('Unassigned',''),...(state.rosters?.[team.value==='away'?'home':'away']||[]).map(p=>new Option('#'+basketballJerseyLabel(p.number)+' '+(p.name||''),p.number)));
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
 const shot = /^(score|miss|blocked)([123])$/.exec(fields.play.value);
 const action = fields.play.value;
 const credit=action==='assist'||action==='steal';
 const player=fields.player.value;
 const link=credit&&fields.related.value!=='__standalone__';
 const target=link?insertCreditMatches(state,action,team,period).find(e=>String(e.id)===fields.related.value):null;
 if(credit&&(!player||(link&&!target)||(action==='assist'&&!link))){
  el('flowInsertStatus').textContent='Choose a player and '+(action==='assist'?'a made basket.':'an opponent turnover or Steal only.');return;
 }
 if(action==='assist'&&String(target.scorer)===player){
  el('flowInsertStatus').textContent='The shooter cannot assist their own basket.';return;
 }
 const rebound = /^(offensive|defensive|team)-rebound$/.exec(action);
 const reboundType = rebound?.[1] === 'team' ? fields.reboundType.value : rebound?.[1];
 if (rebound && !['offensive','defensive'].includes(reboundType)) {
  el('flowInsertStatus').textContent = 'Choose offensive or defensive for the team rebound.'; return;
 }
 const kind = rebound ? 'rebound' : shot ? (shot[1]==='blocked'?'miss':shot[1]) : action;
 const play = {id: makeId()+Date.now(), team, period, time, seconds, kind};
 if (shot) Object.assign(play,{points:Number(shot[2]),scorer:fields.player.value || null});
 else if (rebound) Object.assign(play,{reboundType,player:rebound[1]==='team'?'team':fields.player.value||null});
 else if (kind !== 'timeout') play.player = fields.player.value || 'team';
 if (shot?.[1]==='blocked') play.block={team:team==='home'?'away':'home',player:blocker.value||null};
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
    else current.steal={team,player};
    if(current.pendingDetail===action)delete current.pendingDetail;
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
  el('flowInsert').close(); scorerToast(credit?(action==='assist'?'Assist saved':'Steal saved'):'Play inserted');
 } catch(error) {el('flowInsertStatus').textContent=error.message;}
 finally {save.disabled=false;}
};
